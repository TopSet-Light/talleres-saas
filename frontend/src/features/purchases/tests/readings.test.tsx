import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import { ApiError } from '../../../shared/api/http';
import { similarProducts } from '../../products/lib/search';
import type { Purchase, PurchaseInput, PurchaseLine } from '../api/purchases';
import type { Reading } from '../api/readings';
import {
  packageHint,
  priceWithMarkup,
  proposal,
  reviewOf,
  toDraft,
} from '../lib/draft';
import { preparePhoto } from '../lib/photo';

// jsdom no dibuja imágenes: la preparación de la foto se prueba en el navegador.
vi.mock('../lib/photo', () => ({
  acceptedFiles: 'image/jpeg',
  preparePhoto: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(preparePhoto).mockResolvedValue({
    photo: new Blob(['foto']),
    pages: 1,
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const session = {
  ...owner,
  permissions: [
    ...owner.permissions,
    'products.read',
    'inventory.read',
    'inventory.receive',
  ],
};
const product = (id: string, code: string, name: string) => ({
  id,
  code,
  name,
  category: null,
  description: null,
  brand: null,
  location: null,
  supplier: null,
  minimumStock: '0',
  currentStock: '2',
});
const lamp = product('lampara', 'LAM-H7', 'Lámpara H7 55 W');
const filter = product('filtro', 'FIL-0021', 'Filtro de aceite');
const line = (id: string, more: Partial<PurchaseLine> = {}): PurchaseLine => ({
  id,
  code: null,
  description: id,
  quantity: '1',
  unitCost: '1000',
  discountPercent: '0',
  subtotal: '1000.00',
  printedSubtotal: null,
  resolution: 'PENDING',
  unitsPerPackage: '1',
  stockQuantity: '1',
  stockUnitCost: '1000.00',
  product: null,
  newProduct: null,
  suggestion: null,
  ...more,
});
const purchase = (
  lines: PurchaseLine[],
  more: Partial<Purchase> = {},
): Purchase => ({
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
  total: null,
  updateCosts: true,
  totals: { linesTotal: '0', expectedTotal: '0', matches: true },
  confirmedAt: null,
  confirmedBy: null,
  voidedAt: null,
  voidedBy: null,
  voidReason: null,
  reading: { id: 'foto', hasPhoto: true },
  duplicateOf: null,
  lines,
  ...more,
});
const reading = (more: Partial<Reading> = {}): Reading => ({
  id: 'foto',
  status: 'PROCESSING',
  failure: null,
  purchaseId: null,
  createdAt: '2026-12-23T12:00:00Z',
  ...more,
});
const base = {
  'GET /api/auth/me': () => json(200, session),
  'GET /api/products': () => json(200, [lamp, filter]),
  'GET /api/purchases/readings': () => json(200, []),
  'GET /api/purchases?status=DRAFT&limit=20': () =>
    json(200, { items: [], nextCursor: null }),
};
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const pick = (label: string) =>
  fireEvent.change(screen.getByLabelText(label), {
    target: { files: [new File(['x'], 'factura.jpg')] },
  });
function type(label: string | RegExp, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe('elegir y subir la foto', () => {
  it('pregunta cómo cargar, sube la foto y abre lo que leyó', async () => {
    let status: Partial<Reading> = {};
    mockApi({
      ...base,
      'POST /api/purchases/readings': (body) => {
        expect(body).toBeInstanceOf(FormData);
        return json(202, reading());
      },
      'GET /api/purchases/readings/foto': () => json(200, reading(status)),
      'GET /api/purchases/compra': () => json(200, purchase([line('BUJIA')])),
    });
    renderAt('/productos');
    fireEvent.click(
      await screen.findByRole('button', { name: /Cargar productos/ }),
    );
    expect(screen.getByRole('link', { name: /A mano/ })).toHaveAttribute(
      'href',
      '/productos/cargar',
    );
    pick('Con foto de la factura');
    expect(
      await screen.findByText('Estamos leyendo los productos'),
    ).toBeVisible();
    status = { status: 'READY', purchaseId: 'compra' };
    expect(
      await screen.findByRole(
        'heading',
        { name: /Revisar productos/ },
        { timeout: 5_000 },
      ),
    ).toBeVisible();
  });

  it('si la foto ya se había leído, lleva a su carga', async () => {
    mockApi({
      ...base,
      'POST /api/purchases/readings': () =>
        json(409, {
          code: 'PHOTO_REPEATED',
          message: 'Esta foto ya se leyó. Su carga está para revisar.',
          purchaseId: 'anterior',
          readingId: 'foto',
        }),
    });
    renderAt('/productos');
    fireEvent.click(
      await screen.findByRole('button', { name: /Cargar productos/ }),
    );
    pick('Con foto de la factura');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta foto ya se leyó.',
    );
    expect(screen.getByRole('link', { name: 'Ver esa carga' })).toHaveAttribute(
      'href',
      '/productos/ingresos/anterior',
    );
  });

  it('explica el límite del día sin cerrar la opción de cargar a mano', async () => {
    mockApi({
      ...base,
      'POST /api/purchases/readings': () =>
        json(429, {
          code: 'READING_LIMIT',
          message:
            'Tu taller ya usó las 10 lecturas del día. El cupo se renueva todos los días a las 21:00.',
        }),
    });
    renderAt('/productos');
    fireEvent.click(
      await screen.findByRole('button', { name: /Cargar productos/ }),
    );
    pick('Con foto de la factura');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tu taller ya usó las 10 lecturas del día. El cupo se renueva todos los días a las 21:00. La carga a mano funciona igual.',
    );
    expect(screen.getByRole('link', { name: /A mano/ })).toBeVisible();
  });

  it('avisa si el archivo no se puede abrir, sin llamar a la API', async () => {
    vi.mocked(preparePhoto).mockRejectedValue(
      new ApiError(0, 'No pudimos abrir ese archivo.'),
    );
    const api = mockApi(base);
    renderAt('/productos');
    fireEvent.click(
      await screen.findByRole('button', { name: /Cargar productos/ }),
    );
    pick('Con foto de la factura');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos abrir ese archivo.',
    );
    expect(api.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(
      false,
    );
  });
});

describe('esperar la lectura', () => {
  it('reintenta con la misma foto si el servicio no respondió', async () => {
    let current = reading({ status: 'FAILED', failure: 'UNAVAILABLE' });
    const api = mockApi({
      ...base,
      'GET /api/purchases/readings/foto': () => json(200, current),
      'POST /api/purchases/readings/foto/retry': () => {
        current = reading();
        return json(202, current);
      },
    });
    renderAt('/productos/cargar/foto/foto');
    expect(
      await screen.findByText('La lectura no está disponible'),
    ).toBeVisible();
    click('Reintentar');
    expect(
      await screen.findByText('Estamos leyendo los productos'),
    ).toBeVisible();
    expect(calls(api, 'POST /api/purchases/readings/foto/retry')).toHaveLength(
      1,
    );
  });

  it('si no se entiende la foto, descarta la lectura y sigue a mano', async () => {
    // En Chrome reciente devuelve una promesa, que no sirve como limpieza de un efecto.
    vi.stubGlobal('scrollTo', () => Promise.resolve());
    const api = mockApi({
      ...base,
      'GET /api/purchases/readings/foto': () =>
        json(200, reading({ status: 'FAILED', failure: 'UNREADABLE' })),
      'DELETE /api/purchases/readings/foto': () => json(204, undefined),
    });
    renderAt('/productos/cargar/foto/foto');
    expect(await screen.findByText('No pudimos leer la foto')).toBeVisible();
    expect(screen.getByLabelText('Sacar otra')).toBeInTheDocument();
    click('Cargar a mano');
    expect(await screen.findByText('¿Qué producto entró?')).toBeVisible();
    expect(calls(api, 'DELETE /api/purchases/readings/foto')).toHaveLength(1);
  });

  it('en Productos avisa que hay una foto leyéndose', async () => {
    mockApi({
      ...base,
      'GET /api/purchases/readings': () => json(200, [reading()]),
    });
    renderAt('/productos');
    expect(
      await screen.findByText('Estamos leyendo una factura'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ver la foto' })).toHaveAttribute(
      'href',
      '/productos/cargar/foto/foto',
    );
  });
});

describe('revisar lo leído', () => {
  const review = async (current: Purchase, more = {}) => {
    const api = mockApi({
      ...base,
      'GET /api/purchases/compra': () => json(200, current),
      'PUT /api/purchases/compra': (body) =>
        json(200, { ...current, ...(body as object), version: 2, lines: [] }),
      'POST /api/purchases/compra/confirm': () =>
        json(200, { ...current, status: 'CONFIRMED', version: 2 }),
      ...more,
    });
    renderAt('/productos/ingresos/compra');
    await screen.findByRole('heading', { name: /Revisar productos/ });
    await screen.findAllByRole('listitem');
    return api;
  };
  const sent = (api: ReturnType<typeof mockApi>) =>
    (calls(api, 'PUT /api/purchases/compra') as PurchaseInput[])[0].lines;

  it('hasta el último renglón revisado no deja cargar', async () => {
    const api = await review(
      purchase([
        line('LAMPARA H7 55W CAJA X 10', { code: 'LH7-10' }),
        line('BUJIA IRIDIO IKH20', { code: 'BU-IR22', quantity: '8' }),
        line('FLETE', { resolution: 'IGNORED' }),
      ]),
    );
    expect(
      screen.getByRole('button', { name: 'Revisá 2 productos' }),
    ).toBeDisabled();
    click(/^Sí, es ese: LAMPARA/);
    expect(screen.getByText(/¿Cada caja trae 10\?/)).toHaveTextContent(
      'Entrarían 10 a $ 100,00 cada una.',
    );
    click(/^Sí, son 10/);
    type(/^Precio de venta/, '25000');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Cargar 2 productos' }),
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('+10')).toBeVisible();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Cargar al stock' }),
    );
    await waitFor(() =>
      expect(calls(api, 'POST /api/purchases/compra/confirm')).toHaveLength(1),
    );
    const [known, fresh, freight] = sent(api);
    expect(known).toMatchObject({
      resolution: 'EXISTING',
      productId: 'lampara',
      unitsPerPackage: '10',
      code: 'LH7-10',
    });
    expect(fresh).toMatchObject({
      resolution: 'NEW',
      newProduct: {
        code: 'BU-IR22',
        name: 'Bujia iridio IKH20',
        salePrice: '25000',
      },
    });
    expect(freight.resolution).toBe('IGNORED');
  });

  it('marca los importes que no cierran hasta corregirlos', async () => {
    await review(
      purchase([
        line('FILTRO', {
          resolution: 'EXISTING',
          product: filter,
          quantity: '9',
          unitCost: '9800',
          printedSubtotal: '58800.00',
        }),
      ]),
    );
    expect(screen.getByText(/no coincide/)).toHaveTextContent('$ 58.800,00');
    expect(screen.getByText('Filtro de aceite')).toBeVisible();
    type(/^Costo unitario/, '6000');
    expect(screen.getByLabelText(/^Costo unitario/)).toHaveValue('6.000,00');
    type(/^Costo unitario/, '9800');
    type(/^Cantidad de/, '6');
    expect(
      await screen.findByRole('button', { name: 'Cargar 1 producto' }),
    ).toBeEnabled();
  });

  it('permite seguir después con renglones sin resolver', async () => {
    const api = await review(
      purchase([line('BUJIA IRIDIO', { quantity: '0', unitCost: null })]),
    );
    expect(screen.getByText(/No se lee la cantidad/)).toBeVisible();
    type(/^Costo unitario/, '500');
    click('Después');
    await waitFor(() => expect(sent(api)).toHaveLength(1));
    expect(sent(api)[0]).toMatchObject({
      resolution: 'PENDING',
      quantity: '0',
      unitCost: '500',
    });
  });

  it('deja elegir otro producto o marcar que no suma stock', async () => {
    await review(
      purchase([
        line('FILTRO W712', { resolution: 'EXISTING', product: lamp }),
      ]),
    );
    click(/^Cambiar/);
    let dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('radio', { name: /Filtro de aceite/ }));
    fireEvent.click(dialog.getByRole('button', { name: 'Usar este' }));
    expect(screen.getByText('Filtro de aceite')).toBeVisible();
    click(/^Cambiar/);
    dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'No suma stock' }));
    expect(screen.getByText('Ignorado')).toBeVisible();
  });

  it('avisa apenas se abre si la factura ya estaba cargada', async () => {
    await review(purchase([line('BUJIA')], { duplicateOf: 'anterior' }));
    expect(
      screen.getByRole('link', { name: 'Ver ese ingreso' }),
    ).toHaveAttribute('href', '/productos/ingresos/anterior');
  });
});

describe('resolver varios a la vez', () => {
  const open = async (lines: PurchaseLine[], products: object[]) => {
    mockApi({
      ...base,
      'GET /api/products': () => json(200, products),
      'GET /api/purchases/compra': () => json(200, purchase(lines)),
    });
    renderAt('/productos/ingresos/compra');
    await screen.findAllByRole('listitem');
  };

  it('confirma juntos los seguros y deja los dudosos', async () => {
    await open(
      [
        line('FILTRO DE ACEITE'),
        line('LAMPARA H7 55W'),
        line('FILTRO ACEITE W712'),
        line('LAMPARA H4 60/55W'),
      ],
      [lamp, filter],
    );
    click('Confirmar los 2 que coinciden');
    expect(
      screen.getByRole('button', { name: 'Revisá 2 productos' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /^Sí, es ese: FILTRO ACEITE W712/ }),
    ).toBeVisible();
    // La H4 no se propone como H7: es un producto nuevo.
    expect(
      screen.queryByRole('button', { name: /^Sí, es ese: LAMPARA H4/ }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /^Confirmar los/ })).toBeNull();
  });

  it('pone precio a todos los nuevos sin pisar los escritos a mano', async () => {
    await open(
      [
        line('BUJIA IRIDIO', { unitCost: '1000' }),
        line('CORREA POLY', { unitCost: '333.33', quantity: '2' }),
        line('RETEN CIGUEÑAL', { unitCost: '500' }),
      ],
      [],
    );
    type(/^Precio de venta por unidad de RETEN/, '900');
    const percent = screen.getByLabelText('Recargo sobre el costo');
    fireEvent.change(percent, { target: { value: '0' } });
    click('Poner precio a 2 nuevos');
    expect(screen.getByText(/Ingresá un porcentaje/)).toBeVisible();
    fireEvent.change(percent, { target: { value: '40' } });
    click('Poner precio a 2 nuevos');
    expect(screen.getByText(/BUJ-IRI · Venta \$ 1\.400,00/)).toBeVisible();
    // Los precios van en pesos enteros: 466,66 pasa a 467.
    expect(screen.getByText(/COR-POL · Venta \$ 467,00/)).toBeVisible();
    expect(screen.getByText(/RET-CIG · Venta \$ 900,00/)).toBeVisible();
    // Se puede cambiar de idea con otro porcentaje.
    fireEvent.change(percent, { target: { value: '50' } });
    click('Poner precio a 2 nuevos');
    expect(screen.getByText(/Venta \$ 1\.500,00/)).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Cargar 3 productos' }),
    ).toBeEnabled();
  });
});

describe('avisos de precios y repetidos', () => {
  const open = async (lines: PurchaseLine[], products: object[] = []) => {
    mockApi({
      ...base,
      'GET /api/products': () => json(200, products),
      'GET /api/purchases/compra': () => json(200, purchase(lines)),
    });
    renderAt('/productos/ingresos/compra');
    await screen.findAllByRole('listitem');
  };

  it('no deja pasar el subtotal como precio de venta', async () => {
    await open([
      line('FILTRO CABINA', { quantity: '3', unitCost: '44291.45' }),
    ]);
    expect(screen.getByText('Cuesta $ 44.291,45')).toBeVisible();
    type(/^Precio de venta por unidad/, '132.874,35');
    expect(screen.getByText(/es el subtotal de todo el renglón/)).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Revisá 1 producto' }),
    ).toBeDisabled();
    type(/^Precio de venta por unidad/, '40000');
    expect(screen.getByText('Con ese precio no queda ganancia.')).toBeVisible();
    click(/^Está bien así/);
    expect(
      screen.getByRole('button', { name: 'Cargar 1 producto' }),
    ).toBeEnabled();
  });

  it('avisa si un producto del stock se vende a menos de lo que costó', async () => {
    const existing = { resolution: 'EXISTING' as const, product: lamp };
    await open(
      [line('LAMPARA H7', { ...existing, unitCost: '9000' })],
      [{ ...lamp, cost: '3900', salePrice: '7500' }],
    );
    expect(
      screen.getByText(/Lo vendés a \$ 7\.500,00 y ahora cuesta \$ 9\.000,00/),
    ).toBeVisible();
    click('Cargar 1 producto');
    expect(screen.getByRole('dialog')).toHaveTextContent(
      /Sin ganancia.*Lámpara H7 55 W/,
    );
  });

  it('no compara precios hasta saber cuánto trae la caja', async () => {
    await open(
      [line('LAMPARA H7 55W CAJA X 10', { unitCost: '41000' })],
      [{ ...lamp, cost: '3900', salePrice: '9000' }],
    );
    click(/^Sí, es ese/);
    expect(screen.getByText(/¿Cada caja trae 10\?/)).toBeVisible();
    expect(screen.queryByText(/Lo vendés a/)).not.toBeInTheDocument();
    click(/^Otra cantidad/);
    type('¿Cuántas unidades trae cada una?', '2');
    expect(screen.getByText(/ahora cuesta \$ 20\.500,00/)).toBeVisible();
  });

  it('avisa si varios renglones van al mismo producto', async () => {
    const existing = { resolution: 'EXISTING' as const, product: lamp };
    await open(
      [line('LAMPARA A', existing), line('LAMPARA B', existing)],
      [lamp],
    );
    expect(screen.getAllByText(/2 renglones van a este producto/)).toHaveLength(
      2,
    );
  });

  it('de una caja nueva pregunta las unidades antes que el precio', async () => {
    await open([line('FUSIBLE CAJA X 10', { unitCost: '1000' })]);
    expect(screen.queryByLabelText(/^Precio de venta/)).toBeNull();
    click(/^Sí, son 10/);
    expect(screen.getByText('Cuesta $ 100,00')).toBeVisible();
  });
});

describe('reglas de la revisión', () => {
  it('no sugiere otra medida, otro lado ni otro vehículo', () => {
    const catalog = [
      product('h7', 'LAM-H7', 'Lámpara H7 12V 55W'),
      product('ranger', 'PAS-RAN', 'Pastillas de freno delanteras Ranger'),
      product('diesel', 'FIL-16', 'Filtro combustible diesel mod 16'),
      product('gol', 'FIL-ACE', 'Filtro de aceite Gol 1.6'),
      product('aceite', 'ACE-540', 'Aceite sintético 5W40 x litro'),
    ];
    const found = (description: string) => {
      const [item] = toDraft(purchase([line(description)])).lines;
      const match = proposal(item, catalog);
      return match && [match.product.id, match.isSure];
    };
    for (const other of [
      'LAMPARA H4 60/55W',
      'PASTILLAS TRASERAS FOCUS',
      'PASTILLAS DE FRENO TRASERAS RANGER',
      'PASTILLAS DELANTERAS CORSA',
      'FILTRO DE COMBUSTIBLE FIAT PALIO',
      'FILTRO DE AIRE GOL 1.6',
      'FILTRO DE ACEITE GOL 1.4',
      'ACEITE 15W-40 X LITRO',
    ])
      expect([other, found(other)]).toEqual([other, undefined]);
    expect(found('FILTRO DE ACEITE GOL 1.6')).toEqual(['gol', true]);
    expect(found('LAMPARA H7 55W')).toEqual(['h7', true]);
    expect(found('ACEITE SINTETICO 5W-40 X LITRO')).toEqual(['aceite', true]);
    expect(found('PAST. FRENO DEL. RANGER')).toEqual(['ranger', true]);
    expect(found('FILTRO ACEITE W712')).toEqual(['gol', false]);
  });

  it('un código que apunta a otra cosa no se confirma solo', () => {
    const [item] = toDraft(
      purchase([
        line('LAMPARA H4', {
          suggestion: {
            source: 'SUPPLIER_CODE',
            unitsPerPackage: '1',
            product: lamp,
          },
        }),
      ]),
    ).lines;
    expect(proposal(item, [lamp])?.isSure).toBe(false);
  });

  it('calcula el precio con el recargo', () => {
    expect(priceWithMarkup(4_429_145n, '40')).toBe('62.009,00');
    expect(priceWithMarkup(10_000n, '35.5')).toBe('136,00');
  });

  it('reconoce cajas sin confundir medidas', () => {
    expect(packageHint('LAMPARA H7 55W CAJA X 10')).toBe(10);
    expect(packageHint('FUSIBLE PACK 25')).toBe(25);
    expect(packageHint('TUERCA X 50 UN')).toBe(50);
    expect(packageHint('TORNILLO M8 X 20')).toBeUndefined();
    expect(packageHint('ACEITE 5W30 X 4 L')).toBeUndefined();
  });

  it('sugiere por el comienzo de las palabras, no por una sola', () => {
    const likely = (text: string) =>
      similarProducts([lamp, filter], text).find((item) => item.likely)?.product
        .id;
    expect(likely('FILT. ACEITE W712')).toBe('filtro');
    expect(likely('LAMPARA H7 55W CAJA X 10')).toBe('lampara');
    expect(likely('FILTRO ACEITE W712')).toBe('filtro');
    expect(likely('FILTRO DE AIRE')).toBeUndefined();
    const oil = product('aceite', 'ACE-540', 'Aceite sintético 5W40 x litro');
    const [other] = similarProducts([oil], 'ACEITE 15W40 X LITRO');
    expect(other.likely).toBe(false);
    expect(similarProducts([oil], 'ACEITE 5W40 LITRO')[0].likely).toBe(true);
  });

  it('un código ya vinculado no se vuelve a preguntar', () => {
    const [known] = toDraft(
      purchase([
        line('LAMPARA CAJA X 10', {
          resolution: 'EXISTING',
          product: lamp,
        }),
      ]),
    ).lines;
    expect(reviewOf(known)).toBeUndefined();
  });
});
