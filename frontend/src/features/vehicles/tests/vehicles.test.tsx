import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Vehicle } from '../api/vehicles';

const vehicle: Vehicle = {
  id: 'vehiculo-a',
  customerId: 'cliente-a',
  plate: 'AB123CD',
  brand: 'Fiat',
  model: 'Cronos',
  year: 2021,
  vin: 'TESTVIN00',
  mileage: 68420,
  active: true,
};
const customer = {
  id: vehicle.customerId,
  type: 'INDIVIDUAL',
  name: 'Titular de prueba',
  phone: '1100000001',
  active: true,
};
const vehiclePath = `/api/vehicles/${vehicle.id}`;
const customerPath = `/api/customers/${customer.id}`;
const historyPath = `${vehiclePath}/history`;
const notesPath = `${vehiclePath}/notes`;
const photosPath = `${vehiclePath}/photos`;
const ownershipPath = `${vehiclePath}/ownership`;
const unavailable = { status: 'unavailable' };
const reception = {
  ...owner,
  role: 'RECEPTION',
  permissions: ['customers.read', 'customers.write', 'workOrders.open'],
};
const session = {
  'GET /api/auth/me': () => json(200, reception),
  [`GET ${customerPath}`]: () => json(200, customer),
  'GET /api/customers': () => json(200, [customer]),
  'GET /api/customers?page=1&status=active': () =>
    json(200, { items: [customer], hasNext: false }),
  [`GET ${notesPath}`]: () => json(200, { notes: null }),
  [`GET ${photosPath}`]: () => json(200, []),
  [`GET ${ownershipPath}`]: () => json(200, []),
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TS-33 vehicle evidence and ownership', () => {
  it('preserves unsaved notes when upload fails and restores saved evidence on return', async () => {
    const photo = {
      id: 'photo-a',
      size: 3,
      contentType: 'image/png',
      createdAt: '2026-12-07T12:00:00Z',
    };
    let attempts = 0;
    let notes = 'Observaciones anteriores';
    const fetchMock = mockApi({
      ...session,
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
      'GET /api/vehicles?page=1&status=active': () =>
        json(200, { items: [{ ...vehicle, customer }], hasNext: false }),
      [`GET ${notesPath}`]: () => json(200, { notes }),
      [`PUT ${notesPath}`]: (body) => {
        notes = (body as { notes: string }).notes;
        return json(200, { notes });
      },
      [`GET ${photosPath}`]: () => json(200, attempts === 2 ? [photo] : []),
      [`POST ${photosPath}`]: (body) => {
        expect((body as FormData).get('photo')).toMatchObject({
          name: 'prueba.png',
        });
        if (++attempts === 1) return json(503, { message: 'R2 no responde.' });
        return json(201, photo);
      },
    });
    const router = renderAt(`/vehiculos/${vehicle.id}`);
    const evidence = await screen.findByRole('region', {
      name: 'Fotos y observaciones',
    });
    fireEvent.click(await within(evidence).findByText('Editar observaciones'));
    const editor = await screen.findByRole('textbox', {
      name: 'Observaciones del vehículo',
    });
    const fileInput = screen.getByLabelText('Elegí una foto');
    fireEvent.change(editor, { target: { value: 'Observaciones nuevas' } });
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File([new Uint8Array(500_001)], 'grande.png', {
            type: 'image/png',
          }),
        ],
      },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'La foto puede pesar hasta 500 KB.',
    );
    expect(
      screen.queryByRole('button', { name: 'Adjuntar foto' }),
    ).not.toBeInTheDocument();
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File([new Uint8Array(500_000)], 'prueba.png', {
            type: 'image/png',
          }),
        ],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Adjuntar foto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'R2 no responde.',
    );
    expect(editor).toHaveValue('Observaciones nuevas');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }));
    const image = await screen.findByRole('img', {
      name: 'Foto 1 del vehículo',
    });
    expect(image).toHaveAttribute('src', `${photosPath}/${photo.id}`);
    expect(editor).toHaveValue('Observaciones nuevas');
    fireEvent.click(
      screen.getByRole('button', { name: 'Guardar observaciones' }),
    );
    await screen.findByText('Observaciones guardadas.');
    expect(calls(fetchMock, `PUT ${notesPath}`)).toEqual([
      { notes: 'Observaciones nuevas' },
    ]);
    await act(async () => {
      await router.navigate('/vehiculos');
    });
    await act(async () => {
      await router.navigate(`/vehiculos/${vehicle.id}`);
    });
    fireEvent.click(await screen.findByText('Editar observaciones'));
    expect(
      await screen.findByRole('textbox', {
        name: 'Observaciones del vehículo',
      }),
    ).toHaveValue('Observaciones nuevas');
    expect(
      await screen.findByRole('img', { name: 'Foto 1 del vehículo' }),
    ).toBeInTheDocument();
  });

  it('confirms both owners, keeps the old one on failure, and refreshes both customer lists after success', async () => {
    const next = {
      ...customer,
      id: 'cliente-b',
      name: 'Titular nuevo',
      phone: '1100000002',
    };
    const current = {
      id: 'period-a',
      customerId: customer.id,
      startedAt: '2026-11-05T12:00:00Z',
      endedAt: null,
    };
    const changedAt = '2026-12-07T12:00:00Z';
    let customerId = customer.id;
    let attempts = 0;
    const fetchMock = mockApi({
      ...session,
      'GET /api/customers?page=1&status=active': () =>
        json(200, { items: [customer, next], hasNext: false }),
      'GET /api/customers': () => json(200, [customer, next]),
      [`GET /api/customers/${next.id}`]: () => json(200, next),
      [`GET ${customerPath}/vehicles`]: () =>
        json(200, customerId === customer.id ? [vehicle] : []),
      [`GET /api/customers/${next.id}/vehicles`]: () =>
        json(200, customerId === next.id ? [{ ...vehicle, customerId }] : []),
      [`GET ${vehiclePath}`]: () => json(200, { ...vehicle, customerId }),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
      [`GET ${ownershipPath}`]: () =>
        json(
          200,
          customerId === customer.id
            ? [current]
            : [
                {
                  id: 'period-b',
                  customerId,
                  startedAt: changedAt,
                  endedAt: null,
                },
                { ...current, endedAt: changedAt },
              ],
        ),
      [`PUT ${ownershipPath}`]: (body) => {
        if (++attempts === 1)
          return json(400, {
            fields: { customerId: 'Revisá el cliente elegido.' },
          });
        customerId = (body as { customerId: string }).customerId;
        return json(200, { customerId });
      },
    });
    const router = renderAt(`/vehiculos/${vehicle.id}`);
    const ownership = await screen.findByRole('region', {
      name: 'Titularidad',
    });
    fireEvent.click(
      await within(ownership).findByRole('button', { name: 'Cambiar titular' }),
    );
    fireEvent.focus(
      within(ownership).getByRole('combobox', { name: 'Nuevo titular' }),
    );
    fireEvent.click(
      await within(ownership).findByRole('option', { name: /Titular nuevo/ }),
    );
    expect(within(ownership).getByText('Titular actual:')).toHaveTextContent(
      customer.name,
    );
    expect(within(ownership).getByText('Nuevo titular:')).toHaveTextContent(
      next.name,
    );
    expect(calls(fetchMock, `PUT ${ownershipPath}`)).toEqual([]);
    fireEvent.click(
      within(ownership).getByRole('button', { name: 'Confirmar cambio' }),
    );
    expect(await within(ownership).findByRole('alert')).toHaveTextContent(
      'Revisá el cliente elegido.',
    );
    expect(
      within(ownership).getByRole('link', { name: customer.name }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(ownership).getByRole('button', { name: 'Confirmar cambio' }),
    );
    expect(
      await within(ownership).findByRole('link', { name: next.name }),
    ).toBeInTheDocument();
    expect(
      await within(ownership).findByRole('heading', {
        name: 'Titulares anteriores',
      }),
    ).toBeInTheDocument();
    expect(
      await within(ownership).findByRole('link', { name: customer.name }),
    ).toBeInTheDocument();

    await act(async () => {
      await router.navigate(`/clientes/${customer.id}#vehiculos`);
    });
    expect(
      await screen.findByText(
        'Este cliente todavía no tiene vehículos asociados.',
      ),
    ).toBeInTheDocument();
    await act(async () => {
      await router.navigate(`/clientes/${next.id}#vehiculos`);
    });
    expect(
      await screen.findByRole('link', { name: /Fiat Cronos/ }),
    ).toHaveAttribute('href', `/vehiculos/${vehicle.id}`);
  });

  it('displays notes and photos without write controls for a read-only account', async () => {
    mockApi({
      ...session,
      'GET /api/auth/me': () =>
        json(200, {
          ...reception,
          role: 'MECHANIC',
          permissions: ['customers.read'],
        }),
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
      [`GET ${notesPath}`]: () =>
        json(200, { notes: 'Observaciones guardadas' }),
      [`GET ${photosPath}`]: () =>
        json(200, [
          {
            id: 'photo-a',
            size: 3,
            contentType: 'image/png',
            createdAt: '2026-12-07T12:00:00Z',
          },
        ]),
    });
    renderAt(`/vehiculos/${vehicle.id}`);
    expect(await screen.findByText('Observaciones guardadas')).toBeVisible();
    expect(
      await screen.findByRole('img', { name: 'Foto 1 del vehículo' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: customer.name }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', { name: 'Observaciones del vehículo' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Elegí una foto')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Cambiar titular' }),
    ).not.toBeInTheDocument();
  });
});

describe('TS-31 · Vehículos', () => {
  it('abre el alta en un modal y permite editar o archivar desde la grilla', async () => {
    let current: Vehicle | undefined;
    const fetchMock = mockApi({
      ...session,
      'GET /api/vehicles?page=1&status=active': () =>
        json(200, {
          items: (current?.active ? [current] : []).map((item) => ({
            ...item,
            customer,
          })),
          hasNext: false,
        }),
      'GET /api/vehicles?page=1&status=archived': () =>
        json(200, { items: [{ ...current, customer }], hasNext: false }),
      'POST /api/vehicles': () => {
        current = vehicle;
        return json(201, current);
      },
      [`GET ${vehiclePath}`]: () => json(200, current),
      [`PATCH ${vehiclePath}`]: (body) => {
        current = { ...vehicle, ...current, ...(body as Partial<Vehicle>) };
        return json(200, current);
      },
      [`PATCH ${vehiclePath}/archive`]: () => {
        current = { ...vehicle, active: false };
        return json(200, current);
      },
    });
    const router = renderAt('/vehiculos');
    fireEvent.click(
      await screen.findByRole('button', { name: '+ Nuevo vehículo' }),
    );
    const dialog = within(
      screen.getByRole('dialog', { name: 'Nuevo vehículo' }),
    );
    fireEvent.change(dialog.getByLabelText('Modelo'), {
      target: { value: 'Borrador' },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
    expect(
      dialog.getByRole('button', { name: 'Seguir editando' }),
    ).toHaveFocus();
    fireEvent.click(dialog.getByRole('button', { name: 'Seguir editando' }));
    expect(dialog.getByLabelText('Modelo')).toHaveValue('Borrador');
    fireEvent.focus(dialog.getByRole('combobox', { name: 'Titular' }));
    const ownerOption = await dialog.findByRole('option', {
      name: /Titular de prueba/,
    });
    fireEvent.click(ownerOption);
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar vehículo' }));
    expect(
      await screen.findByText('Vehículo guardado correctamente.'),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/vehiculos');
    expect(
      await screen.findByRole('button', {
        name: 'Editar vehículo Fiat Cronos · AB 123 CD',
      }),
    ).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Archivar vehículo Fiat Cronos · AB 123 CD',
      }),
    );
    const confirmation = within(
      screen.getByRole('dialog', {
        name: /¿Estás seguro que deseás archivar el vehículo /,
      }),
    );
    expect(calls(fetchMock, `PATCH ${vehiclePath}/archive`)).toHaveLength(0);
    fireEvent.click(
      confirmation.getByRole('button', { name: 'Confirmar archivo' }),
    );
    expect(await screen.findByText('Vehículo archivado.')).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Fiat Cronos · AB 123 CD' }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Estado del vehículo'), {
      target: { value: 'archivados' },
    });
    expect(
      await screen.findByRole('link', { name: 'Fiat Cronos · AB 123 CD' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /Archivar vehículo/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Editar vehículo Fiat Cronos · AB 123 CD',
      }),
    );
    const editor = within(
      screen.getByRole('dialog', { name: 'Editar vehículo' }),
    );
    const model = await editor.findByLabelText('Modelo');
    expect(model).toHaveValue('Cronos');
    fireEvent.change(model, { target: { value: 'Cronos actualizado' } });
    fireEvent.click(editor.getByRole('button', { name: 'Guardar cambios' }));
    expect(
      await screen.findByRole('link', {
        name: 'Fiat Cronos actualizado · AB 123 CD',
      }),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, `PATCH ${vehiclePath}`)).toEqual([
      expect.objectContaining({ model: 'Cronos actualizado' }),
    ]);
    expect(router.state.location.pathname).toBe('/vehiculos');
    expect(router.state.location.search).toBe('?estado=archivados');
  });

  it('busca por patente o VIN, distingue los estados y conserva la búsqueda al abrir una ficha', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 900px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    let attempts = 0;
    mockApi({
      ...session,
      'GET /api/vehicles?page=1&status=active': () =>
        json(200, { items: [{ ...vehicle, customer }], hasNext: false }),
      'GET /api/vehicles?page=1&status=active&q=AB+123': () =>
        json(200, { items: [], hasNext: false }),
      'GET /api/vehicles?page=1&status=active&q=testvin': () =>
        attempts++ === 0
          ? json(503, { message: 'Volvé a intentar.' })
          : json(200, { items: [{ ...vehicle, customer }], hasNext: false }),
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
    });
    renderAt('/vehiculos');
    const search = await screen.findByRole('searchbox', {
      name: 'Buscar patente o VIN',
    });
    expect(
      within(screen.getByRole('main')).queryByRole('link', { name: /Volver/ }),
    ).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'AB 123' } });
    expect(screen.getByText('Buscando vehículos…')).toBeVisible();
    expect(
      await screen.findByText('No encontramos vehículos para esta búsqueda.'),
    ).toBeVisible();
    fireEvent.change(search, { target: { value: 'testvin' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos buscar vehículos.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    fireEvent.click(
      await screen.findByRole('link', { name: 'Fiat Cronos · AB 123 CD' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Fiat Cronos · AB 123 CD' }),
    ).toBeVisible();
    expect(
      await screen.findByText(/El historial estará disponible/),
    ).toBeVisible();
    const back = within(screen.getByRole('main')).getByRole('link', {
      name: 'Volver a vehículos',
    });
    expect(back).toHaveAttribute('href', '/vehiculos?q=testvin');
    expect(back).toHaveClass('back-button');
    fireEvent.click(back);
    expect(
      await screen.findByRole('searchbox', { name: 'Buscar patente o VIN' }),
    ).toHaveValue('testvin');
    fireEvent.click(screen.getByRole('link', { name: 'Buscar patente o VIN' }));
    expect(
      await screen.findByRole('searchbox', { name: 'Buscar patente o VIN' }),
    ).toHaveFocus();
    expect(
      screen.getByRole('searchbox', { name: 'Buscar patente o VIN' }),
    ).toHaveValue('testvin');
  });

  it('clears the owner when a new search replaces a keyboard selection', async () => {
    const requests = mockApi({
      ...session,
      'GET /api/customers?page=1&status=active&q=Otra': () =>
        json(200, { items: [], hasNext: false }),
    });
    renderAt('/vehiculos/nuevo');
    const owner = await screen.findByRole('combobox', { name: 'Titular' });
    fireEvent.focus(owner);
    await screen.findByRole('option', { name: /Titular de prueba/ });
    fireEvent.keyDown(owner, { key: 'ArrowDown' });
    fireEvent.keyDown(owner, { key: 'Enter' });
    expect(owner).toHaveValue(customer.name + ' · ' + customer.phone);
    fireEvent.change(owner, { target: { value: 'Otra' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar vehículo' }));
    expect(owner).toHaveAttribute('aria-invalid', 'true');
    expect(calls(requests, 'POST /api/vehicles')).toHaveLength(0);
  });

  it('muestra la patente duplicada en el campo y permite guardar solo con titular', async () => {
    const saved = {
      ...vehicle,
      plate: null,
      brand: null,
      model: null,
      year: null,
      vin: null,
      mileage: null,
    };
    const fetchMock = mockApi({
      ...session,
      'GET /api/customers?page=1&status=active&q=1100000001': () =>
        json(200, {
          hasNext: false,
          items: [
            customer,
            {
              ...customer,
              id: 'archived',
              active: false,
              name: 'Cliente archivado',
            },
          ],
        }),
      'POST /api/vehicles': (body) =>
        (body as { plate: string }).plate
          ? json(409, {
              code: 'VEHICLE_PLATE_IN_USE',
              message: 'Revisá la patente.',
              fields: { plate: 'Ya hay un vehículo activo con esa patente.' },
            })
          : json(201, saved),
      [`GET ${vehiclePath}`]: () => json(200, saved),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
    });
    renderAt('/vehiculos/nuevo');
    const save = await screen.findByRole('button', {
      name: 'Guardar vehículo',
    });
    fireEvent.click(save);
    expect(screen.getByLabelText('Titular')).toHaveAccessibleDescription(
      'Elegí un cliente del taller.',
    );
    expect(calls(fetchMock, 'POST /api/vehicles')).toHaveLength(0);
    const owner = screen.getByRole('combobox', { name: 'Titular' });
    fireEvent.focus(owner);
    fireEvent.change(owner, { target: { value: customer.phone } });
    await screen.findByRole('option', { name: /Titular de prueba/ });
    expect(
      screen.queryByRole('option', { name: /Cliente archivado/ }),
    ).not.toBeInTheDocument();
    const plate = screen.getByLabelText('Patente');
    fireEvent.click(screen.getByRole('option', { name: /Titular de prueba/ }));
    fireEvent.change(plate, { target: { value: 'ab 123-cd' } });
    fireEvent.click(save);
    await screen.findByText('Ya hay un vehículo activo con esa patente.');
    expect(plate).toHaveAccessibleDescription(
      /Ya hay un vehículo activo con esa patente\./,
    );
    expect(plate).toHaveValue('ab 123-cd');
    expect(
      screen.getByRole('link', { name: /Buscar vehículo existente/ }),
    ).toHaveAttribute('href', '/vehiculos?q=AB123CD&estado=activos');
    expect(owner).toHaveValue(customer.name + ' · ' + customer.phone);
    fireEvent.change(plate, { target: { value: '' } });
    fireEvent.click(save);
    expect(
      await screen.findByText('Vehículo guardado correctamente.'),
    ).toBeVisible();
    expect(calls(fetchMock, 'POST /api/vehicles')).toEqual([
      {
        customerId: customer.id,
        plate: 'AB123CD',
        brand: null,
        model: null,
        year: null,
        vin: null,
        mileage: null,
      },
      {
        customerId: customer.id,
        plate: null,
        brand: null,
        model: null,
        year: null,
        vin: null,
        mileage: null,
      },
    ]);
  });

  it('registers a vehicle without leaving the customer profile', async () => {
    let saved = false;
    const requests = mockApi({
      ...session,
      [`GET ${customerPath}/vehicles`]: () => json(200, saved ? [vehicle] : []),
      [`GET ${customerPath}/history`]: () =>
        json(200, {
          workOrders: unavailable,
          estimates: unavailable,
          payments: unavailable,
        }),
      'POST /api/vehicles': () => {
        saved = true;
        return json(201, vehicle);
      },
    });
    const router = renderAt('/clientes/' + customer.id + '?q=test');
    const trigger = await screen.findByRole('button', {
      name: /Registrar vehículo/,
    });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Nuevo vehículo' }),
    );
    expect(await dialog.findByDisplayValue(customer.name)).toHaveAttribute(
      'readonly',
    );
    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Guardar vehículo' }),
    );
    expect(
      await screen.findByRole('link', { name: /Fiat Cronos/ }),
    ).toBeVisible();
    expect(router.state.location.search).toBe('?q=test');
    expect(calls(requests, 'POST /api/vehicles')).toEqual([
      expect.objectContaining({ customerId: customer.id }),
    ]);
  });

  it('updates mileage in a dialog on the vehicle profile', async () => {
    mockApi({
      ...session,
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
      [`PATCH ${vehiclePath}`]: () => json(200, { ...vehicle, mileage: 72000 }),
    });
    const router = renderAt('/vehiculos/' + vehicle.id);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Editar vehículo' }),
    );
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Editar vehículo' }),
    );
    fireEvent.change(dialog.getByLabelText('Kilometraje'), {
      target: { value: '72000' },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText(/72.000 km/)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.state.location.pathname).toBe('/vehiculos/' + vehicle.id);
  });

  it('keeps the customer fixed when registering a vehicle from the customer profile', async () => {
    const fetchMock = mockApi({
      ...session,
      'POST /api/vehicles': () => json(201, vehicle),
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
    });
    renderAt(`/vehiculos/nuevo?cliente=${customer.id}`);
    expect(await screen.findByDisplayValue(customer.name)).toHaveAttribute(
      'readonly',
    );
    expect(
      screen.queryByRole('combobox', { name: 'Titular' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar vehículo' }));
    expect(
      await screen.findByRole('link', { name: 'Volver al cliente' }),
    ).toHaveAttribute('href', `/clientes/${customer.id}#vehiculos`);
    expect(calls(fetchMock, 'POST /api/vehicles')).toEqual([
      expect.objectContaining({ customerId: customer.id }),
    ]);
  });

  it('edita kilometraje con validación y lo muestra en la ficha y como referencia de ingreso', async () => {
    let mileage = vehicle.mileage;
    const fetchMock = mockApi({
      ...session,
      [`GET ${vehiclePath}`]: () => json(200, { ...vehicle, mileage }),
      [`PATCH ${vehiclePath}`]: (body) => {
        mileage = (body as Vehicle).mileage;
        return json(200, { ...vehicle, mileage });
      },
      [`GET ${historyPath}`]: () =>
        json(200, { workOrders: { status: 'available', items: [] } }),
    });
    const router = renderAt(`/vehiculos/${vehicle.id}/editar`);
    const input = await screen.findByLabelText('Kilometraje');
    expect(
      screen.getByRole('link', { name: 'Volver al vehículo' }),
    ).toHaveAttribute('href', `/vehiculos/${vehicle.id}`);
    expect(input).toHaveValue('68420');
    const save = screen.getByRole('button', { name: 'Guardar cambios' });
    fireEvent.change(input, { target: { value: '-1' } });
    fireEvent.click(save);
    expect(input).toHaveAccessibleDescription(/Ingresá un kilometraje entero/);
    expect(calls(fetchMock, `PATCH ${vehiclePath}`)).toHaveLength(0);
    fireEvent.change(input, { target: { value: '69000' } });
    fireEvent.click(save);
    expect(
      await screen.findByText('Cambios guardados correctamente.'),
    ).toBeVisible();
    expect(
      await screen.findByText(
        'Este vehículo todavía no tiene reparaciones registradas.',
      ),
    ).toBeVisible();
    expect(calls(fetchMock, `PATCH ${vehiclePath}`)[0]).toMatchObject({
      mileage: 69000,
    });
    expect(calls(fetchMock, `PATCH ${vehiclePath}`)[0]).not.toHaveProperty(
      'customerId',
    );
    expect(screen.getByRole('link', { name: 'Nuevo ingreso' })).toHaveAttribute(
      'href',
      `/vehiculos/${vehicle.id}/ingreso`,
    );
    await act(async () => {
      await router.navigate(`/vehiculos/${vehicle.id}/ingreso`);
    });
    const intake = await screen.findByRole('spinbutton', {
      name: 'Kilometraje de la visita',
    });
    expect(intake).toHaveAccessibleDescription(
      'Último kilometraje registrado: 69.000 km.',
    );
    expect(intake).toHaveValue(null);
    fireEvent.change(intake, { target: { value: '69500' } });
    expect(intake).toHaveValue(69500);
    expect(
      screen.getByRole('button', { name: 'Confirmar ingreso' }),
    ).toBeEnabled();
  });

  it('abre la ficha desde Clientes y muestra el cliente histórico tras reintentar', async () => {
    const previous = {
      ...customer,
      id: 'cliente-b',
      name: 'Titular de la reparación',
    };
    let attempts = 0;
    mockApi({
      ...session,
      'GET /api/customers': () => json(200, [customer, previous]),
      [`GET ${customerPath}/vehicles`]: () => json(200, [vehicle]),
      [`GET ${customerPath}/history`]: () =>
        json(200, {
          workOrders: unavailable,
          estimates: unavailable,
          payments: unavailable,
        }),
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () =>
        attempts++ === 0
          ? json(503, {})
          : json(200, {
              workOrders: {
                status: 'available',
                items: [
                  {
                    id: 'orden-a',
                    number: 'OT-0042',
                    status: 'DELIVERED',
                    customerId: previous.id,
                    receivedAt: '2026-11-06T14:30:00.000Z',
                    mileage: 65000,
                  },
                ],
              },
            }),
    });
    renderAt(`/clientes/${customer.id}?q=prueba`);
    const region = await screen.findByRole('region', { name: 'Vehículos' });
    fireEvent.click(
      await within(region).findByRole('link', { name: /Fiat Cronos/ }),
    );
    const history = await screen.findByRole('region', {
      name: 'Historial de reparaciones',
    });
    expect(await within(history).findByRole('alert')).toHaveTextContent(
      'No pudimos cargar el historial.',
    );
    fireEvent.click(
      within(history).getByRole('button', { name: 'Reintentar' }),
    );
    // HIS-02 · Número visible, estado y enlace a la ficha de la OT.
    expect(
      await within(history).findByRole('link', { name: 'OT-0042' }),
    ).toHaveAttribute('href', '/ordenes/orden-a');
    expect(within(history).getByText('Entregado')).toBeVisible();
    expect(within(history).getByText(/65\.000 km/)).toBeVisible();
    expect(
      await within(history).findByText(
        /Cliente registrado: Titular de la reparación/,
      ),
    ).toBeVisible();
    expect(within(history).getByText('06/11/2026')).toHaveAttribute(
      'datetime',
      '2026-11-06T14:30:00.000Z',
    );
    expect(
      screen.getByRole('link', { name: 'Volver al cliente' }),
    ).toHaveAttribute('href', `/clientes/${customer.id}?q=prueba#vehiculos`);
  });

  it('HIS-02 · distingue un historial vacío de uno con error', async () => {
    mockApi({
      ...session,
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () =>
        json(200, { workOrders: { status: 'available', items: [] } }),
    });
    renderAt(`/vehiculos/${vehicle.id}`);
    const history = await screen.findByRole('region', {
      name: 'Historial de reparaciones',
    });
    expect(
      await within(history).findByText(
        'Este vehículo todavía no tiene reparaciones registradas.',
      ),
    ).toBeVisible();
    expect(within(history).queryByRole('alert')).toBeNull();
  });

  it('archives a vehicle from the profile menu after confirmation', async () => {
    const fetchMock = mockApi({
      ...session,
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
      [`PATCH ${vehiclePath}/archive`]: () =>
        json(200, { ...vehicle, active: false }),
    });
    renderAt(`/vehiculos/${vehicle.id}`);
    const more = await screen.findByRole('button', { name: 'Más acciones' });
    expect(more.closest('header')).toContainElement(
      screen.getByRole('button', { name: 'Editar vehículo' }),
    );
    expect(
      screen.queryByRole('button', {
        name: /¿Estás seguro que deseás archivar el vehículo /,
      }),
    ).not.toBeInTheDocument();
    fireEvent.click(more);
    let action = screen.getByRole('button', { name: 'Archivar vehículo' });
    fireEvent.keyDown(action, { key: 'Escape' });
    expect(more).toHaveFocus();
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    action = screen.getByRole('button', { name: 'Archivar vehículo' });
    fireEvent.click(action);
    const dialog = within(
      screen.getByRole('dialog', {
        name: /¿Estás seguro que deseás archivar el vehículo /,
      }),
    );
    expect(calls(fetchMock, `PATCH ${vehiclePath}/archive`)).toHaveLength(0);
    fireEvent.click(dialog.getByRole('button', { name: 'Confirmar archivo' }));
    expect(await screen.findByText('Vehículo archivado.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Más acciones' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Nuevo ingreso' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Editar vehículo' }),
    ).toBeVisible();
    expect(calls(fetchMock, `PATCH ${vehiclePath}/archive`)).toHaveLength(1);
  });

  it('permite la lectura y protege las rutas de edición e ingreso', async () => {
    mockApi({
      ...session,
      'GET /api/auth/me': () =>
        json(200, {
          ...reception,
          role: 'MECHANIC',
          permissions: ['customers.read'],
        }),
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
    });
    const router = renderAt(`/vehiculos/${vehicle.id}`);
    expect(
      await screen.findByRole('heading', { name: /Fiat Cronos/ }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Editar vehículo' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Más acciones' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Nuevo ingreso' }),
    ).not.toBeInTheDocument();
    for (const path of [
      '/vehiculos/nuevo',
      `/vehiculos/${vehicle.id}/editar`,
      `/vehiculos/${vehicle.id}/ingreso`,
    ]) {
      await act(async () => {
        await router.navigate(path);
      });
      expect(
        await screen.findByRole('heading', { name: 'Acceso denegado' }),
      ).toBeVisible();
    }
  });
});

it('pages vehicles and deletes only after explicit confirmation', async () => {
  const item = { ...vehicle, customer };
  const firstPage = Array.from({ length: 10 }, (_, index) => ({
    ...item,
    id: String(index),
  }));
  let removed = false;
  const requests = mockApi({
    ...session,
    'GET /api/vehicles?page=1&status=active': () =>
      json(200, { items: firstPage, total: removed ? 10 : 11, page: 1 }),
    'GET /api/vehicles?page=2&status=active': () =>
      json(
        200,
        removed
          ? { items: firstPage, total: 10, page: 1 }
          : { items: [{ ...item, id: 'second' }], total: 11, page: 2 },
      ),
    'DELETE /api/vehicles/second': () => {
      removed = true;
      return json(204);
    },
  });
  const router = renderAt('/vehiculos');
  expect(
    await screen.findByRole('link', { name: 'Volver al menú' }),
  ).toHaveAttribute('href', '/mas');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Página siguiente' }),
  );
  expect(
    await screen.findByRole('button', { name: 'Página 2' }),
  ).toHaveAttribute('aria-current', 'page');
  expect(screen.getByText('Mostrando 11–11 de 11 vehículos')).toBeVisible();
  expect(
    screen.getByRole('button', { name: /Archivar vehículo/ }),
  ).toBeVisible();
  const remove = screen.getByRole('button', { name: /Eliminar vehículo/ });
  fireEvent.mouseOver(remove);
  expect(
    await screen.findByRole('tooltip', { name: 'Eliminar' }),
  ).toBeVisible();
  fireEvent.click(remove);
  const dialog = within(
    screen.getByRole('dialog', {
      name: /¿Estás seguro que deseás eliminar el vehículo /,
    }),
  );
  expect(dialog.getByRole('status')).toHaveTextContent(
    'Esta acción es definitiva',
  );
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(remove);
  expect(calls(requests, 'DELETE /api/vehicles/second')).toHaveLength(0);
  fireEvent.click(
    screen.getByRole('button', { name: 'Confirmar eliminación' }),
  );
  await screen.findByText('Vehículo eliminado.');
  expect(calls(requests, 'DELETE /api/vehicles/second')).toHaveLength(1);
  await waitFor(() => {
    expect(router.state.location.search).toBe('');
    expect(
      calls(requests, 'GET /api/vehicles?page=1&status=active'),
    ).toHaveLength(2);
    expect(screen.getByText('Mostrando 1–10 de 10 vehículos')).toBeVisible();
  });
});
