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

/**
 * Productos parecidos a una descripción de factura, que suele venir abreviada:
 * «PAST. FRENO DEL.» se compara por el comienzo de cada palabra.
 */
export function similarProducts(products: Product[], description: string) {
  const words = [
    ...new Set(
      normalize(description)
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 2)
        .map((word) => word.slice(0, 5)),
    ),
  ];
  return products
    .map((product) => {
      const text = ` ${normalize(`${product.code} ${product.name} ${product.brand ?? ''}`).replace(/[^a-z0-9]+/g, ' ')}`;
      return {
        product,
        score: words.filter((word) => text.includes(` ${word}`)).length,
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ product }) => product);
}
