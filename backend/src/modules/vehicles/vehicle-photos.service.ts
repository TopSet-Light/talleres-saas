import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { detectImageFormat } from '../files/image-format';
import { R2VehiclePhotoStorage } from '../files/r2-vehicle-photo-storage.service';
import { VehiclesService } from './vehicles.service';

export const VEHICLE_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const photoMetadata = {
  id: true,
  contentType: true,
  size: true,
  createdAt: true,
} as const;

function storageUnavailable() {
  return new ServiceUnavailableException({
    statusCode: 503,
    code: 'PHOTO_STORAGE_UNAVAILABLE',
    message: 'No pudimos acceder al almacenamiento de fotos. Volvé a intentar.',
  });
}

@Injectable()
export class VehiclePhotosService {
  private readonly logger = new Logger(VehiclePhotosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vehicles: VehiclesService,
    private readonly storage: R2VehiclePhotoStorage,
  ) {}

  async list(access: Access, vehicleId: string) {
    await this.vehicles.get(access, vehicleId);
    return this.prisma.vehiclePhoto.findMany({
      where: { workshopId: access.workshopId, vehicleId },
      select: photoMetadata,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async add(access: Access, vehicleId: string, content?: Buffer) {
    await this.vehicles.get(access, vehicleId);
    if (content && content.length > VEHICLE_PHOTO_MAX_BYTES) {
      throw new PayloadTooLargeException('La foto puede pesar hasta 2 MB.');
    }
    const format = content && detectImageFormat(content);
    if (!content || !format) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Revisá la foto.',
        fields: { photo: 'Elegí una foto JPEG, PNG o WebP de hasta 2 MB.' },
      });
    }

    const { workshopId } = access;
    const id = randomUUID();
    const objectKey = `workshops/${workshopId}/vehicles/${vehicleId}/${id}.${format.extension}`;
    try {
      await this.storage.save(objectKey, content, format.contentType);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      await this.cleanup(objectKey);
      throw storageUnavailable();
    }
    try {
      return await this.prisma.vehiclePhoto.create({
        data: {
          id,
          workshopId,
          vehicleId,
          objectKey,
          contentType: format.contentType,
          size: content.length,
        },
        select: photoMetadata,
      });
    } catch {
      try {
        // Si se perdió la respuesta de PostgreSQL, conservá el objeto si quedó registrado.
        const saved = await this.prisma.vehiclePhoto.findUnique({
          where: { id },
          select: photoMetadata,
        });
        if (saved) return saved;
        await this.cleanup(objectKey);
      } catch {
        this.logger.warn('No se pudo confirmar el registro de una foto.');
      }
      throw storageUnavailable();
    }
  }

  async read({ workshopId }: Access, vehicleId: string, id: string) {
    const photo = await this.prisma.vehiclePhoto.findFirst({
      where: { id, workshopId, vehicleId },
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

  private async cleanup(objectKey: string) {
    try {
      await this.storage.remove(objectKey);
    } catch {
      this.logger.warn('No se pudo limpiar una foto sin registro confirmado.');
    }
  }
}
