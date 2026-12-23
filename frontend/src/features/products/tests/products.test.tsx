import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Product, ProductWorkOrder } from '../api/products';
import type { StockMovement } from '../api/movements';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const session = {
  ...owner,
  permissions: [...owner.permissions, 'products.read', 'pricing.manage'],
};
const product: Product = {
  id: 'pastillas',
  code: 'FR-021',
  name: 'Pastillas delanteras',
  category: 'Frenos',
  description: null,
  brand: 'Ferodo',
  location: null,
  supplier: 'Distribuidora Ficticia',
  cost: '86000.00',
  salePrice: '140000.00',
  minimumStock: '2',
  currentStock: '1',
  usage30Days: { quantity: '3', workOrders: 2 },
};
const filter: Product = {
  ...product,
  id: 'filtro',
  code: 'AC-5W30',
  name: 'Filtro de aceite',
  category: 'Filtros',
  brand: 'Mann',
  supplier: 'Lubricentro de prueba',
  cost: '9800.00',
  minimumStock: '1',
  currentStock: '6',
  usage30Days: { quantity: '0', workOrders: 0 },
};
const spark: Product = {
  ...product,
  id: 'bujia',
  code: 'BJ-IR22',
  name: 'Bujía de iridio',
  category: 'Encendido',
  brand: 'NGK',
  supplier: null,
  cost: '13450.00',
  minimumStock: '8',
  currentStock: '0',
  usage30Days: { quantity: '8', workOrders: 2 },
};
const catalog = [spark, filter, product];

it('resume el catálogo, busca sin tildes por marca o proveedor y filtra por estado y categoría', async () => {
  const http = mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        permissions: [...session.permissions, 'inventory.read'],
      }),
    'GET /api/products': () => json(200, catalog),
  });
  const router = renderAt('/productos');
  await screen.findByRole('link', { name: 'Ver Bujía de iridio, BJ-IR22' });
  const summary = within(
    screen.getByRole('region', { name: 'Resumen del stock' }),
  );
  expect(summary.getByText('Bajo mínimo').parentElement).toHaveTextContent(
    'Bajo mínimo1Pastillas delanteras',
  );
  expect(summary.getByText('Sin stock').parentElement).toHaveTextContent(
    'Consumir requiere autorización',
  );
  // 1 × 86.000 + 6 × 9.800; la bujía sin existencia no suma.
  expect(summary.getByText('$ 144.800')).toBeVisible();

  const table = within(
    screen.getByRole('table', { name: 'Catálogo de productos' }),
  );
  expect(table.getByText('$ 9.800')).toBeVisible();
  expect(table.getAllByText('$ 140.000')).toHaveLength(3);

  const search = screen.getByRole('searchbox', {
    name: 'Buscar por código, nombre, marca o proveedor',
  });
  fireEvent.change(search, { target: { value: 'bujia' } });
  expect(
    await screen.findByRole('link', { name: 'Ver Bujía de iridio, BJ-IR22' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Ver Filtro de aceite, AC-5W30' }),
  ).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'lubricentro' } });
  expect(
    await screen.findByRole('link', { name: 'Ver Filtro de aceite, AC-5W30' }),
  ).toBeVisible();
  fireEvent.change(search, { target: { value: 'ausente' } });
  expect(await screen.findByText(/no encontramos productos/i)).toBeVisible();
  fireEvent.change(search, { target: { value: '' } });

  fireEvent.click(await screen.findByRole('button', { name: 'Sin stock · 1' }));
  expect(router.state.location.search).toBe('?stock=sin');
  expect(
    screen.getByRole('link', { name: 'Ver Bujía de iridio, BJ-IR22' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Ver Pastillas delanteras, FR-021' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Bajo mínimo · 1' }));
  expect(
    screen.getByRole('link', { name: 'Ver Pastillas delanteras, FR-021' }),
  ).toBeVisible();
  fireEvent.change(screen.getByLabelText('Categoría'), {
    target: { value: 'Filtros' },
  });
  expect(
    await screen.findByText('No hay productos bajo el mínimo.'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
  fireEvent.change(screen.getByLabelText('Categoría'), {
    target: { value: '' },
  });
  expect(router.state.location.search).toBe('');
  expect(screen.getAllByRole('link', { name: /^Ver / })).toHaveLength(3);
  // El catálogo se pide una sola vez: los filtros no vuelven a consultar.
  expect(calls(http, 'GET /api/products')).toHaveLength(1);
});

it('informa el error del catálogo y permite reintentar', async () => {
  let attempts = 0;
  mockApi({
    'GET /api/auth/me': () => json(200, session),
    'GET /api/products': () =>
      attempts++ ? json(200, []) : json(503, { message: 'No disponible.' }),
  });
  renderAt('/productos');
  expect(await screen.findByRole('alert')).toHaveTextContent('No disponible.');
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(
    await screen.findByText('Todavía no hay productos registrados.'),
  ).toBeVisible();
});

it('abre el alta en un modal, conserva lo ingresado al fallar y muestra la ficha confirmada', async () => {
  let attempts = 0;
  const http = mockApi({
    'GET /api/auth/me': () => json(200, session),
    'GET /api/products': () => json(200, []),
    'POST /api/products': () =>
      attempts++
        ? json(201, product)
        : json(400, {
            message: 'Revisá los datos ingresados.',
            fields: { cost: 'Verificá el costo.' },
          }),
    'GET /api/products/pastillas': () => json(200, product),
  });
  const router = renderAt('/productos?stock=bajo');
  const open = await screen.findByRole('button', { name: 'Nuevo producto' });
  fireEvent.click(open);
  const firstDialog = screen.getByRole('dialog', { name: 'Nuevo producto' });
  expect(router.state.location.pathname).toBe('/productos');
  expect(router.state.location.search).toBe('?stock=bajo');
  fireEvent.click(within(firstDialog).getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(open);
  const dialog = within(screen.getByRole('dialog', { name: 'Nuevo producto' }));
  for (const [name, value] of Object.entries({
    Código: 'fr-021',
    Nombre: product.name,
    Categoría: 'Frenos',
    Costo: '86000,00',
    'Precio de venta': '140000',
    'Stock mínimo': '2',
  })) {
    fireEvent.change(dialog.getByLabelText(name), { target: { value } });
  }
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar producto' }));
  expect(await screen.findByText('Verificá el costo.')).toBeVisible();
  expect(screen.getByLabelText('Costo')).toHaveValue('86000,00');
  expect(screen.getByLabelText('Nombre')).toHaveValue(product.name);
  fireEvent.change(screen.getByLabelText('Costo'), {
    target: { value: '86000,01' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
  expect(await screen.findByText('$ 86.000')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText('$ 140.000')).toBeVisible();
  // Recargo sobre el costo: (140.000 − 86.000) / 86.000 ≈ 63 %.
  expect(screen.getByText('63 % sobre el costo')).toBeVisible();
  expect(screen.getByText('Comprá al menos 1')).toBeVisible();
  expect(
    calls(http, 'POST /api/products').map(
      (body) => (body as { cost: string }).cost,
    ),
  ).toEqual(['86000.00', '86000.01']);
});

it('abre la edición con los datos actuales y actualiza la ficha al guardar', async () => {
  let attempts = 0;
  const updated = {
    ...product,
    name: 'Pastillas delanteras premium',
    salePrice: '172500.50',
  };
  const http = mockApi({
    'GET /api/auth/me': () => json(200, session),
    'GET /api/products/pastillas': () => json(200, product),
    'PUT /api/products/pastillas': () =>
      attempts++
        ? json(200, updated)
        : json(409, {
            code: 'PRODUCT_CODE_EXISTS',
            message: 'Ya hay un producto con ese código en el taller.',
          }),
  });
  const router = renderAt('/productos/pastillas');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Editar producto' }),
  );
  const dialog = within(
    screen.getByRole('dialog', { name: 'Editar producto' }),
  );
  expect(dialog.getByLabelText('Código')).toHaveValue(product.code);
  expect(dialog.getByLabelText('Stock mínimo')).toHaveValue(
    product.minimumStock,
  );
  expect(dialog.queryByLabelText('Existencia')).not.toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Nombre'), {
    target: { value: updated.name },
  });
  fireEvent.change(dialog.getByLabelText('Precio de venta'), {
    target: { value: '172500,50' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar producto' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(
    'Ya hay un producto con ese código',
  );
  expect(dialog.getByLabelText('Nombre')).toHaveValue(updated.name);
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar producto' }));
  expect(await screen.findByText('$ 172.500,50')).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Pastillas delanteras premium' }),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/productos/pastillas');
  expect(calls(http, 'PUT /api/products/pastillas')[1]).toMatchObject({
    name: updated.name,
    salePrice: updated.salePrice,
  });
});

it('filtra bajo mínimo y protege el alta, los precios y los movimientos para Mecánico', async () => {
  const visible = catalog.map((item) => {
    const copy = { ...item };
    delete copy.cost;
    delete copy.salePrice;
    delete copy.usage30Days;
    return copy;
  });
  const mechanic = {
    ...session,
    role: 'MECHANIC',
    permissions: ['products.read'],
  };
  mockApi({
    'GET /api/auth/me': () => json(200, mechanic),
    'GET /api/products': () => json(200, visible),
    'GET /api/products/pastillas': () => json(200, visible[2]),
  });
  renderAt('/mas');
  fireEvent.click(
    await screen.findByRole('link', {
      name: 'Productos y stock Catálogo y movimientos',
    }),
  );
  expect(
    await screen.findByRole('link', {
      name: 'Ver Pastillas delanteras, FR-021',
    }),
  ).toBeVisible();
  expect(screen.queryByText('Valor del stock')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Cargar factura' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText('Último costo')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Nuevo producto' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Bajo mínimo · 1' }));
  fireEvent.click(
    await screen.findByRole('link', {
      name: 'Ver Pastillas delanteras, FR-021',
    }),
  );
  expect(await screen.findByText('1 unidad')).toBeVisible();
  expect(screen.getByText('Comprá al menos 1')).toBeVisible();
  expect(screen.queryByText('Precio de venta')).not.toBeInTheDocument();
  expect(screen.queryByText('Movimientos')).not.toBeInTheDocument();
  expect(screen.queryByText('Usado en órdenes')).not.toBeInTheDocument();
  for (const name of ['Editar producto', 'Ajustar stock', 'Registrar entrada'])
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
});

it('registra entradas y ajustes desde la ficha y muestra movimientos con su origen y las OT donde se usó', async () => {
  const movement: StockMovement = {
    id: 'consumo',
    productId: product.id,
    type: 'CONSUMPTION',
    quantity: '-1',
    balanceAfter: '1',
    workOrder: { id: 'orden', number: 'OT-0001' },
    workOrderItemId: 'linea',
    originalMovementId: null,
    reason: null,
    negativeStockReason: null,
    negativeOverride: false,
    createdAt: '2026-12-12T12:00:00Z',
    user: { id: 'mecanico', name: 'Mecánico de prueba' },
  };
  const history: StockMovement[] = [
    {
      ...movement,
      id: 'devolucion',
      type: 'RETURN',
      quantity: '1',
      reason: 'Repuesto sin usar',
    },
    movement,
  ];
  const usedIn: ProductWorkOrder = {
    id: 'orden',
    number: 'OT-0001',
    status: 'READY_FOR_DELIVERY',
    vehicle: { plate: 'AB123CD', brand: 'Ford', model: 'Ranger', year: 2016 },
    quantity: '1',
    lastUsedAt: '2026-12-12T12:00:00Z',
  };
  const entry = 'POST /api/products/pastillas/stock-entries';
  const adjustment = 'POST /api/products/pastillas/stock-adjustments';
  const http = mockApi({
    'GET /api/auth/me': () =>
      json(200, {
        ...session,
        permissions: [
          ...session.permissions,
          'inventory.read',
          'inventory.receive',
          'inventory.adjust',
        ],
      }),
    'GET /api/products/pastillas': () => json(200, product),
    'GET /api/products/pastillas/work-orders': () =>
      json(200, { items: [usedIn], truncated: false }),
    'GET /api/products/pastillas/movements': () =>
      json(200, { items: history, nextCursor: null }),
    [entry]: () => {
      const recorded: StockMovement = {
        ...movement,
        id: 'entrada',
        workOrder: null,
        type: 'ENTRY',
        quantity: '2.5',
        balanceAfter: '3.5',
      };
      history.unshift(recorded);
      return json(201, recorded);
    },
    [adjustment]: () => {
      const recorded: StockMovement = {
        ...movement,
        id: 'ajuste',
        workOrder: null,
        type: 'ADJUSTMENT',
        quantity: '-1',
        reason: 'Conteo físico',
        balanceAfter: '2.5',
      };
      history.unshift(recorded);
      return json(201, recorded);
    },
  });
  renderAt('/productos/pastillas');
  const movements = within(
    await screen.findByRole('list', { name: 'Movimientos de stock' }),
  );
  expect(movements.getByText('Consumo')).toBeVisible();
  expect(movements.getByText('Devolución')).toBeVisible();
  expect(movements.getByText('−1')).toBeVisible();
  expect(movements.getByText('+1')).toBeVisible();
  expect(movements.getByText('Repuesto sin usar')).toBeVisible();
  expect(
    movements.getAllByRole('link', { name: 'OT-0001' })[0],
  ).toHaveAttribute('href', '/ordenes/orden');
  expect(movements.getAllByText(/Mecánico de prueba/)).toHaveLength(2);

  const orders = within(
    screen.getByRole('heading', { name: 'Usado en órdenes' })
      .parentElement as HTMLElement,
  );
  expect(await orders.findByRole('link', { name: /OT-0001/ })).toHaveAttribute(
    'href',
    '/ordenes/orden',
  );
  expect(orders.getByText('AB123CD')).toBeVisible();
  expect(orders.getByText('Ford Ranger 2016 · 1 usado')).toBeVisible();
  expect(orders.getByText('Listo para entregar')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));
  let dialog = within(
    screen.getByRole('dialog', { name: 'Registrar entrada' }),
  );
  fireEvent.change(dialog.getByLabelText('Cantidad'), {
    target: { value: '2,5' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar movimiento' }));
  expect(
    await screen.findByText(/Existencia confirmada: 3,5 unidades/),
  ).toBeVisible();
  expect(await screen.findByText('Entrada')).toBeVisible();
  expect(screen.getByText('+2,5')).toBeVisible();
  expect(screen.getByText('Stock suficiente')).toBeVisible();
  expect(calls(http, entry)[0]).toMatchObject({
    quantity: '2.5',
    operationId: expect.any(String),
  });

  fireEvent.click(screen.getByRole('button', { name: 'Ajustar stock' }));
  dialog = within(screen.getByRole('dialog', { name: 'Ajustar stock' }));
  fireEvent.change(dialog.getByLabelText('Cantidad'), {
    target: { value: '-1' },
  });
  fireEvent.change(dialog.getByLabelText('Motivo'), {
    target: { value: '  ' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar movimiento' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent(
    'Ingresá el motivo',
  );
  expect(calls(http, adjustment)).toHaveLength(0);
  expect(dialog.getByLabelText('Cantidad')).toHaveValue('-1');
  fireEvent.change(dialog.getByLabelText('Motivo'), {
    target: { value: 'Conteo físico' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar movimiento' }));
  expect(
    await screen.findByText(/Existencia confirmada: 2,5 unidades/),
  ).toBeVisible();
  expect(await screen.findByText('Conteo físico')).toBeVisible();
  expect(calls(http, adjustment)[0]).toMatchObject({
    quantity: '-1',
    reason: 'Conteo físico',
  });
});
