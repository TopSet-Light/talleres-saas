import { request } from '../../../shared/api/http';
import type { CustomerSummary } from '../../customers/api/customers';
import type { Vehicle } from '../../vehicles/api/vehicles';
import type { WorkOrderStatus } from '../../work-orders/api/work-orders';

type Group<T> = { items: T[]; truncated: boolean };

export type SearchWorkOrder = {
  id: string;
  number: string;
  status: WorkOrderStatus;
  receivedAt: string;
  vehicle: Pick<Vehicle, 'id' | 'plate' | 'brand' | 'model'>;
  customer: { id: string; name: string | null; phone: string };
};

/** HIS-01 · `GET /api/search`: hasta 8 coincidencias por tipo dentro del taller de la sesión. */
export type SearchResults = {
  query: string;
  vehicles: Group<Vehicle>;
  customers: Group<CustomerSummary>;
  workOrders: Group<SearchWorkOrder>;
};

export const MIN_SEARCH_LENGTH = 2;

/** Igual que la API: 2 caracteres o más, o el correlativo de una OT de un dígito. */
export const isSearchable = (text: string) =>
  text.length >= MIN_SEARCH_LENGTH || /^\d$/.test(text);

export function searchWorkshop(query: string) {
  return request<SearchResults>(`/search?${new URLSearchParams({ q: query })}`);
}
