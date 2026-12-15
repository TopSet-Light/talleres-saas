import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { VehiclePhotosService } from '../vehicles/vehicle-photos.service';
import { isClosed } from './status';
import { lockWorkOrder } from './work-order-lock';
import {
  conflict,
  visibleTo,
  workOrderClosed,
  workOrderNotFound,
} from './work-order-view';

/** Tope de fotos por orden, contando las cargas en curso. */
export const WORK_ORDER_PHOTO_LIMIT = 20;

/**
 * OT-10 · Fotos de la OT. Son fotos del vehículo de la orden, ligadas a ella: usan el mismo
 * almacenamiento privado, formatos y tamaño que las fotos del vehículo y aparecen también en
 * su ficha. Solo se cargan y consultan a través de una orden que el usuario puede ver.
 */
@Injectable()
export class WorkOrderPhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: VehiclePhotosService,
  ) {}

  async add(access: Access, id: string, content?: Buffer) {
    const { vehicleId } = await this.findVisible(access, id);
    const lockOpenOrder = async (tx: Prisma.TransactionClient) => {
      const order = await lockWorkOrder(tx, access, id);
      if (isClosed(order.status)) throw workOrderClosed();
      if (order.vehicleId !== vehicleId)
        throw conflict(
          'EDIT_CONFLICT',
          'Cambió el vehículo de la orden. Recargá la ficha antes de subir la foto.',
        );
    };
    return this.photos.add(access, vehicleId, content, {
      workOrderId: id,
      confirm: lockOpenOrder,
      // Con la orden bloqueada, dos cargas simultáneas no superan el tope.
      reserve: async (tx) => {
        await lockOpenOrder(tx);
        const count = await tx.vehiclePhoto.count({
          where: {
            workshopId: access.workshopId,
            workOrderId: id,
            OR: [
              { status: 'READY' },
              { status: 'PENDING', cleanupAfter: { gt: new Date() } },
            ],
          },
        });
        if (count >= WORK_ORDER_PHOTO_LIMIT) {
          throw conflict(
            'PHOTO_LIMIT_REACHED',
            `La orden admite hasta ${WORK_ORDER_PHOTO_LIMIT} fotos.`,
          );
        }
      },
    });
  }

  async read(access: Access, id: string, photoId: string) {
    const { vehicleId } = await this.findVisible(access, id);
    return this.photos.read(access, vehicleId, photoId, id);
  }

  private async findVisible(access: Access, id: string) {
    const order = await this.prisma.workOrder.findFirst({
      where: { workshopId: access.workshopId, id, ...visibleTo(access) },
      select: { vehicleId: true },
    });
    if (!order) throw workOrderNotFound();
    return order;
  }
}
