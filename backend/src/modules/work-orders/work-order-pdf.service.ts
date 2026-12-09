import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { WorkshopSettingsService } from '../workshop-settings/workshop-settings.service';
import { renderWorkOrderPdf } from './work-order-pdf';
import { visibleTo, workOrderNotFound } from './work-order-view';

const userName = { select: { user: { select: { name: true } } } } as const;

/** OT-15 · PDF de la orden para imprimir o descargar, con el mismo alcance que la ficha. */
@Injectable()
export class WorkOrderPdfService {
  private readonly logger = new Logger(WorkOrderPdfService.name);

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
        logo: await this.logo(access),
      },
      order: {
        ...order,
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

  /** Logo del taller en PNG (el PDF no admite WebP). Sin logo o ilegible, el PDF sale igual. */
  private async logo(access: Access) {
    try {
      const { content } = await this.settings.readLogo(access);
      return await sharp(content, { limitInputPixels: 24_000_000 })
        .resize(400, 300, { fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();
    } catch (error) {
      if (!(error instanceof NotFoundException)) {
        this.logger.warn('No se pudo preparar el logo para el PDF de la OT.');
      }
      return null;
    }
  }
}
