import type { Product } from '../api/products';

// Búsqueda sin distinguir mayúsculas ni tildes, sobre el catálogo ya cargado.
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const searchable = (product: Product) =>
  [
    product.code,
    product.name,
    product.category,
    product.brand,
    product.supplier,
    product.description,
  ].map((value) => normalize(value ?? ''));

export function matchesProduct(product: Product, query: string) {
  const text = normalize(query.trim());
  return !text || searchable(product).some((value) => value.includes(text));
}
