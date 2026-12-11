import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { R2VehiclePhotoStorage } from '../files/r2-vehicle-photo-storage.service';
import { visibleTo } from '../work-orders/work-order-view';
import { validateVehiclePhoto } from './vehicle-photo-image';
import { VehiclesService } from './vehicles.service';

export const VEHICLE_PHOTO_MAX_KB = 500;
export const VEHICLE_PHOTO_MAX_BYTES = VEHICLE_PHOTO_MAX_KB * 1000;
const UPLOAD_GRACE_MS = 5 * 60_000;
const CLEANUP_INTERVAL_MS = 60_000;
const CLEANUP_BATCH_SIZE = 20;
const photoMetadata = {
  id: true,
  workOrderId: true,
  contentType: true,
  size: true,
  createdAt: true,
} as const;

/**
 * Los callbacks bloquean la OT en la reserva y en la confirmación de la carga.
 */
export interface PhotoUploadOptions {
  workOrderId: string;
  reserve: (tx: Prisma.TransactionClient) => Promise<void>;
  confirm: (tx: Prisma.TransactionClient) => Promise<void>;
}

function visiblePhotos(access: Access): Prisma.VehiclePhotoWhereInput {
  if (access.role !== 'MECHANIC') return {};
  return {
    OR: [{ workOrderId: null }, { workOrder: { is: visibleTo(access) } }],
  };
}

function storageUnavailable() {
  return new ServiceUnavailableException({
    statusCode: 503,
    code: 'PHOTO_STORAGE_UNAVAILABLE',
    message: 'No pudimos acceder al almacenamiento de fotos. Volvé a intentar.',
  });
}

@Injectable()
export class VehiclePhotosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VehiclePhotosService.name);
  private cleanupTimer?: NodeJS.Timeout;
  private cleanupRunning?: Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly vehicles: VehiclesService,
    private readonly storage: R2VehiclePhotoStorage,
  ) {}

  onModuleInit() {
    if (!this.storage.isConfigured) return;
    const reconcile = () => void this.reconcilePendingUploads();
    this.cleanupTimer = setInterval(reconcile, CLEANUP_INTERVAL_MS).unref();
    reconcile();
  }

  async onModuleDestroy() {
    clearInterval(this.cleanupTimer);
    await this.cleanupRunning;
  }

  async list(access: Access, vehicleId: string) {
    await this.vehicles.get(access, vehicleId);
    return this.prisma.vehiclePhoto.findMany({
      where: {
        workshopId: access.workshopId,
        vehicleId,
        status: 'READY',
        ...visiblePhotos(access),
      },
      select: photoMetadata,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async add(
    access: Access,
    vehicleId: string,
    content?: Buffer,
    workOrder?: PhotoUploadOptions,
  ) {
    await this.vehicles.get(access, vehicleId);
    if (content && content.length > VEHICLE_PHOTO_MAX_BYTES) {
      throw new PayloadTooLargeException(
        `La foto puede pesar hasta ${VEHICLE_PHOTO_MAX_KB} KB.`,
      );
    }
    const format = content && (await validateVehiclePhoto(content));
    if (!content || !format) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Revisá la foto.',
        fields: {
          photo: `Elegí una foto JPEG, PNG o WebP válida de hasta ${VEHICLE_PHOTO_MAX_KB} KB y 24 megapíxeles.`,
        },
      });
    }

    const { workshopId } = access;
    const id = randomUUID();
    const objectKey = `workshops/${workshopId}/vehicles/${vehicleId}/${id}.${format.extension}`;
    this.storage.assertConfigured();

    // Si R2 guarda el objeto y se pierde PostgreSQL, su clave ya quedó registrada.
    const cleanupAfter = new Date(Date.now() + UPLOAD_GRACE_MS);
    try {
      await this.prisma.$transaction(async (tx) => {
        await workOrder?.reserve(tx);
        await tx.vehiclePhoto.create({
          data: {
            id,
            workshopId,
            vehicleId,
            workOrderId: workOrder?.workOrderId ?? null,
            objectKey,
            contentType: format.contentType,
            size: content.length,
            status: 'PENDING',
            cleanupAfter,
          },
          select: { id: true },
        });
      });
    } catch (error) {
      // Los rechazos de la reserva (orden cerrada, cupo) llegan tal cual al cliente.
      if (error instanceof HttpException) throw error;
      throw storageUnavailable();
    }
    try {
      await this.storage.save(objectKey, content, format.contentType);
    } catch {
      if (workOrder) await this.releasePending(id);
      throw storageUnavailable();
    }

    try {
      const confirmPhoto = (tx: Prisma.TransactionClient) =>
        tx.vehiclePhoto.update({
          where: { id, status: 'PENDING', cleanupAfter: { gt: new Date() } },
          data: { status: 'READY', cleanupAfter: null },
          select: photoMetadata,
        });
      if (!workOrder) return await confirmPhoto(this.prisma);
      return await this.prisma.$transaction(async (tx) => {
        await workOrder.confirm(tx);
        return confirmPhoto(tx);
      });
    } catch (error) {
      try {
        // Si se perdió la respuesta de PostgreSQL, conservá el objeto si quedó registrado.
        const saved = await this.prisma.vehiclePhoto.findUnique({
          where: { id, status: 'READY' },
          select: photoMetadata,
        });
        if (saved) return saved;
      } catch {
        this.logger.warn('No se pudo confirmar el registro de una foto.');
      }
      if (workOrder) await this.releasePending(id);
      if (error instanceof HttpException) throw error;
      throw storageUnavailable();
    }
  }

  /** Con `workOrderId`, la foto además debe estar ligada a esa orden. */
  async read(
    access: Access,
    vehicleId: string,
    id: string,
    workOrderId?: string,
  ) {
    const photo = await this.prisma.vehiclePhoto.findFirst({
      where: {
        id,
        workshopId: access.workshopId,
        vehicleId,
        status: 'READY',
        ...(workOrderId ? { workOrderId } : {}),
        ...visiblePhotos(access),
      },
      select: { objectKey: true, contentType: true, size: true },
    });
    if (!photo) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'VEHICLE_PHOTO_NOT_FOUND',
        message: 'No se encontró la foto del vehículo.',
      });
    }
    try {
      const content = await this.storage.read(photo.objectKey, photo.size);
      return { content, contentType: photo.contentType };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw storageUnavailable();
    }
  }

  async reconcilePendingUploads() {
    this.cleanupRunning ??= this.cleanupExpiredUploads().finally(() => {
      this.cleanupRunning = undefined;
    });
    await this.cleanupRunning;
  }

  private async releasePending(id: string) {
    try {
      // Libera el cupo ahora y conserva el plazo de limpieza ante un resultado incierto de R2.
      await this.prisma.vehiclePhoto.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'DELETING' },
      });
    } catch {
      this.logger.warn('No se pudo liberar la reserva de una foto.');
    }
  }

  private async cleanupExpiredUploads() {
    try {
      const cutoff = new Date();
      const expired = await this.prisma.vehiclePhoto.findMany({
        where: { cleanupAfter: { lte: cutoff } },
        select: { id: true, objectKey: true },
        orderBy: [{ cleanupAfter: 'asc' }, { id: 'asc' }],
        take: CLEANUP_BATCH_SIZE,
      });
      for (const { id, objectKey } of expired) {
        // Una carga reclamada para eliminar ya no se puede confirmar. Si R2
        // falla, se conserva el registro y otro ciclo vuelve a intentarlo.
        const claim = await this.prisma.vehiclePhoto.updateMany({
          where: { id, cleanupAfter: { lte: cutoff } },
          data: {
            status: 'DELETING',
            cleanupAfter: new Date(Date.now() + CLEANUP_INTERVAL_MS),
          },
        });
        if (!claim.count) continue;
        try {
          await this.storage.remove(objectKey);
        } catch {
          this.logger.warn('No se pudo retirar una carga pendiente de R2.');
          continue;
        }
        await this.prisma.vehiclePhoto.deleteMany({
          where: { id, status: 'DELETING' },
        });
      }
    } catch {
      this.logger.warn(
        'No se pudieron reconciliar las cargas pendientes de fotos.',
      );
    }
  }
}
