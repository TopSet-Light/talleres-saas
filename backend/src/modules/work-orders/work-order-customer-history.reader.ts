import type { PrismaService } from '../../database/prisma.service';
import type { CustomerHistoryReader } from '../customers/customers.service';
import { visibleTo } from './work-order-view';

/**
 * HIS-02 · OT de un cliente: las que trajo como titular al ingreso, aunque después haya vendido
 * el vehículo. El Mecánico ve solo las suyas y las que no tienen mecánico.
 */
export function createCustomerWorkOrdersReader(
  prisma: PrismaService,
): CustomerHistoryReader {
  return async (access, customerId) => {
    const orders = await prisma.workOrder.findMany({
      where: {
        workshopId: access.workshopId,
        customerId,
        ...visibleTo(access),
      },
      orderBy: [{ receivedAt: 'desc' }, { sequence: 'desc' }],
      select: {
        id: true,
        number: true,
        status: true,
        receivedAt: true,
        vehicle: { select: { plate: true, brand: true, model: true } },
      },
    });
    return orders.map(({ id, number, status, receivedAt, vehicle }) => ({
      id,
      number,
      status,
      date: receivedAt,
      vehicle,
    }));
  };
}
