import { request } from '../../../shared/api/http';
import type { Vehicle } from '../../vehicles/api/vehicles';

export type CustomerType = 'INDIVIDUAL' | 'COMPANY';

export type CustomerSummary = {
  id: string;
  type: CustomerType;
  name: string | null;
  phone: string;
  taxId: string | null;
  active: boolean;
};

export type Customer = CustomerSummary & {
  email: string | null;
  address: string | null;
  notes: string | null;
  createdAt: string;
};

export type DuplicateMatch = Pick<Customer, 'id' | 'name' | 'active'> & {
  matchedFields: ('phone' | 'taxId' | 'email')[];
};

type SavedCustomer = Customer & {
  warnings?: { code: 'POSSIBLE_DUPLICATE'; matches: DuplicateMatch[] }[];
};

export type HistoryOperation = {
  id?: string;
  workOrderId?: string;
  number?: string | number;
  title?: string;
  description?: string;
  date?: string;
  createdAt?: string;
  status?: string;
  amount?: string | number;
  /** Vehículo de la operación; la pantalla le da formato a la patente. */
  vehicle?: {
    brand: string | null;
    model: string | null;
    plate: string | null;
  } | null;
};

export type HistoryCategory =
  | { status: 'unavailable' }
  | { status: 'restricted' }
  | { status: 'available'; items: HistoryOperation[] };

type CustomerHistory = {
  customerId: string;
  workOrders: HistoryCategory;
  estimates: HistoryCategory;
  payments: HistoryCategory;
};

type CustomerChanges = Pick<
  Customer,
  'type' | 'name' | 'phone' | 'taxId' | 'email' | 'address' | 'notes'
>;

export function searchActiveCustomers(query: string) {
  const params = new URLSearchParams({ page: '1', status: 'active' });
  if (query) params.set('q', query);
  return request<{ items: CustomerSummary[]; hasNext: boolean }>(
    '/customers?' + params,
  );
}

export function listCustomers(query: string) {
  const search = query ? `?${new URLSearchParams({ q: query })}` : '';
  return request<CustomerSummary[]>(`/customers${search}`);
}

export function getCustomer(id: string) {
  return request<Customer>(`/customers/${encodeURIComponent(id)}`);
}

export function getCustomerHistory(id: string) {
  return request<CustomerHistory>(
    `/customers/${encodeURIComponent(id)}/history`,
  );
}

export function archiveCustomer(id: string) {
  return request<Customer>(`/customers/${encodeURIComponent(id)}/archive`, {
    method: 'PATCH',
  });
}

export function listCustomerVehicles(id: string) {
  return request<Vehicle[]>(`/customers/${encodeURIComponent(id)}/vehicles`);
}

export function createCustomer(
  body: Partial<CustomerChanges> & { phone: string },
) {
  return request<SavedCustomer>('/customers', { method: 'POST', body });
}

export function updateCustomer(id: string, body: Partial<CustomerChanges>) {
  return request<SavedCustomer>(`/customers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteCustomer(id: string) {
  return request<void>('/customers/' + encodeURIComponent(id), {
    method: 'DELETE',
  });
}
