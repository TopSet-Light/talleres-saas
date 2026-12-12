import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Product } from '../api/products';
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
  brand: null,
  location: null,
  supplier: null,
  cost: '86000.00',
  salePrice: '140000.00',
  minimumStock: '2',
  currentStock: '1',
};

it('busca en el servidor, diferencia ausencia de error y ofrece reintentar', async () => {
  let attempts = 0;
  const http = mockApi({
    'GET /api/auth/me': () => json(200, session),
    'GET /api/products': () => json(200, []),
    'GET /api/products?q=FR-021': () => json(200, [product]),
    'GET /api/products?q=Pastillas': () => json(200, [product]),
    'GET /api/products?q=Frenos': () => json(200, [product]),
    'GET /api/products?q=ausente': () => json(200, []),
    'GET /api/products?q=fallo': () =>
      attempts++ ? json(200, []) : json(503, { message: 'No disponible.' }),
  });
  renderAt('/productos');
  const search = await screen.findByRole('searchbox', {
    name: 'Buscar por código, nombre o categoría',
  });
  for (const q of ['FR-021', 'Pastillas', 'Frenos']) {
    fireEvent.change(search, { target: { value: q } });
    expect(
      await screen.findByRole('link', {
        name: 'Ver Pastillas delanteras, FR-021',
      }),
    ).toBeVisible();
    expect(calls(http, `GET /api/products?q=${q}`)).toHaveLength(1);
  }
  fireEvent.change(search, { target: { value: 'ausente' } });
  expect(await screen.findByText(/no encontramos productos/i)).toBeVisible();
  fireEvent.change(search, { target: { value: 'fallo' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('No disponible.');
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText(/no encontramos productos/i)).toBeVisible();
});

it('abre el alta en un modal, conserva lo ingresado al fallar y muestra la ficha confirmada', async () => {
  let attempts = 0;
  const http = mockApi({
    'GET /api/auth/me': () => json(200, session),
    'GET /api/products/low-stock': () => json(200, []),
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
  const open = await screen.findByRole('button', { name: '+ Nuevo producto' });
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
  expect(await screen.findByText('$ 86.000,00')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText('$ 140.000,00')).toBeVisible();
  expect(screen.getByText('2 unidades')).toBeVisible();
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
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/productos/pastillas');
  expect(calls(http, 'PUT /api/products/pastillas')[1]).toMatchObject({
    name: updated.name,
    salePrice: updated.salePrice,
  });
});

it('abre el filtro de stock bajo y protege el alta y los precios para Mecánico', async () => {
  const visibleProduct = { ...product };
  delete visibleProduct.cost;
  delete visibleProduct.salePrice;
  const mechanic = {
    ...session,
    role: 'MECHANIC',
    permissions: ['products.read'],
  };
  const http = mockApi({
    'GET /api/auth/me': () => json(200, mechanic),
    'GET /api/products/low-stock': () => json(200, [visibleProduct]),
    'GET /api/products': () => json(200, []),
    'GET /api/products/pastillas': () => json(200, visibleProduct),
  });
  renderAt('/mas');
  fireEvent.click(
    await screen.findByRole('link', {
      name: 'Productos y stock Catálogo y movimientos',
    }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Stock bajo' }));
  fireEvent.click(
    await screen.findByRole('link', {
      name: 'Ver Pastillas delanteras, FR-021',
    }),
  );
  expect(await screen.findByText('1 unidad')).toBeVisible();
  expect(screen.getByText('2 unidades')).toBeVisible();
  expect(screen.queryByText('Precio de venta')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '+ Nuevo producto' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Editar producto' }),
  ).not.toBeInTheDocument();
  expect(calls(http, 'GET /api/products/low-stock')).toHaveLength(1);
});

it('registra entradas y ajustes desde la ficha, conserva el error y muestra el historial', async () => {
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
        reason: 'Conteo físico',
        balanceAfter: '2.5',
      };
      history.unshift(recorded);
      return json(201, recorded);
    },
  });
  renderAt('/productos/pastillas');
  expect(await screen.findByText('-1 unidad · Consumo')).toBeVisible();
  expect(screen.getByText('+1 unidad · Devolución')).toBeVisible();
  expect(screen.getAllByRole('link', { name: 'OT-0001' })[0]).toHaveAttribute(
    'href',
    '/ordenes/orden',
  );
  expect(screen.getByText('Repuesto sin usar')).toBeVisible();
  expect(screen.getAllByText(/Mecánico de prueba/)).toHaveLength(2);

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
  expect(await screen.findByText('+2,5 unidades · Entrada')).toBeVisible();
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
