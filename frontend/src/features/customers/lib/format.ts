import type { CustomerSummary, CustomerType } from '../api/customers';

export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = {
  INDIVIDUAL: 'Particular',
  COMPANY: 'Empresa',
};

export function customerName(customer: Pick<CustomerSummary, 'name'>) {
  return customer.name ?? 'Contacto sin nombre';
}

/** Solo los dígitos de un DNI o CUIT; vacío si tiene otros caracteres. */
function taxIdDigits(taxId: string) {
  const digits = taxId.replace(/[.\s-]/g, '');
  return /^\d+$/.test(digits) ? digits : '';
}

/** DNI con puntos y CUIT con guiones; cualquier otro dato queda como se cargó. */
export function customerTaxId(taxId: string) {
  const digits = taxIdDigits(taxId);
  if (digits.length === 11)
    return digits.replace(/^(\d{2})(\d{8})(\d)$/, '$1-$2-$3');
  if (digits.length === 7 || digits.length === 8)
    return digits.replace(/\B(?=(\d{3})+$)/g, '.');
  return taxId;
}

/** Documento con su nombre, para el listado: «CUIT 30-71458963-2». */
export function customerTaxLabel(taxId: string | null) {
  if (!taxId) return 'Sin DNI/CUIT';
  const { length } = taxIdDigits(taxId);
  const kind =
    length === 11 ? 'CUIT' : length === 7 || length === 8 ? 'DNI' : 'DNI/CUIT';
  return `${kind} ${customerTaxId(taxId)}`;
}
