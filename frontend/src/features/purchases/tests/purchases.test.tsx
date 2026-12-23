import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Purchase, PurchaseInput, PurchaseLine } from '../api/purchases';
import { emptyDraft, newLine, packageHint, toInput } from '../lib/draft';
import {
  formatMicros,
  parseNumber,
  stockMicros,
  subtotalCents,
  unitCostCents,
} from '../lib/numbers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const session = {
  ...owner,
  permissions: [
    ...owner.permissions,
    'products.read',
    'inventory.read',
    'inventory.receive',
    'inventory.adjust',
  ],
};
const lamp = {
  id: 'lampara',
  code: 'LAM-H7',
  name: 'Lámpara H7',
  category: 'Electricidad',
  description: null,
  brand: null,
  location: null,
  supplier: null,
  minimumStock: '5',
  currentStock: '2',
};
const lampRef = { id: lamp.id, code: lamp.code, name: lamp.name };
const line: PurchaseLine = {
  id: 'renglon-1',
  code: 'LH7-10',
  description: 'LAMPARA H7 CAJA X 10',
  quantity: '1',
  unitCost: '41000',
  discountPercent: '0',
  subtotal: '41000.00',
  resolution: 'EXISTING',
  unitsPerPackage: '1',
  stockQuantity: '1',
  stockUnitCost: '41000.00',
  product: lampRef,
  newProduct: null,
  suggestion: null,
};
const draft: Purchase = {
  id: 'compra',
  status: 'DRAFT',
  version: 1,
  supplierName: 'Distribuidora Ficticia',
  supplierTaxId: null,
  documentType: 'INVOICE_B',
  documentNumber: '00003-00012345',
  issuedOn: '2026-12-18',
  net: null,
  vat: null,
  perceptions: null,
  total: '41000.00',
  updateCosts: true,
  totals: {
    linesTotal: '41000.00',
    expectedTotal: '41000.00',
    matches: true,
  },
  confirmedAt: null,
  confirmedBy: null,
  voidedAt: null,
  voidedBy: null,
  voidReason: null,
  lines: [line],
};
const confirmed: Purchase = {
  ...draft,
  status: 'CONFIRMED',
  version: 3,
  confirmedAt: '2026-12-18T20:05:00Z',
  confirmedBy: { id: 'duena', name: 'Dueña de prueba' },
  lines: [
    {
      ...line,
      unitsPerPackage: '10',
      stockQuantity: '10',
      stockUnitCost: '4100.00',
    },
  ],
};
const base = {
  'GET /api/auth/me': () => json(200, session),
  'GET /api/products': () => json(200, [lamp]),
};

function desktop() {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: true,
    media,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
}
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('números de la factura', () => {
  it('lee importes argentinos y con punto decimal', () => {
    expect(parseNumber('61.200', 2)).toBe('61200');
    expect(parseNumber('1.234.567,89', 2)).toBe('1234567.89');
    expect(parseNumber('12,5', 2)).toBe('12.5');
    expect(parseNumber('12.5', 2)).toBe('12.5');
    expect(parseNumber('0.125', 3)).toBe('0.125');
    expect(parseNumber('12,345', 2)).toBeUndefined();
    expect(parseNumber('doce', 2)).toBeUndefined();
  });

  it('calcula subtotal, unidades y costo por unidad sin decimales flotantes', () => {
    const numbers = {
      quantity: '3',
      unitCost: '1000.10',
      discountPercent: '10',
      unitsPerPackage: '4',
    };
    expect(subtotalCents(numbers)).toBe(270027n);
    expect(unitCostCents(numbers)).toBe(22502n);
    expect(formatMicros(stockMicros('2.5', '4'))).toBe('10');
  });
});

describe('borrador', () => {
  it('solo pregunta por el envase cuando la descripción lo sugiere', () => {
    const hint = (description: string) =>
      packageHint({ ...newLine(), description });
    expect(hint('LAMPARA H7 CAJA X 10')).toBe(10);
    expect(hint('ACEITE 5W30 X 4 L')).toBeUndefined();
    expect(hint('FILTRO W712')).toBeUndefined();
  });

  it('no envía renglones vacíos y señala los incompletos', () => {
    expect(toInput(emptyDraft())).toMatchObject({ input: { lines: [] } });
    const incomplete = { ...newLine(), description: 'Bujía' };
    expect(toInput({ ...emptyDraft(), lines: [incomplete] })).toEqual({
      errors: { [`${incomplete.key}.unitCost`]: 'Ingresá el costo unitario.' },
    });
  });
});

it('carga una compra a mano en el celular, la guarda y la confirma', async () => {
  const http = mockApi({
    ...base,
    'GET /api/purchases/suppliers?q=Distribuidora%20Ficticia': () =>
      json(200, []),
    'POST /api/purchases': () => json(201, draft),
    'POST /api/purchases/compra/confirm': () => json(200, confirmed),
    'GET /api/purchases/compra': () => json(200, confirmed),
  });
  const router = renderAt('/productos/facturas/nueva');
  expect(
    await screen.findByRole('button', { name: 'Completá los datos' }),
  ).toBeDisabled();
  type('Proveedor', 'Distribuidora Ficticia');
  fireEvent.change(screen.getByLabelText('Tipo'), {
    target: { value: 'INVOICE_B' },
  });
  expect(screen.queryByLabelText('IVA')).not.toBeInTheDocument();

  click('Agregar');
  expect(screen.getByText('Elegí el producto.')).toBeVisible();
  type('Buscar en tu catálogo', 'lampara');
  fireEvent.click(await screen.findByRole('radio', { name: /Lámpara H7/ }));
  type('Cantidad', '10');
  type('Costo unitario', '4.100');
  click('Agregar');
  expect(screen.getByText('Renglones · 1')).toBeVisible();
  expect(screen.getAllByText('$ 41.000,00')).toHaveLength(2);

  click('Confirmar ingreso');
  const dialog = within(
    screen.getByRole('dialog', { name: '¿Confirmar el ingreso?' }),
  );
  expect(dialog.getByText('10 unidades')).toBeVisible();
  expect(calls(http, 'POST /api/purchases')).toHaveLength(0);
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar ingreso' }));

  expect(await screen.findByText('Lo que entró')).toBeVisible();
  expect(router.state.location.pathname).toBe('/productos/facturas/compra');
  const [input] = calls(http, 'POST /api/purchases') as PurchaseInput[];
  expect(input).toMatchObject({
    supplierName: 'Distribuidora Ficticia',
    documentType: 'INVOICE_B',
    vat: null,
  });
  expect(input.lines).toEqual([
    expect.objectContaining({
      resolution: 'EXISTING',
      productId: 'lampara',
      quantity: '10',
      unitCost: '4100',
    }),
  ]);
  expect(calls(http, 'POST /api/purchases/compra/confirm')).toEqual([
    { version: 1, acceptDifference: false },
  ]);
});

it('no deja confirmar hasta responder cuántas unidades trae la caja', async () => {
  desktop();
  const http = mockApi({
    ...base,
    'GET /api/purchases/compra': () => json(200, draft),
    'PUT /api/purchases/compra': () => json(200, { ...draft, version: 2 }),
    'POST /api/purchases/compra/confirm': () => json(200, confirmed),
  });
  renderAt('/productos/facturas/compra');
  expect(
    await screen.findByRole('button', { name: 'Revisá 1 renglón' }),
  ).toBeDisabled();
  expect(screen.getByText(/¿Cada envase trae 10\?/)).toBeVisible();
  click('Sí, son 10');
  expect(screen.getByText('+10')).toBeVisible();
  click('Confirmar ingreso');
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Confirmar ingreso',
    }),
  );
  expect(await screen.findByText('Lo que entró')).toBeVisible();
  expect(calls(http, 'PUT /api/purchases/compra')[0]).toMatchObject({
    version: 1,
    lines: [{ unitsPerPackage: '10' }],
  });
  expect(calls(http, 'POST /api/purchases/compra/confirm')).toEqual([
    { version: 2, acceptDifference: false },
  ]);
});

it('usa la sugerencia y pide el precio de venta de un producto nuevo', async () => {
  desktop();
  mockApi({
    ...base,
    'GET /api/purchases/compra': () =>
      json(200, {
        ...draft,
        total: null,
        lines: [
          {
            ...line,
            description: 'LAMPARA H7',
            resolution: 'PENDING',
            product: null,
            suggestion: {
              source: 'SUPPLIER_CODE',
              unitsPerPackage: '1',
              product: lampRef,
            },
          },
          {
            ...line,
            id: 'renglon-2',
            description: 'BUJIA IRIDIO',
            resolution: 'NEW',
            product: null,
            newProduct: {
              code: 'BU-1',
              name: 'Bujía iridio',
              category: null,
              brand: null,
              salePrice: null,
              minimumStock: null,
            },
          },
        ],
      }),
  });
  renderAt('/productos/facturas/compra');
  expect(
    await screen.findByRole('button', { name: 'Revisá 2 renglones' }),
  ).toBeDisabled();
  click('Sí, es ese');
  expect(
    screen.getByRole('button', { name: 'Revisá 1 renglón' }),
  ).toBeDisabled();
  type('Precio de venta', '60.000');
  expect(
    screen.getByRole('button', { name: 'Confirmar ingreso' }),
  ).toBeEnabled();
});

it('avisa la diferencia de importes y solo la acepta si la persona lo pide', async () => {
  const http = mockApi({
    ...base,
    'GET /api/purchases/compra': () =>
      json(200, {
        ...draft,
        total: '50000.00',
        lines: [{ ...line, description: 'LAMPARA H7' }],
      }),
    'POST /api/purchases/compra/confirm': () => json(200, confirmed),
  });
  renderAt('/productos/facturas/compra');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Confirmar ingreso' }),
  );
  const dialog = within(
    screen.getByRole('dialog', { name: 'Los importes no coinciden' }),
  );
  expect(dialog.getByText('$ 9.000,00')).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Aceptar y confirmar' }));
  expect(await screen.findByText('Lo que entró')).toBeVisible();
  expect(calls(http, 'POST /api/purchases/compra/confirm')).toEqual([
    { version: 1, acceptDifference: true },
  ]);
});

it('muestra la factura ya cargada cuando está repetida', async () => {
  mockApi({
    ...base,
    'GET /api/purchases/compra': () =>
      json(200, { ...draft, lines: [{ ...line, description: 'LAMPARA H7' }] }),
    'POST /api/purchases/compra/confirm': () =>
      json(409, {
        code: 'PURCHASE_DUPLICATED',
        message: 'Esta factura ya está cargada.',
        purchaseId: 'original',
      }),
  });
  renderAt('/productos/facturas/compra');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Confirmar ingreso' }),
  );
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Confirmar ingreso',
    }),
  );
  expect(
    await screen.findByRole('link', { name: 'Ver la que está cargada' }),
  ).toHaveAttribute('href', '/productos/facturas/original');
});

it('avisa antes de salir con datos sin guardar', async () => {
  mockApi({
    ...base,
  });
  const router = renderAt('/productos/facturas/nueva');
  await screen.findByRole('button', { name: 'Completá los datos' });
  type('Proveedor', 'Distribuidora Ficticia');
  fireEvent.click(screen.getByRole('link', { name: 'Volver a facturas' }));
  expect(await screen.findByRole('dialog')).toBeVisible();
  expect(router.state.location.pathname).toBe('/productos/facturas/nueva');
});

it('anula un ingreso con motivo y no lo permite sin el permiso de ajuste', async () => {
  const http = mockApi({
    ...base,
    'GET /api/purchases/compra': () => json(200, confirmed),
    'POST /api/purchases/compra/void': () =>
      json(200, {
        ...confirmed,
        status: 'VOIDED',
        voidedAt: '2026-12-19T12:00:00Z',
        voidedBy: confirmed.confirmedBy,
        voidReason: 'La cargué por error',
      }),
  });
  renderAt('/productos/facturas/compra');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Anular ingreso' }),
  );
  const dialog = within(screen.getByRole('dialog', { name: 'Anular ingreso' }));
  fireEvent.change(dialog.getByLabelText('Motivo'), {
    target: { value: ' La cargué por error ' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Anular ingreso' }));
  expect(await screen.findByText('Anulada')).toBeVisible();
  expect(calls(http, 'POST /api/purchases/compra/void')).toEqual([
    { reason: 'La cargué por error' },
  ]);
  cleanup();

  mockApi({
    ...base,
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        permissions: session.permissions.filter(
          (permission) => permission !== 'inventory.adjust',
        ),
      }),
    'GET /api/purchases/compra': () => json(200, confirmed),
  });
  renderAt('/productos/facturas/compra');
  expect(await screen.findByText('Lo que entró')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Anular ingreso' }),
  ).not.toBeInTheDocument();
});

it('lista las facturas, filtra por estado y avisa las pendientes en Productos', async () => {
  const summary = { ...draft, createdAt: '2026-12-18T12:00:00Z', lineCount: 1 };
  const page = () => json(200, { items: [summary], nextCursor: null });
  const http = mockApi({
    ...base,
    'GET /api/purchases?status=DRAFT&limit=20': page,
    'GET /api/purchases?limit=20': page,
  });
  const router = renderAt('/productos');
  expect(
    await screen.findByText('Factura de Distribuidora Ficticia para revisar'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: 'Facturas' }));
  const table = within(
    await screen.findByRole('table', { name: 'Facturas cargadas' }),
  );
  expect(table.getByText('Factura B 00003-00012345')).toBeInTheDocument();
  click('Para revisar');
  expect(router.state.location.search).toBe('?estado=revisar');
  expect(calls(http, 'GET /api/purchases?limit=20')).not.toHaveLength(0);
});
