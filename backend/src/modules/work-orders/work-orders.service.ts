import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AppointmentsService } from '../appointments/appointments.service';
import type { Access } from '../auth/access';
import { CustomersService } from '../customers/customers.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import { NumberingService } from '../workshop-settings/numbering.service';
import type { IntakeDto } from './dto';
import {
  toDetail,
  visibleTo,
  workOrderDetails,
  workOrderNotFound,
} from './work-order-view';

type Tx = Prisma.TransactionClient;

function selectOrCreate<T>(
  id: string | undefined,
  details: T | undefined,
  field: 'customerId' | 'vehicleId',
) {
  if (id !== undefined && details === undefined) return id;
  if (id === undefined && details !== undefined) return details;
  const label = field === 'customerId' ? 'cliente' : 'vehículo';
  throw new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Revisá los datos ingresados.',
    fields: {
      [field]: `Elegí un ${label} existente o ingresá los datos del nuevo.`,
    },
  });
}

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly vehicles: VehiclesService,
    private readonly numbering: NumberingService,
  ) {}

  /**
   * Alta de la OT. Con `db` se ejecuta dentro de una transacción existente: la conversión de un
   * presupuesto (TS-42) guarda la orden y el vínculo juntos.
   */
  async create(access: Access, dto: IntakeDto, db?: Tx) {
    const { workshopId, userId } = access;
    const receivedAt = dto.receivedAt ? new Date(dto.receivedAt) : new Date();

    const run = async (tx: Tx) => {
      const appointment = dto.appointmentId
        ? await this.appointments.lockAppointment(
            tx,
            workshopId,
            dto.appointmentId,
            'intake',
          )
        : null;
      if (appointment) {
        if (
          (appointment.customerId &&
            dto.customer &&
            !appointment.workOrderId) ||
          (appointment.vehicleId && dto.vehicle && !appointment.workOrderId) ||
          (appointment.customerId &&
            dto.customerId &&
            dto.customerId.toLowerCase() !== appointment.customerId) ||
          (appointment.vehicleId &&
            dto.vehicleId &&
            dto.vehicleId.toLowerCase() !== appointment.vehicleId)
        ) {
          throw new BadRequestException(
            'El cliente y el vehículo deben coincidir con el turno.',
          );
        }
        if (appointment.workOrderId) {
          const existing = await tx.workOrder.findUniqueOrThrow({
            where: {
              workshopId_id: { workshopId, id: appointment.workOrderId },
            },
            select: workOrderDetails,
          });
          return toDetail(access, existing);
        }
      }
      const customerInput =
        appointment?.customerId ??
        selectOrCreate(dto.customerId, dto.customer, 'customerId');
      const vehicleInput =
        appointment?.vehicleId ??
        selectOrCreate(dto.vehicleId, dto.vehicle, 'vehicleId');
      // Configuración también bloquea la numeración antes de escribir el taller.
      const { value, number } = await this.numbering.allocate(
        tx,
        workshopId,
        'WORK_ORDER',
      );
      const customer =
        typeof customerInput === 'string'
          ? await this.customers.get(access, customerInput, tx)
          : await this.customers.create(access, customerInput, tx);
      const vehicleId =
        typeof vehicleInput === 'string'
          ? vehicleInput
          : (
              await this.vehicles.create(
                access,
                { ...vehicleInput, customerId: customer.id },
                tx,
              )
            ).id;

      if (appointment) {
        await this.appointments.validateRecords(
          tx,
          access,
          customer.id,
          vehicleId,
        );
      }
      const order = await this.vehicles.recordIntake(
        access,
        vehicleId,
        dto.mileage,
        async (db, intake) => {
          const created = await db.workOrder.create({
            data: {
              ...intake,
              customerId: customer.id,
              createdById: userId,
              receivedAt,
              reportedIssue: dto.reportedIssue,
              ...(dto.fuelLevel && {
                fuelLevel: dto.fuelLevel,
                receptionUpdatedAt: new Date(),
                receptionUpdatedById: userId,
              }),
              sequence: value,
              number,
            },
            select: { id: true, createdAt: true },
          });
          // HIS-03: el historial empieza con la creación, en la misma transacción.
          await db.workOrderStatusChange.create({
            data: {
              workshopId,
              workOrderId: created.id,
              fromStatus: null,
              toStatus: 'RECEIVED',
              userId,
              createdAt: created.createdAt,
            },
          });
          return db.workOrder.findUniqueOrThrow({
            where: { id: created.id },
            select: workOrderDetails,
          });
        },
        tx,
      );
      if (appointment) {
        await this.appointments.receive(
          tx,
          access,
          appointment.id,
          order.id,
          customer.id,
          vehicleId,
        );
      }
      // El turno se vincula después de crear la orden.
      const detail = toDetail(
        access,
        appointment ? { ...order, appointment: { id: appointment.id } } : order,
      );
      return 'warnings' in customer
        ? { ...detail, warnings: customer.warnings }
        : detail;
    };
    return db ? run(db) : this.prisma.$transaction(run);
  }

  /** Un mecánico solo ve sus órdenes y las sin asignar; las demás responden 404. */
  async get(access: Access, id: string) {
    const order = await this.prisma.workOrder.findFirst({
      where: { workshopId: access.workshopId, id, ...visibleTo(access) },
      select: workOrderDetails,
    });
    if (!order) throw workOrderNotFound();
    return toDetail(access, order);
  }
}
