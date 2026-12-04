import type { CustomerSummary, CustomerType } from '../api/customers';

export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = {
  INDIVIDUAL: 'Particular',
  COMPANY: 'Empresa',
};

export function customerName(customer: Pick<CustomerSummary, 'name'>) {
  return customer.name ?? 'Contacto sin nombre';
}
