import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { CustomersService } from '../customers/customers.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import { NumberingService } from '../workshop-settings/numbering.service';
import type { CreateWorkOrderDto } from './dto';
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
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly vehicles: VehiclesService,
    private readonly numbering: NumberingService,
  ) {}

  /**
   * Alta de la OT. Con `db` se ejecuta dentro de una transacción existente: la conversión de un
   * presupuesto (TS-42) guarda la orden y el vínculo juntos.
   */
  async create(access: Access, dto: CreateWorkOrderDto, db?: Tx) {
    const customerInput = selectOrCreate(
      dto.customerId,
      dto.customer,
      'customerId',
    );
    const vehicleInput = selectOrCreate(
      dto.vehicleId,
      dto.vehicle,
      'vehicleId',
    );
    const { workshopId, userId } = access;
    const receivedAt = dto.receivedAt ? new Date(dto.receivedAt) : new Date();

    const run = async (tx: Tx) => {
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
      const detail = toDetail(access, order);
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
