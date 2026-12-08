import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { CustomersService } from '../customers/customers.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import { NumberingService } from '../workshop-settings/numbering.service';
import type { CreateWorkOrderDto } from './dto';

const workOrderDetails = {
  id: true,
  number: true,
  status: true,
  customerId: true,
  vehicleId: true,
  createdById: true,
  receivedAt: true,
  mileage: true,
  reportedIssue: true,
  createdAt: true,
} satisfies Prisma.WorkOrderSelect;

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

  async create(access: Access, dto: CreateWorkOrderDto) {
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

    return this.prisma.$transaction(async (tx) => {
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
        (db, intake) =>
          db.workOrder.create({
            data: {
              ...intake,
              customerId: customer.id,
              createdById: userId,
              receivedAt,
              reportedIssue: dto.reportedIssue,
              sequence: value,
              number,
            },
            select: workOrderDetails,
          }),
        tx,
      );
      return 'warnings' in customer
        ? { ...order, warnings: customer.warnings }
        : order;
    });
  }

  async get({ workshopId }: Access, id: string) {
    const order = await this.prisma.workOrder.findUnique({
      where: { workshopId_id: { workshopId, id } },
      select: workOrderDetails,
    });
    if (!order) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'WORK_ORDER_NOT_FOUND',
        message: 'No se encontró la orden de trabajo.',
      });
    }
    return order;
  }
}
