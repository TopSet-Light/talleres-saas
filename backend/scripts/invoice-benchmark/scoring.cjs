/** Acepta números, "1234.56" y el formato argentino "1.234,56". */
function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  let text = value.replace(/[^\d.,-]/g, '');
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if ((text.match(/\./g) ?? []).length > 1) text = text.replace(/\./g, '');
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

const key = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
const digits = (value) => String(value ?? '').replace(/\D/g, '');

function near(a, b, tolerance = 0.011) {
  const left = toNumber(a);
  const right = toNumber(b);
  return left !== null && right !== null && Math.abs(left - right) <= tolerance;
}

/** El modelo puede envolver el JSON en texto o en un bloque de código. */
function parseReading(content) {
  const text = String(content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('La respuesta no trae JSON.');
  let data;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('El JSON de la respuesta es inválido o está cortado.');
  }
  if (!Array.isArray(data.lines))
    throw new Error('La respuesta no trae la lista de renglones.');
  data.lines = data.lines.filter((item) => item && typeof item === 'object');
  return data;
}

/** Cantidad × precio − descuento = subtotal. Es el control que tendría la app sin saber la verdad. */
function lineAddsUp(item) {
  const quantity = toNumber(item.quantity);
  const unitCost = toNumber(item.unitCost);
  const discount = toNumber(item.discountPercent) ?? 0;
  if (quantity === null || unitCost === null) return false;
  return near(quantity * unitCost * (1 - discount / 100), item.subtotal, 0.02);
}

/** La suma de renglones tiene que dar el neto o, si no figura, el total. Detecta renglones corridos. */
function invoiceAddsUp(reading) {
  const target = toNumber(reading.net) ?? toNumber(reading.total);
  if (target === null) return false;
  const sum = reading.lines.reduce(
    (total, item) => total + (toNumber(item.subtotal) ?? 0),
    0,
  );
  return Math.abs(sum - target) <= 0.05;
}

function similarity(expected, actual) {
  let points = 0;
  if (key(expected.code) && key(expected.code) === key(actual.code))
    points += 4;
  if (
    key(expected.description) &&
    key(expected.description) === key(actual.description)
  )
    points += 3;
  if (near(expected.subtotal, actual.subtotal)) points += 2;
  if (near(expected.unitCost, actual.unitCost)) points += 1;
  if (near(expected.quantity, actual.quantity)) points += 0.5;
  return points;
}

/** Empareja cada renglón esperado con uno leído, del parecido más alto al más bajo. */
function matchLines(expected, actual) {
  const pairs = expected
    .flatMap((left, i) =>
      actual.map((right, j) => ({ i, j, points: similarity(left, right) })),
    )
    .filter(({ points }) => points >= 2)
    .sort(
      (a, b) =>
        b.points - a.points || Math.abs(a.i - a.j) - Math.abs(b.i - b.j),
    );
  const matches = new Map();
  const used = new Set();
  for (const { i, j } of pairs) {
    if (matches.has(i) || used.has(j)) continue;
    matches.set(i, j);
    used.add(j);
  }
  return matches;
}

function score(expected, reading) {
  const matches = matchLines(expected.lines, reading.lines);
  const result = {
    lines: expected.lines.length,
    correct: 0,
    missing: expected.lines.length - matches.size,
    invented: reading.lines.length - matches.size,
    silentErrors: 0,
    fields: { code: 0, quantity: 0, unitCost: 0, subtotal: 0 },
    header: {
      cuit: digits(expected.cuit) === digits(reading.cuit),
      number: digits(expected.number) === digits(reading.number),
      date: expected.date === reading.date,
      total: near(expected.total, reading.total),
    },
  };
  for (const [i, j] of matches) {
    const left = expected.lines[i];
    const right = reading.lines[j];
    const hits = {
      code: key(left.code) === key(right.code),
      quantity: near(left.quantity, right.quantity, 0.0005),
      unitCost: near(left.unitCost, right.unitCost),
      subtotal: near(left.subtotal, right.subtotal),
    };
    for (const field of Object.keys(hits))
      if (hits[field]) result.fields[field] += 1;
    if (Object.values(hits).every(Boolean)) result.correct += 1;
    else if (lineAddsUp(right)) result.silentErrors += 1;
  }
  return result;
}

module.exports = { invoiceAddsUp, lineAddsUp, parseReading, score, toNumber };
