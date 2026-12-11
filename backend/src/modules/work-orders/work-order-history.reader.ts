import type { PrismaService } from '../../database/prisma.service';
import type { VehicleHistoryReader } from '../vehicles/vehicles.service';
import { visibleTo } from './work-order-view';

/**
 * HIS-02 / VEH-04 · Reparaciones del vehículo. Incluye las OT de titulares anteriores: cada orden
 * conserva el cliente registrado al ingreso. El Mecánico ve solo las suyas y las que no tienen
 * mecánico, igual que en el tablero y la ficha.
 */
export function createVehicleHistoryReader(
  prisma: PrismaService,
): VehicleHistoryReader {
  return (access, vehicleId) =>
    prisma.workOrder.findMany({
      where: { workshopId: access.workshopId, vehicleId, ...visibleTo(access) },
      orderBy: [{ receivedAt: 'desc' }, { sequence: 'desc' }],
      select: {
        id: true,
        number: true,
        status: true,
        customerId: true,
        receivedAt: true,
        mileage: true,
      },
    });
}
