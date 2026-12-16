import { estimateVehicleFields, freeVehicleName } from './estimate-view';
import type { PrismaService } from '../../database/prisma.service';
import { hasPermission } from '../auth/permissions';
import type { CustomerHistoryReader } from '../customers/customers.service';

/**
 * HIS-02 · Presupuestos dirigidos a un cliente registrado. Solo quien gestiona presupuestos los
 * consulta: para el resto la categoría figura como restringida. Los contactos sin ficha no
 * tienen historial de cliente.
 */
export function createCustomerEstimatesReader(
  prisma: PrismaService,
): CustomerHistoryReader {
  return async (access, customerId) => {
    if (!hasPermission(access.role, 'estimates.manage')) return null;
    const estimates = await prisma.estimate.findMany({
      where: { workshopId: access.workshopId, customerId, deletedAt: null },
      orderBy: [{ createdAt: 'desc' }, { sequence: 'desc' }],
      select: {
        id: true,
        number: true,
        status: true,
        createdAt: true,
        total: true,
        ...estimateVehicleFields,
        vehicle: { select: { plate: true, brand: true, model: true } },
      },
    });
    return estimates.map((estimate) => ({
      id: estimate.id,
      number: estimate.number,
      status: estimate.status,
      date: estimate.createdAt,
      amount: estimate.total.toFixed(2),
      // Vehículo registrado, o la descripción libre de un presupuesto sin ficha.
      vehicle: estimate.vehicle,
      title: estimate.vehicle
        ? undefined
        : [freeVehicleName(estimate), estimate.vehiclePlate]
            .filter(Boolean)
            .join(' · ') || undefined,
    }));
  };
}
