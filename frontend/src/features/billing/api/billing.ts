import { request } from '../../../shared/api/http';

import type {
  WorkOrderStatus,
  WorkOrderBilling,
} from '../../work-orders/api/work-orders';

export type BillingRow = {
  needsBreakdown?: boolean;
  status: WorkOrderStatus;
  id: string;
  number: string;
  customerName: string | null;
  settlementNumber: string | null;
  total: string | null;
  totalPaid: string;
  balance: string | null;
  vehicle: string;
  vehicleName?: string;
  vehiclePlate?: string | null;
  canSettle: boolean;
  cancelled: boolean;
  hasPayments: boolean;
  credit: string;
  canRegisterPayment: boolean;
};

export type BillingSummary = {
  pending: string;
  today: string;
  ready: number;
  paid: number;
};

export function listBilling(query: string) {
  return request<{
    activeCount?: number;
    items: BillingRow[];
    total: number;
    summary: BillingSummary;
  }>(query ? `/billing?${query}` : '/billing');
}

export function quickSettlement(id: string, total: string) {
  return request<WorkOrderBilling>(
    '/work-orders/' + encodeURIComponent(id) + '/settlement/quick',
    { method: 'POST', body: { total } },
  );
}

export function resetBilling(id: string, operationId: string) {
  return request<void>(
    '/work-orders/' + encodeURIComponent(id) + '/billing/reset',
    { method: 'POST', body: { operationId } },
  );
}
