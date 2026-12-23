import { request } from '../../../shared/api/http';
import type { WorkOrderStatus } from '../../work-orders/api/work-orders';

export type Product = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: string | null;
  brand: string | null;
  location: string | null;
  supplier: string | null;
  cost?: string;
  salePrice?: string;
  currentStock: string;
  minimumStock: string;
  /** TS-76 · Solo con `inventory.read` y en el listado: consumo neto de 30 días. */
  usage30Days?: { quantity: string; workOrders: number };
};

export type ProductInput = Omit<
  Product,
  'id' | 'currentStock' | 'cost' | 'salePrice' | 'usage30Days'
> & {
  cost: string;
  salePrice: string;
};

/** TS-76 · Orden donde se consumió el producto, con el neto de devoluciones. */
export type ProductWorkOrder = {
  id: string;
  number: string;
  status: WorkOrderStatus;
  vehicle: {
    plate: string | null;
    brand: string | null;
    model: string | null;
    year: number | null;
  };
  quantity: string;
  lastUsedAt: string;
};

export const getProduct = (id: string) =>
  request<Product>(`/products/${encodeURIComponent(id)}`);

export const listProducts = (path: string) => request<Product[]>(path);

export const listProductWorkOrders = (id: string) =>
  request<{ items: ProductWorkOrder[]; truncated: boolean }>(
    `/products/${encodeURIComponent(id)}/work-orders`,
  );

export const createProduct = (input: ProductInput) =>
  request<Product>('/products', { method: 'POST', body: input });

export const updateProduct = (id: string, input: ProductInput) =>
  request<Product>(`/products/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: input,
  });

export const searchProducts = (query: string) =>
  listProducts(`/products?q=${encodeURIComponent(query)}`);
