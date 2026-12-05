import { cleanup, fireEvent, screen, within } from '@testing-library/react';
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
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TS-31 · Vehículos', () => {
  it('busca por patente o VIN, distingue los estados y conserva la búsqueda al abrir una ficha', async () => {
    let attempts = 0;
    mockApi({
      ...session,
      'GET /api/vehicles': () => json(200, [vehicle]),
      'GET /api/vehicles?q=AB+123': () => json(200, []),
      'GET /api/vehicles?q=testvin': () =>
        attempts++ === 0
          ? json(503, { message: 'Volvé a intentar.' })
          : json(200, [vehicle]),
      [`GET ${vehiclePath}`]: () => json(200, vehicle),
      [`GET ${historyPath}`]: () => json(200, { workOrders: unavailable }),
    });
    renderAt('/vehiculos');
    const search = await screen.findByRole('searchbox', {
      name: 'Buscar patente o VIN',
    });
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
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Vehículos' }),
    ).toHaveAttribute('href', '/vehiculos?q=testvin');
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
    await screen.findByRole('option', { name: /Titular de prueba/ });
    const plate = screen.getByLabelText('Patente');
    fireEvent.change(screen.getByLabelText('Titular'), {
      target: { value: customer.id },
    });
    fireEvent.change(plate, { target: { value: 'ab 123-cd' } });
    fireEvent.click(save);
    await screen.findByText('Ya hay un vehículo activo con esa patente.');
    expect(plate).toHaveAccessibleDescription(
      /Ya hay un vehículo activo con esa patente\./,
    );
    expect(plate).toHaveValue('ab 123-cd');
    expect(screen.getByLabelText('Titular')).toHaveValue(customer.id);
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
    renderAt(`/vehiculos/${vehicle.id}/editar`);
    const input = await screen.findByLabelText('Kilometraje');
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
    fireEvent.click(screen.getByRole('link', { name: 'Nuevo ingreso' }));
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
    ).toBeDisabled();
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
    expect(await within(history).findByText('Orden orden-a')).toBeVisible();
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
      screen.queryByRole('link', { name: 'Editar vehículo' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Nuevo ingreso' }),
    ).not.toBeInTheDocument();
    for (const path of [
      '/vehiculos/nuevo',
      `/vehiculos/${vehicle.id}/editar`,
      `/vehiculos/${vehicle.id}/ingreso`,
    ]) {
      await router.navigate(path);
      expect(
        await screen.findByRole('heading', { name: 'Acceso denegado' }),
      ).toBeVisible();
    }
  });
});
