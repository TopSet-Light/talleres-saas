import {
  handleDeleteError,
  readRecordPage,
  recordStatus,
} from '../../common/record-page';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, type WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { hasPermission } from '../auth/permissions';
import { customerNameMatches } from '../customers/customer-name';
import { MAX_MILEAGE, normalizePlate } from './dto';
import type {
  CreateVehicleDto,
  ListVehiclesDto,
  UpdateVehicleDto,
} from './dto';
import { vehicleProfile } from './vehicle-profile';

export const VEHICLE_HISTORY_READER = Symbol('VEHICLE_HISTORY_READER');

export type VehicleRepair = {
  id: string;
  number?: string;
  status?: WorkOrderStatus;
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

function vehicleFilter(
  workshopId: string,
  query?: string,
  active?: boolean,
  byModel = false,
  ownerIds: string[] = [],
): Prisma.VehicleWhereInput {
  const plate = query && normalizePlate(query);
  const words = byModel && query ? query.split(/\s+/).filter(Boolean) : [];
  return {
    workshopId,
    active,
    OR: query
      ? [
          ...(plate ? [{ plate: { contains: literalSearch(plate) } }] : []),
          { vin: { contains: literalSearch(query), mode: 'insensitive' } },
          ...(ownerIds.length ? [{ customerId: { in: ownerIds } }] : []),
          ...(words.length
            ? [
                {
                  AND: words.map((word) => ({
                    OR: [
                      {
                        brand: {
                          contains: literalSearch(word),
                          mode: 'insensitive' as const,
                        },
                      },
                      {
                        model: {
                          contains: literalSearch(word),
                          mode: 'insensitive' as const,
                        },
                      },
                    ],
                  })),
                },
              ]
            : []),
        ]
      : undefined,
  };
}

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
    db?: Prisma.TransactionClient,
  ) {
    const create = async (tx: Prisma.TransactionClient) => {
      await this.ensureActiveOwner(tx, workshopId, customerId);
      return tx.vehicle.create({
        data: {
          ...dto,
          manualMileage: dto.mileage,
          workshop: { connect: { id: workshopId } },
          customer: {
            connect: { workshopId_id: { workshopId, id: customerId } },
          },
        },
        select: vehicleProfile,
      });
    };
    try {
      return await (db ? create(db) : this.prisma.$transaction(create));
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

  /** `limit` acota el resultado para la búsqueda global (HIS-01); sin él, lista todo. */
  /**
   * Busca por patente o VIN. `byModel` (búsqueda global, HIS-01) también acepta marca y modelo:
   * cada palabra debe aparecer en alguno de los dos («fiat cronos», «hilux»).
   */
  list(
    { workshopId }: Access,
    query?: string,
    limit?: number,
    {
      byModel = false,
      skip,
      active,
      ownerIds,
    }: {
      byModel?: boolean;
      skip?: number;
      active?: boolean;
      ownerIds?: string[];
    } = {},
    db: Prisma.TransactionClient = this.prisma,
  ) {
    return db.vehicle.findMany({
      where: vehicleFilter(workshopId, query, active, byModel, ownerIds),
      skip,
      select: {
        ...vehicleProfile,
        ...(skip !== undefined
          ? { customer: { select: { name: true, phone: true } } }
          : {}),
      },
      orderBy: [{ active: 'desc' }, { plate: 'asc' }, { id: 'asc' }],
      take: limit,
    });
  }

  /** `byOwner` también encuentra los vehículos por el nombre de su titular actual. */
  async listPage(access: Access, dto: ListVehiclesDto) {
    const active = recordStatus(dto.status);
    const byModel = dto.byModel === 'true';
    const owners =
      dto.byOwner === 'true' && dto.q
        ? await this.prisma.$queryRaw<{ id: string }[]>`
            SELECT id FROM cliente
            WHERE taller_id = ${access.workshopId}::uuid
              AND ${customerNameMatches(dto.q)}
          `
        : [];
    const ownerIds = owners.map(({ id }) => id);
    const where = vehicleFilter(
      access.workshopId,
      dto.q,
      active,
      byModel,
      ownerIds,
    );
    return readRecordPage(
      this.prisma,
      dto,
      (db) => db.vehicle.count({ where }),
      (db, skip, take) =>
        this.list(access, dto.q, take, { skip, active, byModel, ownerIds }, db),
    );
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
    return this.updateProfile(workshopId, id, {
      ...dto,
      ...(dto.mileage !== undefined
        ? { manualMileage: dto.mileage, manualMileageAt: new Date() }
        : {}),
    });
  }

  async remove({ workshopId }: Access, id: string) {
    try {
      await this.prisma.vehicle.delete({
        where: { workshopId_id: { workshopId, id } },
        select: { id: true },
      });
    } catch (error) {
      handleDeleteError(error, vehicleNotFound);
    }
  }

  archive({ workshopId }: Access, id: string) {
    return this.updateProfile(workshopId, id, { active: false });
  }

  private async updateProfile(
    workshopId: string,
    id: string,
    data: Prisma.VehicleUpdateInput,
  ) {
    try {
      return await this.prisma.vehicle.update({
        where: { workshopId_id: { workshopId, id } },
        data,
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

  async getNotes({ workshopId }: Access, id: string) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { workshopId_id: { workshopId, id } },
      select: { notes: true },
    });
    if (!vehicle) throw vehicleNotFound();
    return vehicle;
  }

  async updateNotes(
    { workshopId }: Access,
    id: string,
    notes: string | null | undefined,
  ) {
    if (notes === undefined) {
      throw validationError({ notes: 'Enviá las observaciones del vehículo.' });
    }
    try {
      return await this.prisma.vehicle.update({
        where: { workshopId_id: { workshopId, id } },
        data: { notes },
        select: { notes: true },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw vehicleNotFound();
      }
      throw error;
    }
  }

  async getOwnership({ workshopId }: Access, id: string) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { workshopId_id: { workshopId, id } },
      select: {
        ownershipHistory: {
          orderBy: [
            { endedAt: { sort: 'desc', nulls: 'first' } },
            { startedAt: 'desc' },
            { id: 'asc' },
          ],
          select: {
            id: true,
            customerId: true,
            startedAt: true,
            endedAt: true,
          },
        },
      },
    });
    if (!vehicle) throw vehicleNotFound();
    return vehicle.ownershipHistory;
  }

  async changeOwner({ workshopId }: Access, id: string, customerId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const where = { workshopId_id: { workshopId, id } };
        const vehicle = await tx.vehicle.findUnique({
          where,
          select: { id: true },
        });
        if (!vehicle) throw vehicleNotFound();
        await this.ensureActiveOwner(tx, workshopId, customerId);
        // El trigger conserva los períodos de titularidad en la misma escritura.
        return tx.vehicle.update({
          where,
          data: { customerId },
          select: { customerId: true },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') throw vehicleNotFound();
        if (error.code === 'P2003') {
          throw validationError({
            customerId: 'Elegí un cliente de tu taller.',
          });
        }
      }
      throw error;
    }
  }

  private async ensureActiveOwner(
    tx: Prisma.TransactionClient,
    workshopId: string,
    customerId: string,
  ) {
    // El bloqueo comparte la transacción con la asociación y se serializa con el archivado.
    const [customer] = await tx.$queryRaw<{ active: boolean }[]>`
      SELECT active FROM cliente
      WHERE taller_id = ${workshopId}::uuid AND id = ${customerId}::uuid FOR SHARE
    `;
    if (!customer) {
      throw validationError({ customerId: 'Elegí un cliente de tu taller.' });
    }
    if (!customer.active) {
      throw validationError({
        customerId:
          'Elegí un cliente activo. El titular seleccionado está archivado.',
      });
    }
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
    transaction?: Prisma.TransactionClient,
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
    const save = async (tx: Prisma.TransactionClient) => {
      // El UPDATE toma el bloqueo de la ficha y serializa los ingresos del vehículo.
      const { count } = await tx.vehicle.updateMany({
        where: { workshopId, id: vehicleId, active: true },
        data: { mileage },
      });
      if (!count) {
        const vehicle = await tx.vehicle.findUnique({
          where: { workshopId_id: { workshopId, id: vehicleId } },
          select: { active: true },
        });
        if (!vehicle) throw vehicleNotFound();
        throw validationError({
          vehicleId: 'Elegí un vehículo activo para registrar el ingreso.',
        });
      }
      return saveIntake(tx, { workshopId, vehicleId, mileage });
    };
    return transaction ? save(transaction) : this.prisma.$transaction(save);
  }
}
