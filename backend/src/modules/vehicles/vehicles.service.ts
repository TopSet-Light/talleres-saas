import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { hasPermission } from '../auth/permissions';
import { MAX_MILEAGE, normalizePlate } from './dto';
import type { CreateVehicleDto, UpdateVehicleDto } from './dto';
import { vehicleProfile } from './vehicle-profile';

export const VEHICLE_HISTORY_READER = Symbol('VEHICLE_HISTORY_READER');

export type VehicleRepair = {
  id: string;
  customerId: string;
  receivedAt: Date;
  mileage: number;
};

// EP-04 lee el cliente registrado en la OT, independiente del titular actual.
export type VehicleHistoryReader = (
  access: Access,
  vehicleId: string,
) => Promise<readonly VehicleRepair[]>;

type VehicleIntake = {
  workshopId: string;
  vehicleId: string;
  mileage: number;
};

function vehicleNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'VEHICLE_NOT_FOUND',
    message: 'No se encontró el vehículo.',
  });
}

function validationError(fields: Record<string, string>) {
  return new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Revisá los datos ingresados.',
    fields,
  });
}

function literalSearch(text: string) {
  return text.replace(/[\\%_]/g, '\\$&');
}

function rethrowPlateConflict(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  ) {
    const target = error.meta?.target;
    if (
      target === 'vehiculo_patente_activa_por_taller' ||
      (Array.isArray(target) &&
        target.includes('taller_id') &&
        target.includes('patente'))
    ) {
      const message = 'Ya hay un vehículo activo con esa patente.';
      throw new ConflictException({
        statusCode: 409,
        code: 'VEHICLE_PLATE_IN_USE',
        message,
        fields: { plate: message },
      });
    }
  }
  throw error;
}

@Injectable()
export class VehiclesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(VEHICLE_HISTORY_READER)
    private readonly historyReader?: VehicleHistoryReader,
  ) {}

  async create(
    { workshopId }: Access,
    { customerId, ...dto }: CreateVehicleDto,
  ) {
    try {
      return await this.prisma.vehicle.create({
        data: {
          ...dto,
          workshop: { connect: { id: workshopId } },
          customer: {
            connect: { workshopId_id: { workshopId, id: customerId } },
          },
        },
        select: vehicleProfile,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2025' || error.code === 'P2018')
      ) {
        throw validationError({ customerId: 'Elegí un cliente de tu taller.' });
      }
      rethrowPlateConflict(error);
    }
  }

  list({ workshopId }: Access, query?: string) {
    const plate = query && normalizePlate(query);
    return this.prisma.vehicle.findMany({
      where: {
        workshopId,
        OR: query
          ? [
              ...(plate ? [{ plate: { contains: literalSearch(plate) } }] : []),
              { vin: { contains: literalSearch(query), mode: 'insensitive' } },
            ]
          : undefined,
      },
      select: vehicleProfile,
      orderBy: [{ active: 'desc' }, { plate: 'asc' }, { id: 'asc' }],
    });
  }

  async get({ workshopId }: Access, id: string) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { workshopId_id: { workshopId, id } },
      select: vehicleProfile,
    });
    if (!vehicle) throw vehicleNotFound();
    return vehicle;
  }

  async update({ workshopId }: Access, id: string, dto: UpdateVehicleDto) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw validationError({ body: 'Enviá al menos un campo para editar.' });
    }
    try {
      return await this.prisma.vehicle.update({
        where: { workshopId_id: { workshopId, id } },
        data: dto,
        select: vehicleProfile,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw vehicleNotFound();
      }
      rethrowPlateConflict(error);
    }
  }

  async getHistory(access: Access, id: string) {
    const vehicle = await this.get(access, id);
    return {
      vehicleId: vehicle.id,
      workOrders: this.historyReader
        ? {
            status: 'available' as const,
            items: await this.historyReader(access, vehicle.id),
          }
        : { status: 'unavailable' as const },
    };
  }

  // EP-04 guarda la OT con la lectura recibida usando esta misma transacción.
  recordIntake<T>(
    access: Access,
    vehicleId: string,
    mileage: number,
    saveIntake: (
      tx: Prisma.TransactionClient,
      intake: VehicleIntake,
    ) => Promise<T>,
  ) {
    if (!hasPermission(access.role, 'workOrders.open')) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'No tenés permiso para realizar esta acción.',
      });
    }
    if (!Number.isInteger(mileage) || mileage < 0 || mileage > MAX_MILEAGE) {
      throw validationError({
        mileage: 'Ingresá un kilometraje entero entre 0 y 2147483647.',
      });
    }
    const { workshopId } = access;
    return this.prisma.$transaction(async (tx) => {
      // El UPDATE toma el bloqueo de la ficha y serializa los ingresos del vehículo.
      const { count } = await tx.vehicle.updateMany({
        where: { workshopId, id: vehicleId },
        data: { mileage },
      });
      if (!count) throw vehicleNotFound();
      return saveIntake(tx, { workshopId, vehicleId, mileage });
    });
  }
}
