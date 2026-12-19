import { Injectable } from '@nestjs/common';
import { Prisma, WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import {
  toDateOnly,
  estimateVehicleFields,
  freeVehicleName,
} from '../estimates/estimate-view';
import { ProductsService } from '../products/products.service';
import { SettlementsService } from '../settlements/settlements.service';
import { settingsFrom } from '../work-orders/inspection';
import { ACTIVE_STATUSES } from '../work-orders/status';
import { visibleTo } from '../work-orders/work-order-view';

const vehicleSummary = {
  id: true,
  plate: true,
  brand: true,
  model: true,
} satisfies Prisma.VehicleSelect;

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settlements: SettlementsService,
    private readonly products: ProductsService,
  ) {}

  async indicators(access: Access) {
    const visibleOrders = {
      workshopId: access.workshopId,
      ...visibleTo(access),
    };
    const workOrdersByStatus = this.prisma.workOrder.groupBy({
      by: ['status'],
      where: visibleOrders,
      _count: { _all: true },
    });
    const [vehiclesInWorkshop, groups, workshop] =
      await this.prisma.$transaction(
        [
          this.prisma.vehicle.count({
            where: {
              workshopId: access.workshopId,
              workOrders: {
                some: {
                  ...visibleOrders,
                  status: { in: [...ACTIVE_STATUSES] },
                },
              },
            },
          }),
          workOrdersByStatus,
          this.prisma.workshop.findUniqueOrThrow({
            where: { id: access.workshopId },
            select: { orderSettings: true },
          }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    const counts = new Map(
      groups.map(({ status, _count }) => [status, _count._all]),
    );
    // Las etapas que el taller quitó en Configuración no se muestran; no pueden tener OT.
    const { disabled } = settingsFrom(workshop.orderSettings);
    return {
      vehiclesInWorkshop,
      workOrdersByStatus: Object.values(WorkOrderStatus)
        .filter((status) => !disabled.includes(status))
        .map((status) => ({ status, count: counts.get(status) ?? 0 })),
    };
  }

  async pendingDeliveries(access: Access) {
    const items = await this.prisma.workOrder.findMany({
      where: { workshopId: access.workshopId, status: 'READY_FOR_DELIVERY' },
      orderBy: [{ finishedAt: 'asc' }, { sequence: 'asc' }],
      select: {
        id: true,
        number: true,
        status: true,
        finishedAt: true,
        estimatedDeliveryAt: true,
        vehicle: { select: vehicleSummary },
      },
    });
    return { items };
  }

  pendingBalances(access: Access, page?: number) {
    return this.settlements.listBilling(access, { balance: 'pending', page });
  }

  async pendingEstimates(access: Access) {
    const estimates = await this.prisma.estimate.findMany({
      where: { workshopId: access.workshopId, status: 'SENT', deletedAt: null },
      orderBy: [{ sentAt: 'asc' }, { sequence: 'asc' }],
      select: {
        id: true,
        number: true,
        status: true,
        sentAt: true,
        validUntil: true,
        customer: { select: { id: true, name: true } },
        contactName: true,
        vehicle: { select: vehicleSummary },
        ...estimateVehicleFields,
      },
    });
    return {
      items: estimates.map((estimate) => ({
        id: estimate.id,
        number: estimate.number,
        status: estimate.status,
        sentAt: estimate.sentAt,
        customer: estimate.customer,
        contactName: estimate.contactName,
        vehicle: estimate.vehicle,
        vehicleDescription:
          [freeVehicleName(estimate), estimate.vehiclePlate]
            .filter(Boolean)
            .join(' · ') || null,
        validUntil: toDateOnly(estimate.validUntil),
      })),
    };
  }

  async lowStock(access: Access) {
    const products = await this.products.list(access, undefined, true);
    return {
      items: products.map(({ id, code, name, currentStock, minimumStock }) => ({
        id,
        code,
        name,
        currentStock,
        minimumStock,
      })),
    };
  }
}
