import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Purchase, PurchaseInput, PurchaseLine } from '../api/purchases';
import {
  emptyDocument,
  emptyDraft,
  newProductLine,
  summarize,
  toInput,
  type Draft,
} from '../lib/draft';
import {
  formatMicros,
  parseNumber,
  stockMicros,
  subtotalCents,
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
  code: null,
  description: 'Lámpara H7',
  quantity: '1',
  unitCost: '41000',
  discountPercent: '0',
  subtotal: '41000.00',
  printedSubtotal: null,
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
  reading: null,
  duplicateOf: null,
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

  it('calcula subtotal y unidades sin decimales flotantes', () => {
    const numbers = {
      quantity: '3',
      unitCost: '1000.10',
      discountPercent: '10',
    };
    expect(subtotalCents(numbers)).toBe(270027n);
    expect(formatMicros(stockMicros('2.5', '4'))).toBe('10');
  });
});

describe('carga', () => {
  const lamps = (unitCost: string) => ({
    ...newProductLine('Lámpara'),
    resolution: 'EXISTING' as const,
    product: lampRef,
    quantity: '2',
    unitCost,
  });
  const withInvoice = (total: string, unitCost = '100'): Draft => ({
    ...emptyDraft(),
    document: { ...emptyDocument(), supplierName: 'Distribuidora', total },
    lines: [lamps(unitCost)],
  });

  it('no pide factura ni costo para sumar un producto que ya existe', () => {
    expect(toInput({ ...emptyDraft(), lines: [lamps('')] })).toMatchObject({
      input: {
        supplierName: null,
        documentType: null,
        total: null,
        lines: [{ productId: 'lampara', quantity: '2', unitCost: null }],
      },
    });
  });

  it('exige costo y precio de un producto nuevo, pero admite cantidad cero', () => {
    const fresh = newProductLine('Bujía');
    const complete = {
      ...fresh,
      quantity: '0',
      unitCost: '100',
      newProduct: { ...fresh.newProduct, code: 'BU-1', salePrice: '200' },
    };
    expect(toInput({ ...emptyDraft(), lines: [complete] })).toHaveProperty(
      'input',
    );
    expect(toInput({ ...emptyDraft(), lines: [fresh] })).toEqual({
      errors: {
        [`${fresh.key}.unitCost`]: 'Ingresá el costo.',
        [`${fresh.key}.newProduct.code`]: 'Ingresá el código.',
        [`${fresh.key}.newProduct.salePrice`]: 'Ingresá el precio de venta.',
      },
    });
  });

  it('en una factura A reconoce el IVA del 21 % por el total', () => {
    expect(toInput(withInvoice('242'))).toMatchObject({
      input: { vat: '42.00', total: '242' },
    });
    expect(summarize(withInvoice('300')).difference).toBe(5800n);
    expect(toInput(withInvoice('300'))).toMatchObject({ input: { vat: null } });
    // Sin todos los costos no hay suma que comparar.
    expect(summarize(withInvoice('300', '')).difference).toBeUndefined();
  });
});

it('carga productos sin factura: busca uno, crea otro y confirma', async () => {
  const http = mockApi({
    ...base,
    'POST /api/purchases': () => json(201, draft),
    'POST /api/purchases/compra/confirm': () => json(200, confirmed),
    'GET /api/purchases/compra': () => json(200, confirmed),
  });
  const router = renderAt('/productos');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cargar productos' }),
  );
  fireEvent.click(screen.getByRole('link', { name: /A mano/ }));
  expect(router.state.location.pathname).toBe('/productos/cargar');
  expect(
    await screen.findByRole('button', { name: 'Cargar productos' }),
  ).toBeDisabled();

  type('Buscar producto', 'lampara');
  fireEvent.click(await screen.findByRole('button', { name: /LAM-H7/ }));
  expect(screen.getByLabelText('Cantidad de Lámpara H7')).toHaveFocus();
  type('Cantidad de Lámpara H7', '10');
  expect(screen.getByText('12')).toBeVisible();
  // Elegirlo de nuevo no lo repite.
  type('Buscar producto', 'LAM-H7');
  fireEvent.keyDown(screen.getByLabelText('Buscar producto'), { key: 'Enter' });
  expect(
    screen.getByRole('button', { name: 'Cargar 1 producto' }),
  ).toBeEnabled();

  type('Buscar producto', 'Bujía');
  expect(screen.getByText(/No está en tu stock/)).toBeVisible();
  click('Crear producto');
  const dialog = within(screen.getByRole('dialog', { name: 'Crear producto' }));
  expect(dialog.getByLabelText('Nombre')).toHaveValue('Bujía');
  const fill = (label: string, value: string) =>
    fireEvent.change(dialog.getByLabelText(label), { target: { value } });
  fill('Código', 'lam-h7');
  fill('Precio de venta por unidad', '19.900');
  fill('Cantidad que entra', '8');
  fill('Costo por unidad', '13.450');
  fireEvent.click(dialog.getByRole('button', { name: 'Agregar a la carga' }));
  expect(dialog.getByText('Ya hay un producto con ese código.')).toBeVisible();
  fill('Código', 'BU-IR22');
  fireEvent.click(dialog.getByRole('button', { name: 'Agregar a la carga' }));

  click('Cargar 2 productos');
  const check = within(
    screen.getByRole('dialog', { name: '¿Cargar 2 productos?' }),
  );
  expect(check.getByText('18 unidades')).toBeVisible();
  expect(calls(http, 'POST /api/purchases')).toHaveLength(0);
  fireEvent.click(check.getByRole('button', { name: 'Cargar al stock' }));

  expect(await screen.findByText('Lo que entró')).toBeVisible();
  expect(router.state.location.pathname).toBe('/productos/ingresos/compra');
  const [input] = calls(http, 'POST /api/purchases') as PurchaseInput[];
  expect(input).toMatchObject({ supplierName: null, documentType: null });
  expect(input.lines).toEqual([
    expect.objectContaining({
      resolution: 'EXISTING',
      productId: 'lampara',
      quantity: '10',
      unitCost: null,
    }),
    expect.objectContaining({
      resolution: 'NEW',
      quantity: '8',
      unitCost: '13450',
      newProduct: expect.objectContaining({
        code: 'BU-IR22',
        name: 'Bujía',
        salePrice: '19900',
      }),
    }),
  ]);
  expect(calls(http, 'POST /api/purchases/compra/confirm')).toEqual([
    { version: 1, acceptDifference: false },
  ]);
});

it('avisa que el total no coincide y solo lo acepta si la persona lo pide', async () => {
  const http = mockApi({
    ...base,
    'GET /api/purchases/compra': () =>
      json(200, { ...draft, total: '50000.00' }),
    'POST /api/purchases/compra/confirm': () => json(200, confirmed),
  });
  renderAt('/productos/ingresos/compra');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cargar 1 producto' }),
  );
  const dialog = within(
    screen.getByRole('dialog', { name: 'El total no coincide' }),
  );
  expect(dialog.getByText('$ 9.000,00')).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Aceptar y cargar' }));
  expect(await screen.findByText('Lo que entró')).toBeVisible();
  expect(calls(http, 'POST /api/purchases/compra/confirm')).toEqual([
    { version: 1, acceptDifference: true },
  ]);
});

it('muestra el ingreso anterior cuando la factura está repetida', async () => {
  mockApi({
    ...base,
    'GET /api/purchases/compra': () => json(200, draft),
    'POST /api/purchases/compra/confirm': () =>
      json(409, {
        code: 'PURCHASE_DUPLICATED',
        message: 'Ese comprobante ya se cargó para este proveedor.',
        purchaseId: 'original',
      }),
  });
  renderAt('/productos/ingresos/compra');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cargar 1 producto' }),
  );
  click('Cargar al stock');
  expect(
    await screen.findByRole('link', { name: 'Ver ese ingreso' }),
  ).toHaveAttribute('href', '/productos/ingresos/original');
});

it('abre los datos de la factura cuando la API rechaza uno', async () => {
  mockApi({
    ...base,
    'GET /api/purchases/compra': () => json(200, draft),
    'GET /api/purchases/suppliers?q=Distribuidora%20Ficticia': () =>
      json(200, []),
    'PUT /api/purchases/compra': () =>
      json(400, {
        code: 'VALIDATION_ERROR',
        message: 'Revisá los datos ingresados.',
        fields: { supplierTaxId: 'Ingresá un CUIT válido.' },
      }),
  });
  renderAt('/productos/ingresos/compra');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Editar datos de la factura' }),
  );
  type('CUIT (opcional)', '123');
  click('Guardar datos');
  click('Después');
  expect(await screen.findByText('Ingresá un CUIT válido.')).toBeVisible();
  expect(
    screen.getByRole('dialog', { name: 'Datos de la factura' }),
  ).toBeVisible();
});

it('avisa antes de salir con datos sin guardar', async () => {
  mockApi(base);
  const router = renderAt('/productos/cargar');
  await screen.findByLabelText('Buscar producto');
  type('Buscar producto', 'lampara');
  fireEvent.click(await screen.findByRole('button', { name: /LAM-H7/ }));
  fireEvent.click(screen.getByRole('link', { name: 'Volver a productos' }));
  expect(await screen.findByRole('dialog')).toBeVisible();
  expect(router.state.location.pathname).toBe('/productos/cargar');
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
  renderAt('/productos/ingresos/compra');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Anular ingreso' }),
  );
  const dialog = within(screen.getByRole('dialog', { name: 'Anular ingreso' }));
  fireEvent.change(dialog.getByLabelText('Motivo'), {
    target: { value: ' La cargué por error ' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Anular ingreso' }));
  expect(await screen.findByText('Anulado')).toBeVisible();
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
  renderAt('/productos/ingresos/compra');
  expect(await screen.findByText('Lo que entró')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Anular ingreso' }),
  ).not.toBeInTheDocument();
});

it('anula desde el listado solo lo cargado y con permiso', async () => {
  const listed = (id: string, status: string, name: string) => ({
    id,
    status,
    supplierName: 'Distribuidora Ficticia',
    documentType: null,
    documentNumber: null,
    createdAt: '2026-12-18T12:00:00Z',
    confirmedAt: status === 'DRAFT' ? null : '2026-12-18T12:00:00Z',
    productCount: 1,
    productNames: [name],
    units: '1500',
  });
  let status = 'CONFIRMED';
  const list = () =>
    json(200, {
      items: [
        listed('compra', status, 'Pastillas'),
        listed('borrador', 'DRAFT', 'Bujías'),
      ],
      page: 1,
      total: 2,
      nextCursor: null,
    });
  const http = mockApi({
    ...base,
    'GET /api/purchases?limit=10&page=1': list,
    'POST /api/purchases/compra/void': () => {
      status = 'VOIDED';
      return json(200, { ...confirmed, status });
    },
  });
  renderAt('/productos/ingresos');
  const table = within(
    await screen.findByRole('table', { name: 'Ingresos de productos' }),
  );
  expect(table.getByRole('columnheader', { name: 'Acciones' })).toBeVisible();
  expect(table.getByRole('link', { name: 'Ver Pastillas' })).toBeVisible();
  expect(table.getByRole('link', { name: 'Revisar Bujías' })).toBeVisible();
  expect(
    table.queryByRole('button', { name: 'Anular Bujías' }),
  ).not.toBeInTheDocument();
  fireEvent.click(table.getByRole('button', { name: 'Anular Pastillas' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Anular ingreso' }));
  expect(dialog.getByText(/1\.500/)).toBeVisible();
  fireEvent.change(dialog.getByLabelText('Motivo'), {
    target: { value: 'Repetida' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Anular ingreso' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Anular Pastillas' }),
    ).not.toBeInTheDocument(),
  );
  expect(calls(http, 'POST /api/purchases/compra/void')).toEqual([
    { reason: 'Repetida' },
  ]);
  cleanup();

  status = 'CONFIRMED';
  mockApi({
    ...base,
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        permissions: session.permissions.filter(
          (permission) => permission !== 'inventory.adjust',
        ),
      }),
    'GET /api/purchases?limit=10&page=1': list,
  });
  renderAt('/productos/ingresos');
  expect(
    (await screen.findAllByRole('link', { name: 'Ver Pastillas' }))[0],
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Anular Pastillas' }),
  ).not.toBeInTheDocument();
});

it('lista los ingresos, filtra por estado y avisa los pendientes en Productos', async () => {
  const summary = {
    id: 'compra',
    status: 'DRAFT',
    supplierName: null,
    documentType: null,
    documentNumber: null,
    createdAt: '2026-12-18T12:00:00Z',
    confirmedAt: null,
    productCount: 5,
    productNames: ['Pastillas de freno', 'Lámpara H7'],
    units: '34',
  };
  const page = () =>
    json(200, { items: [summary], page: 1, total: 1, nextCursor: null });
  const http = mockApi({
    ...base,
    'GET /api/purchases?status=DRAFT&limit=20': page,
    'GET /api/purchases?status=DRAFT&limit=10&page=1': page,
    'GET /api/purchases?limit=10&page=1': page,
  });
  const router = renderAt('/productos');
  expect(
    await screen.findByText('Tenés 5 productos para revisar'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: 'Ingresos' }));
  const table = within(
    await screen.findByRole('table', { name: 'Ingresos de productos' }),
  );
  expect(
    table.getByText('Pastillas de freno, Lámpara H7 y 3 más'),
  ).toBeInTheDocument();
  expect(table.getByText('Sin factura')).toBeInTheDocument();
  expect(table.getByText('34')).toBeInTheDocument();
  expect(screen.getByText('Mostrando 1–1 de 1 ingreso')).toBeVisible();
  click('Para revisar');
  expect(router.state.location.search).toBe('?estado=revisar');
  expect(calls(http, 'GET /api/purchases?limit=10&page=1')).not.toHaveLength(0);
});

it('muestra el total de ingresos y vuelve a la primera página al cambiar el tamaño', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const items = Array.from({ length: 11 }, (_, index) => ({
    id: String(index),
    status: 'DRAFT',
    supplierName: null,
    documentType: null,
    documentNumber: null,
    createdAt: '2026-12-18T12:00:00Z',
    confirmedAt: null,
    productCount: 1,
    productNames: ['Bujías'],
    units: '1',
  }));
  mockApi({
    ...base,
    'GET /api/purchases?limit=10&page=1': () =>
      json(200, { items: items.slice(0, 10), page: 1, total: 11 }),
    'GET /api/purchases?limit=10&page=2': () =>
      json(200, { items: items.slice(10), page: 2, total: 11 }),
    'GET /api/purchases?limit=25&page=1': () =>
      json(200, { items, page: 1, total: 11 }),
  });
  renderAt('/productos/ingresos');
  await screen.findByText('Mostrando 1–10 de 11 ingresos');
  click('Página siguiente');
  await screen.findByText('Mostrando 11–11 de 11 ingresos');
  fireEvent.change(screen.getByRole('combobox', { name: 'Por página' }), {
    target: { value: '25' },
  });
  await screen.findByText('Mostrando 1–11 de 11 ingresos');
});
