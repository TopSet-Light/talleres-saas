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

/** Texto para comparar: «55 W» y «55W» son lo mismo, y «1.6» es una sola medida. */
const comparable = (text: string) =>
  normalize(text)
    .replace(/(\d)[.,](?=\d)/g, '$1d')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(0|5|10|15|20|25)w (?=\d0\b)/g, '$1w')
    .replace(/(\d) (?=(?:w|v|a|l|ml|mm|cm|kg)\b)/g, '$1')
    // El envase no dice qué producto es.
    .replace(/\b(?:caja|cja|pack|blister|bolsa)( x)?( \d+)?\b/g, ' ');

const wordsOf = (text: string) => comparable(text).split(' ').filter(Boolean);
const isSpec = (word: string) => /[a-z]\d|\d[a-z]/.test(word);

/** Palabras que sirven para comparar, por su comienzo: las facturas abrevian. */
const keywords = (text: string) => [
  ...new Set(
    wordsOf(text)
      .filter((word) => word.length > 2 || isSpec(word))
      .map((word) => (isSpec(word) ? word : word.slice(0, 5))),
  ),
];
const isSameWord = (a: string, b: string) =>
  a === b || (!isSpec(a) && !isSpec(b) && (a.startsWith(b) || b.startsWith(a)));

/** Características que se excluyen: una pastilla trasera nunca es la delantera. */
const OPPOSITES = [
  [/^del(?:an.*)?$/, /^(?:tras|post).*/],
  [/^izq.*/, /^der(?:e.*)?$/],
  [/^sup(?:e.*)?$/, /^inf(?:e.*)?$/],
  [/^aceit.*/, /^aire$/, /^(?:comb.*|nafta|gasoil)$/, /^(?:habit.*|polen)$/],
];

const VEHICLES = new Set(
  (
    'agile amarok argo astra berlingo bora captur celta clio cobalt corolla corsa cronos cruze ' +
    'doblo duster duna ecosport escort etios fiesta fiorino focus fox frontier fun gol golf ' +
    'hilux idea kangoo ka kicks kwid logan march megane meriva mobi mondeo montana nivus onix ' +
    'palio partner polo prisma punto ranger renegade s10 sandero saveiro scenic siena spin ' +
    'strada suran surf symbol tcross toro tracker trafic trend uno up vento versa virtus voyage ' +
    'yaris zafira'
  ).split(' '),
);

const vehicleStarts = [...VEHICLES].map((name) => name.slice(0, 5));
const isVehicle = (word: string) => vehicleStarts.includes(word);

/** «h4» y «h7» tienen la misma forma y distinto valor; «h7» y «55w» no se comparan. */
const shapeOf = (word: string) => word.replace(/\d+/g, '#');

/** Diferencias que indican otro producto: medida, modelo, lado o vehículo. */
function differs(wanted: string[], own: string[]) {
  const specs = wanted.filter(isSpec);
  const ownSpecs = own.filter(isSpec);
  for (const word of specs) {
    const sameShape = (item: string) => shapeOf(item) === shapeOf(word);
    const others = ownSpecs.filter(sameShape);
    if (
      others.length &&
      !specs.filter(sameShape).some((item) => others.includes(item))
    )
      return true;
  }
  if (
    OPPOSITES.some((group) => {
      const sides = (words: string[]) =>
        group.filter((side) => words.some((word) => side.test(word)));
      const [a, b] = [sides(wanted), sides(own)];
      return a.length && b.length && !a.some((side) => b.includes(side));
    })
  )
    return true;
  const vehicles = wanted.filter((word) => VEHICLES.has(word));
  const ownVehicles = own.filter((word) => VEHICLES.has(word));
  return (
    vehicles.length > 0 &&
    ownVehicles.length > 0 &&
    !vehicles.some((word) => ownVehicles.includes(word))
  );
}

/** El producto puede ser el de la descripción: nada de lo que dicen se contradice. */
export const canBe = (product: { name: string }, description: string) =>
  !differs(wordsOf(description), wordsOf(product.name));

/**
 * Productos parecidos a una descripción de factura, que suele venir abreviada: «PAST. FRENO
 * DEL.» se compara por el comienzo de cada palabra. `likely` indica que puede ser el mismo;
 * `exact`, que las dos descripciones dicen lo mismo.
 */
export function similarProducts(products: Product[], description: string) {
  const all = wordsOf(description);
  const words = keywords(description);
  const numbers = (list: string[]) =>
    list
      .filter((word) => /^\d+$/.test(word))
      .sort()
      .join(' ');
  return products
    .map((product) => {
      const own = wordsOf(product.name);
      const name = keywords(product.name);
      const extra = keywords(`${product.code} ${product.brand ?? ''}`);
      const missing = words.filter(
        (word) => ![...name, ...extra].some((item) => isSameWord(item, word)),
      );
      const unnamed = name.filter(
        (word) => !words.some((item) => isSameWord(item, word)),
      );
      const score = words.length - missing.length;
      // «Combustible Palio» no es «combustible diésel mod. 16»: cada uno nombra otra cosa.
      const isForAnother =
        unnamed.length > 0 && missing.some((word) => isVehicle(word));
      const likely =
        score > 1 &&
        score * 2 >= words.length &&
        !isForAnother &&
        !differs(all, own);
      return {
        product,
        score,
        likely,
        exact:
          likely &&
          !missing.length &&
          // El voltaje o la potencia de más no cambian de qué producto se habla.
          unnamed.every((word) => /^\d+[vw]$/.test(word)) &&
          numbers(all) === numbers(own),
      };
    })
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        Number(b.likely) - Number(a.likely) ||
        b.score - a.score,
    )
    .slice(0, 5);
}

export function matchesProduct(product: Product, query: string) {
  const text = normalize(query.trim());
  return !text || searchable(product).some((value) => value.includes(text));
}
