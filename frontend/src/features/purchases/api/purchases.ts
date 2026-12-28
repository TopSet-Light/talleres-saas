import { request } from '../../../shared/api/http';

export type PurchaseStatus = 'DRAFT' | 'CONFIRMED' | 'VOIDED';
export type DocumentType =
  | 'INVOICE_A'
  | 'INVOICE_B'
  | 'INVOICE_C'
  | 'INVOICE_M'
  | 'DELIVERY_NOTE'
  | 'OTHER';
export type Resolution = 'PENDING' | 'EXISTING' | 'NEW' | 'IGNORED';

export type ProductRef = { id: string; code: string; name: string };
type Person = { id: string; name: string };

export type NewProduct = {
  code: string | null;
  name: string | null;
  category: string | null;
  brand: string | null;
  salePrice: string | null;
  minimumStock: string | null;
};

/** Producto que propone la API por el código del renglón. */
export type Suggestion = {
  source: 'SUPPLIER_CODE' | 'PRODUCT_CODE';
  unitsPerPackage: string;
  product: ProductRef;
};

export type PurchaseLine = {
  id: string;
  code: string | null;
  description: string;
  quantity: string;
  /** `null`: no se informó y el producto conserva el último que tenía. */
  unitCost: string | null;
  discountPercent: string;
  subtotal: string;
  /** El que figura en la factura leída. */
  printedSubtotal: string | null;
  resolution: Resolution;
  unitsPerPackage: string;
  stockQuantity: string;
  stockUnitCost: string | null;
  product: ProductRef | null;
  newProduct: NewProduct | null;
  suggestion: Suggestion | null;
};

type PurchaseHeader = {
  supplierName: string | null;
  supplierTaxId: string | null;
  /** `null`: se cargó sin factura. */
  documentType: DocumentType | null;
  documentNumber: string | null;
  issuedOn: string | null;
  net: string | null;
  vat: string | null;
  perceptions: string | null;
  total: string | null;
  updateCosts: boolean;
};

export type Purchase = PurchaseHeader & {
  id: string;
  status: PurchaseStatus;
  version: number;
  totals: { linesTotal: string; expectedTotal: string; matches: boolean };
  confirmedAt: string | null;
  confirmedBy: Person | null;
  voidedAt: string | null;
  voidedBy: Person | null;
  voidReason: string | null;
  /** Se cargó con foto; `hasPhoto` es falso cuando ya se borró. */
  reading: { id: string; hasPhoto: boolean } | null;
  /** Otro ingreso ya cargado con la misma factura. */
  duplicateOf: string | null;
  lines: PurchaseLine[];
};

export type PurchaseLineInput = {
  code: string | null;
  description: string;
  quantity: string;
  unitCost: string | null;
  discountPercent: string;
  printedSubtotal: string | null;
  resolution: Resolution;
  unitsPerPackage: string;
  productId: string | null;
  newProduct: NewProduct | null;
};

export type PurchaseInput = PurchaseHeader & { lines: PurchaseLineInput[] };

export type PurchaseSummary = {
  id: string;
  status: PurchaseStatus;
  supplierName: string | null;
  documentType: DocumentType | null;
  documentNumber: string | null;
  createdAt: string;
  confirmedAt: string | null;
  productCount: number;
  /** Los primeros productos, para reconocer el ingreso en el listado. */
  productNames: string[];
  units: string;
};

export type PurchasePage = {
  total: number;
  page: number;
  items: PurchaseSummary[];
  nextCursor: string | null;
};

export type Supplier = { id: string; name: string; taxId: string | null };

const path = (id: string) => `/purchases/${encodeURIComponent(id)}`;

export const listPurchases = (query: string) =>
  request<PurchasePage>(`/purchases${query}`);

export const listSuppliers = (query: string) =>
  request<Supplier[]>(`/purchases/suppliers?q=${encodeURIComponent(query)}`);

export const getPurchase = (id: string) => request<Purchase>(path(id));

export const createPurchase = (input: PurchaseInput) =>
  request<Purchase>('/purchases', { method: 'POST', body: input });

export const updatePurchase = (
  id: string,
  version: number,
  input: PurchaseInput,
) =>
  request<Purchase>(path(id), { method: 'PUT', body: { ...input, version } });

export const deletePurchase = (id: string) =>
  request<void>(path(id), { method: 'DELETE' });

export const confirmPurchase = (
  id: string,
  version: number,
  acceptDifference: boolean,
) =>
  request<Purchase>(`${path(id)}/confirm`, {
    method: 'POST',
    body: { version, acceptDifference },
  });

export const voidPurchase = (
  id: string,
  body: { reason: string; negativeStockReason?: string },
) => request<Purchase>(`${path(id)}/void`, { method: 'POST', body });
