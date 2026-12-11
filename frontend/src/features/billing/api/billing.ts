import { request } from '../../../shared/api/http';

export type BillingRow = {
  id: string;
  number: string;
  customerName: string | null;
  settlementNumber: string | null;
  total: string | null;
  totalPaid: string;
  balance: string | null;
  canRegisterPayment: boolean;
};

export function listBilling(query: string) {
  return request<{ items: BillingRow[]; hasMore: boolean }>(
    query ? `/billing?${query}` : '/billing',
  );
}
