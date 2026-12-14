import type { PrismaService } from '../../database/prisma.service';
import { hasPermission } from '../auth/permissions';
import type { CustomerHistoryReader } from '../customers/customers.service';

export function createCustomerPaymentsReader(
  prisma: PrismaService,
): CustomerHistoryReader {
  return async (access, customerId) => {
    if (!hasPermission(access.role, 'pricing.manage')) return null;
    const payments = await prisma.workOrderPayment.findMany({
      where: {
        workshopId: access.workshopId,
        workOrder: { customerId },
      },
      select: {
        id: true,
        type: true,
        amount: true,
        createdAt: true,
        workOrderId: true,
        workOrder: { select: { number: true } },
        adjustments: {
          select: {
            id: true,
            type: true,
            amount: true,
            reason: true,
            createdAt: true,
          },
        },
      },
    });
    const items = payments.flatMap((payment) => {
      const order = {
        workOrderId: payment.workOrderId,
        number: payment.workOrder.number,
      };
      return [
        {
          ...order,
          id: payment.id,
          status: payment.type,
          date: payment.createdAt,
          amount: payment.amount.toFixed(2),
        },
        ...payment.adjustments.map((adjustment) => ({
          ...order,
          id: adjustment.id,
          status: adjustment.type,
          date: adjustment.createdAt,
          amount: adjustment.amount.toFixed(2),
          description: adjustment.reason,
        })),
      ];
    });
    return items.sort(
      (left, right) =>
        right.date.getTime() - left.date.getTime() ||
        right.id.localeCompare(left.id),
    );
  };
}
