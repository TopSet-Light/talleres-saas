import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Access } from '../auth/access';
import { latestInspection, settingsFrom, pointsFor } from './inspection';
import { allowedTransitions } from './status';

const person = {
  select: { userId: true, user: { select: { name: true } } },
} as const;

/** Ficha de la OT: mismos campos al crear, consultar y modificar. */
export const workOrderDetails = {
  id: true,
  number: true,
  status: true,
  statusVersion: true,
  customerId: true,
  vehicleId: true,
  createdById: true,
  receivedAt: true,
  mileage: true,
  reportedIssue: true,
  createdAt: true,
  diagnosis: true,
  technicalNotes: true,
  diagnosisAt: true,
  statusChangedAt: true,
  finishedAt: true,
  deliveredAt: true,
  cancelledAt: true,
  estimatedDeliveryAt: true,
  workshop: { select: { orderSettings: true } },
  inspections: latestInspection,
  fuelLevel: true,
  damages: true,
  belongings: true,
  receptionUpdatedAt: true,
  receptionUpdatedBy: person,
  // TS-42 · Presupuesto aceptado que originó la orden. Sin importes: el Mecánico también la ve.
  estimate: { select: { id: true, number: true } },
  mechanic: person,
  diagnosisBy: person,
  items: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      operationId: true,
      type: true,
      description: true,
      code: true,
      productId: true,
      quantity: true,
      createdAt: true,
      voidedAt: true,
      voidReason: true,
      loadedBy: person,
      voidedBy: person,
      stockMovements: {
        select: { type: true, quantity: true, negativeStockReason: true },
      },
    },
  },
  // TS-38. Fotos confirmadas de la orden; el archivo se pide por su ruta.
  photos: {
    where: { status: 'READY' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, contentType: true, size: true, createdAt: true },
  },
} satisfies Prisma.WorkOrderSelect;

export type WorkOrderRecord = Prisma.WorkOrderGetPayload<{
  select: typeof workOrderDetails;
}>;
type Person = { userId: string; user: { name: string } } | null;

export const toPerson = (member: Person) =>
  member ? { id: member.userId, name: member.user.name } : null;

export function toItem(item: WorkOrderRecord['items'][number]) {
  const { loadedBy, voidedBy, quantity, productId, stockMovements, ...rest } =
    item;
  const returnedQuantity = stockMovements
    .filter(({ type }) => type === 'RETURN')
    .reduce(
      (total, movement) => total.plus(movement.quantity),
      quantity.minus(quantity),
    );
  // Cantidad como texto decimal exacto (hasta 3 decimales), sin pasar por float.
  return {
    ...rest,
    quantity: quantity.toString(),
    ...(productId
      ? { productId, returnedQuantity: returnedQuantity.toFixed() }
      : {}),
    loadedBy: toPerson(loadedBy),
    voidedBy: toPerson(voidedBy),
  };
}

export function toDetail(access: Access, order: WorkOrderRecord) {
  const {
    workshop,
    inspections,
    mechanic,
    diagnosisBy,
    receptionUpdatedBy,
    items,
    ...rest
  } = order;
  const config = settingsFrom(workshop?.orderSettings);
  return {
    ...rest,
    inspectionPoints: pointsFor(inspections?.[0], config.points),
    inspection: inspections?.[0]
      ? { ...inspections[0], author: toPerson(inspections[0].author) }
      : null,
    receptionUpdatedBy: toPerson(receptionUpdatedBy),
    mechanic: toPerson(mechanic),
    diagnosisBy: toPerson(diagnosisBy),
    items: items.map(toItem),
    // Próximos estados que el usuario de la sesión puede elegir (vacío si no puede actuar).
    allowedTransitions: canAct(access, order.mechanic?.userId ?? null)
      ? allowedTransitions(access.role, order.status, config.disabled)
      : [],
  };
}

/**
 * Alcance del mecánico (decisión 0003): ve y trabaja sus órdenes asignadas y las que no tienen
 * mecánico. Dueño y Recepción ven todas las del taller.
 */
export function visibleTo(access: Access): Prisma.WorkOrderWhereInput {
  return access.role === 'MECHANIC'
    ? { OR: [{ mechanicId: access.userId }, { mechanicId: null }] }
    : {};
}

export function canAct(access: Access, mechanicId: string | null) {
  return (
    access.role !== 'MECHANIC' ||
    mechanicId === null ||
    mechanicId === access.userId
  );
}

export const workOrderNotFound = () =>
  new NotFoundException({
    statusCode: 404,
    code: 'WORK_ORDER_NOT_FOUND',
    message: 'No se encontró la orden de trabajo.',
  });

export const forbidden = () =>
  new ForbiddenException({
    statusCode: 403,
    code: 'FORBIDDEN',
    message: 'No tenés permiso para realizar esta acción.',
  });

export function conflict(
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
) {
  return new ConflictException({ statusCode: 409, code, message, ...extra });
}

export const workOrderClosed = () =>
  conflict(
    'WORK_ORDER_CLOSED',
    'La orden ya fue entregada o cancelada y no admite cambios.',
  );
