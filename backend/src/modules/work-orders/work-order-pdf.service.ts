import { settingsFrom } from './inspection';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { WorkshopSettingsService } from '../workshop-settings/workshop-settings.service';
import { renderWorkOrderPdf } from './work-order-pdf';
import { visibleTo, workOrderNotFound } from './work-order-view';

const userName = { select: { user: { select: { name: true } } } } as const;

/** OT-15 · PDF de la orden para imprimir o descargar, con el mismo alcance que la ficha. */
@Injectable()
export class WorkOrderPdfService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: WorkshopSettingsService,
  ) {}

  async render(access: Access, id: string) {
    const order = await this.prisma.workOrder.findFirst({
      where: { workshopId: access.workshopId, id, ...visibleTo(access) },
      select: {
        number: true,
        status: true,
        receivedAt: true,
        estimatedDeliveryAt: true,
        finishedAt: true,
        deliveredAt: true,
        cancelledAt: true,
        mileage: true,
        reportedIssue: true,
        inspections: {
          orderBy: { version: 'desc' },
          take: 1,
          select: { checks: true, notes: true },
        },
        fuelLevel: true,
        damages: true,
        belongings: true,
        diagnosis: true,
        technicalNotes: true,
        mechanic: userName,
        customer: { select: { name: true, phone: true, taxId: true } },
        vehicle: {
          select: {
            plate: true,
            brand: true,
            model: true,
            year: true,
            vin: true,
          },
        },
        // Las líneas anuladas no se imprimen.
        items: {
          where: { voidedAt: null },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { type: true, code: true, description: true, quantity: true },
        },
        statusChanges: {
          where: { toStatus: 'CANCELLED' },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { note: true },
        },
        workshop: {
          select: {
            name: true,
            orderSettings: true,
            settings: {
              select: {
                taxId: true,
                address: true,
                locality: true,
                contactPhone: true,
                contactEmail: true,
                documentFooter: true,
              },
            },
          },
        },
      },
    });
    if (!order) throw workOrderNotFound();

    const { workshop, customer, vehicle, mechanic, items, statusChanges } =
      order;
    const settings = workshop.settings;
    const content = await renderWorkOrderPdf({
      workshop: {
        name: workshop.name,
        taxId: settings?.taxId ?? null,
        address: settings?.address ?? null,
        locality: settings?.locality ?? null,
        phone: settings?.contactPhone ?? null,
        email: settings?.contactEmail ?? null,
        footer: settings?.documentFooter ?? null,
        logo: await this.settings.readLogoForPdf(access),
      },
      order: {
        ...order,
        showInspection: settingsFrom(workshop.orderSettings).points.length > 0,
        cancelReason: statusChanges[0]?.note ?? null,
        mechanic: mechanic?.user.name ?? null,
        items: items.map((item) => ({
          ...item,
          quantity: item.quantity.toString(),
        })),
      },
      customer,
      vehicle,
      generatedAt: new Date(),
    });
    return { content, filename: `${order.number}.pdf` };
  }
}
