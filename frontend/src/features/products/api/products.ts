import { request } from '../../../shared/api/http';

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
};

export type ProductInput = Omit<
  Product,
  'id' | 'currentStock' | 'cost' | 'salePrice'
> & {
  cost: string;
  salePrice: string;
};

export const getProduct = (id: string) =>
  request<Product>(`/products/${encodeURIComponent(id)}`);

export const listProducts = (path: string) => request<Product[]>(path);

export const createProduct = (input: ProductInput) =>
  request<Product>('/products', { method: 'POST', body: input });

export const updateProduct = (id: string, input: ProductInput) =>
  request<Product>(`/products/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: input,
  });

export const searchProducts = (query: string) =>
  listProducts(`/products?q=${encodeURIComponent(query)}`);
