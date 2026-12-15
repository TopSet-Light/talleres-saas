import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Access } from '../auth/access';
import type { EditWorkOrderDto } from './dto';
import {
  conflict,
  editLinks,
  identityLock,
  workOrderClosed,
  forbidden,
} from './work-order-view';
import { isClosed } from './status';
type Tx = Prisma.TransactionClient;
export function validation(fields: Record<string, string>) {
  return new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Revisá los datos ingresados.',
    fields,
  });
}

export async function validateMechanic(
  tx: Tx,
  access: Access,
  mechanicId: string | null,
) {
  if (mechanicId !== null) {
    // FOR SHARE: una baja simultánea espera a esta transacción. Otro taller, un rol que no
    // es asignable o una cuenta desactivada responden igual, sin revelar cuál fue la causa.
    const [member] = await tx.$queryRaw<{ ok: boolean }[]>`
          SELECT (role IN ('MECHANIC','OWNER') AND status = 'ACTIVE') AS ok FROM pertenencia
          WHERE taller_id = ${access.workshopId}::uuid AND usuario_id = ${mechanicId}::uuid FOR SHARE`;
    if (!member?.ok)
      throw validation({
        mechanicId:
          'Elegí un mecánico o dueño/administrador activo de tu taller.',
      });
  }
}

const editFields = {
  customerId: true,
  vehicleId: true,
  mileage: true,
  receivedAt: true,
  reportedIssue: true,
  estimatedDeliveryAt: true,
  mechanicId: true,
} as const;
const snapshot = {
  ...editFields,
  customer: { select: { name: true, phone: true } },
  vehicle: { select: { plate: true, brand: true, model: true, vin: true } },
  mechanic: { select: { user: { select: { name: true } } } },
} satisfies Prisma.WorkOrderSelect;
type Snapshot = Prisma.WorkOrderGetPayload<{ select: typeof snapshot }>;
type Field = keyof typeof editFields;
function label(order: Snapshot, field: Field) {
  switch (field) {
    case 'customerId':
      return order.customer.name || order.customer.phone;
    case 'vehicleId':
      return (
        [
          order.vehicle.plate || order.vehicle.vin,
          order.vehicle.brand,
          order.vehicle.model,
        ]
          .filter(Boolean)
          .join(' ') || order.vehicleId
      );
    case 'mechanicId':
      return order.mechanic?.user.name ?? 'Sin asignar';
    default:
      return null;
  }
}
function value(v: Snapshot[Field]) {
  return v instanceof Date ? v.toISOString() : v;
}

// Bloquear las dos fichas en orden estable antes de recalcular sus lecturas.
async function lockVehicles(tx: Tx, workshopId: string, ids: string[]) {
  for (const id of ids) {
    await tx.$queryRaw`SELECT id FROM vehiculo WHERE taller_id=${workshopId}::uuid AND id=${id}::uuid FOR UPDATE`;
  }
}
async function syncMileage(tx: Tx, workshopId: string, id: string) {
  const vehicle = await tx.vehicle.findUniqueOrThrow({
    where: { workshopId_id: { workshopId, id } },
    select: {
      manualMileage: true,
      manualMileageAt: true,
      mileage: true,
      workOrders: {
        orderBy: [{ receivedAt: 'desc' }, { sequence: 'desc' }],
        take: 1,
        select: { mileage: true, createdAt: true },
      },
    },
  });
  const last = vehicle.workOrders[0];
  const manual = vehicle.manualMileageAt;
  const mileage =
    last && (!manual || last.createdAt > manual)
      ? last.mileage
      : vehicle.manualMileage;
  if (mileage !== vehicle.mileage)
    await tx.vehicle.update({ where: { id }, data: { mileage } });
}

export function checkEditVersion(
  current: number,
  expected: number | undefined,
) {
  if (expected !== undefined && current !== expected)
    throw conflict(
      'EDIT_CONFLICT',
      'Otra persona modificó la orden. Recargá la orden para ver los datos actuales.',
    );
}

// mutate mantiene el bloqueo de la OT hasta guardar también la auditoría.
export async function applyEdit(
  tx: Tx,
  access: Access,
  id: string,
  dto: EditWorkOrderDto,
  now: Date,
) {
  if (access.role === 'MECHANIC') throw forbidden();
  const { workshopId, userId } = access;
  const where = { workshopId_id: { workshopId, id } };
  const before = await tx.workOrder.findUniqueOrThrow({
    where,
    select: { ...snapshot, ...editLinks, editVersion: true },
  });
  if (isClosed(before.status)) throw workOrderClosed();
  checkEditVersion(before.editVersion, dto.version);
  const data: Partial<Pick<Snapshot, Field>> = {
    customerId: dto.customerId?.toLowerCase(),
    vehicleId: dto.vehicleId?.toLowerCase(),
    mechanicId: dto.mechanicId?.toLowerCase() ?? dto.mechanicId,
    mileage: dto.mileage,
    reportedIssue: dto.reportedIssue,
    receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : undefined,
    estimatedDeliveryAt: dto.estimatedDeliveryAt
      ? new Date(dto.estimatedDeliveryAt)
      : dto.estimatedDeliveryAt === null
        ? null
        : undefined,
  };
  const changed = (Object.keys(editFields) as Field[]).filter(
    (field) =>
      data[field] !== undefined && value(data[field]) !== value(before[field]),
  );
  if (!changed.length)
    throw validation({ body: 'Modificá al menos un dato de la orden.' });
  if (
    before.status === 'READY_FOR_DELIVERY' &&
    changed.some(
      (field) => field !== 'mechanicId' && field !== 'estimatedDeliveryAt',
    )
  )
    throw conflict(
      'EDIT_RESTRICTED',
      'Solo podés modificar la entrega estimada y el mecánico.',
    );
  const estimated =
    data.estimatedDeliveryAt === undefined
      ? before.estimatedDeliveryAt
      : data.estimatedDeliveryAt;
  if (estimated && estimated < (data.receivedAt ?? before.receivedAt))
    throw validation({
      estimatedDeliveryAt:
        'La entrega estimada no puede ser anterior al ingreso.',
    });
  if (changed.includes('mechanicId'))
    await validateMechanic(tx, access, data.mechanicId ?? null);
  const relink =
    changed.includes('customerId') || changed.includes('vehicleId');
  const vehicleId = data.vehicleId ?? before.vehicleId;
  const vehicles = [...new Set([before.vehicleId, vehicleId])].sort();
  const sync = changed.some((field) =>
    ['vehicleId', 'mileage', 'receivedAt'].includes(field),
  );
  if (relink) {
    const reason = identityLock(before);
    if (reason) throw conflict('IDENTITY_LOCKED', reason);
    const customerId = data.customerId ?? before.customerId;
    const customers = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM cliente WHERE taller_id=${workshopId}::uuid AND id=${customerId}::uuid AND active FOR SHARE`;
    if (!customers.length)
      throw validation({ customerId: 'Elegí un cliente activo del taller.' });
  }
  if (sync || relink) await lockVehicles(tx, workshopId, vehicles);
  if (
    relink &&
    !(await tx.vehicle.findFirst({
      where: {
        workshopId,
        id: vehicleId,
        active: true,
        customerId: data.customerId ?? before.customerId,
      },
      select: { id: true },
    }))
  )
    throw validation({
      vehicleId: 'Elegí un vehículo activo del cliente seleccionado.',
    });
  const after = await tx.workOrder.update({
    where,
    data,
    select: { ...snapshot, editVersion: true },
  });
  if (sync)
    for (const vehicle of vehicles) await syncMileage(tx, workshopId, vehicle);
  await tx.workOrderEdit.create({
    data: {
      workshopId,
      workOrderId: id,
      authorId: userId,
      createdAt: now,
      version: after.editVersion,
      reason: dto.reason,
      changes: changed.map((field) => ({
        field,
        before: value(before[field]),
        after: value(after[field]),
        beforeLabel: label(before, field),
        afterLabel: label(after, field),
      })),
    },
  });
}
