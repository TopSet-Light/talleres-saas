import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { File as NodeFile } from 'node:buffer';
import { afterEach, expect, test, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Estimate, EstimateItemInput } from '../api/estimates';
import { whatsappNumber } from '../lib/whatsapp';

const estimateId = 'est-1';
const estimatePath = '/api/estimates/' + estimateId;
const estimateUrl = '/presupuestos/' + estimateId;
const session = () =>
  json(200, {
    ...owner,
    permissions: [...owner.permissions, 'estimates.manage', 'customers.read'],
  });
const apiError = (message: string) => json(400, { message });

const concept = (id: string, description: string, unitPrice: string) => ({
  id,
  type: 'PART' as const,
  description,
  code: null,
  quantity: '1',
  unitPrice,
  amount: unitPrice,
});

function draft(changes: Partial<Estimate> = {}): Estimate {
  return {
    id: estimateId,
    number: 'PRE-0001',
    status: 'DRAFT',
    customer: null,
    contact: { name: 'Ana Pérez', phone: '0351 15 555 0123', email: null },
    vehicle: null,
    vehicleDescription: 'Fiat Cronos',
    validUntil: '2099-12-20',
    sentAt: null,
    updatedAt: '2026-12-10T13:00:00.000Z',
    subtotal: '0.00',
    discountAmount: '0.00',
    total: '0.00',
    items: [],
    discount: null,
    terms: null,
    notes: null,
    acceptedAt: null,
    acceptedVersion: null,
    rejectedAt: null,
    rejectionReason: null,
    convertedAt: null,
    workOrder: null,
    sourceWorkOrder: null,
    version: null,
    ...changes,
  };
}

function fill(container: typeof screen, name: string, value: string) {
  fireEvent.change(container.getByLabelText(name), { target: { value } });
}

async function addConcept(description: string, price: string) {
  fireEvent.click(screen.getByRole('button', { name: '+ Agregar concepto' }));
  const form = within(
    await screen.findByRole('dialog', { name: 'Agregar concepto' }),
  );
  fireEvent.change(form.getByLabelText('Descripción'), {
    target: { value: description },
  });
  fireEvent.change(form.getByLabelText('Precio unitario (ARS)'), {
    target: { value: price },
  });
  fireEvent.click(form.getByRole('button', { name: 'Guardar concepto' }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('abre la sección desde el menú y filtra por patente en el listado', async () => {
  const data = draft({
    customer: {
      id: 'customer-1',
      name: 'Ana Pérez',
      phone: '3515550123',
      email: null,
    },
    vehicle: {
      id: 'vehicle-1',
      plate: 'AB123CD',
      brand: 'Fiat',
      model: 'Cronos',
      year: 2020,
    },
  });
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=500': () =>
      json(200, { items: [data], truncated: false }),
    ['GET ' + estimatePath]: () => json(200, data),
  });
  const router = renderAt('/mas');
  await screen.findByRole('heading', { name: 'Menú' });
  const mobileMenu = screen.getByRole('main');
  fireEvent.click(
    within(mobileMenu).getByRole('link', { name: /Presupuestos/ }),
  );
  const folio = await screen.findByRole('link', { name: 'PRE-0001' });
  fill(screen, 'Buscar presupuestos', 'otro');
  expect(
    screen.getByText('No hay presupuestos que coincidan con los filtros.'),
  ).toBeVisible();
  fill(screen, 'Buscar presupuestos', 'ab 123 cd');
  expect(folio.getAttribute('href')).toBe(estimateUrl);
  fireEvent.click(screen.getByRole('link', { name: 'PRE-0001' }));
  await screen.findByRole('heading', { name: /PRE-0001/ });
  expect(router.state.location.pathname).toBe(estimateUrl);
});

test('permite volver al listado desde la edición de un presupuesto', async () => {
  const data = draft();
  mockApi({
    'GET /api/auth/me': session,
    'GET /api/estimates?limit=500': () =>
      json(200, { items: [data], truncated: false }),
    ['GET ' + estimatePath]: () => json(200, data),
  });
  const router = renderAt(estimateUrl + '/editar');
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  fireEvent.click(screen.getByRole('link', { name: 'Volver a presupuestos' }));
  expect(await screen.findByRole('link', { name: 'PRE-0001' })).toBeVisible();
  expect(router.state.location.pathname).toBe('/presupuestos');
});

test('conserva la cabecera, el descuento y los conceptos si falla el guardado y reintenta desde el último cambio confirmado', async () => {
  let saved = draft();
  let shouldFail = true;
  const mock = mockApi({
    'GET /api/auth/me': session,
    'POST /api/estimates': () => json(201, saved),
    ['POST ' + estimatePath + '/items']: (body) => {
      const input = body as EstimateItemInput;
      if (input.description === 'Mano de obra' && shouldFail) {
        shouldFail = false;
        return apiError('No pudimos guardar el último concepto.');
      }
      saved = {
        ...saved,
        items: [
          ...saved.items,
          {
            ...input,
            id: String(saved.items.length + 1),
            amount: input.unitPrice,
          },
        ],
      };
      return json(201, saved);
    },
    ['PUT ' + estimatePath]: () => {
      saved = {
        ...saved,
        subtotal: '1400.00',
        discount: { type: 'PERCENT', value: '10.00' },
        discountAmount: '140.00',
        total: '1260.00',
      };
      return json(200, saved);
    },
    ['GET ' + estimatePath]: () => json(200, saved),
  });
  const router = renderAt('/presupuestos/nuevo');
  await screen.findByRole('heading', { name: 'Nuevo presupuesto' });
  fill(screen, 'Nombre', 'Ana Pérez');
  fill(screen, 'WhatsApp', '0351 15 555 0123');
  await addConcept('Pastillas', '1000,25');
  await addConcept('Mano de obra', '400');
  fill(screen, 'Tipo de descuento', 'PERCENT');
  fill(screen, 'Descuento (%)', '10');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos guardar el último concepto.',
  );
  expect(screen.getByLabelText('Nombre')).toHaveValue('Ana Pérez');
  expect(screen.getByLabelText('Descuento (%)')).toHaveValue('10');
  expect(
    screen.getByRole('button', { name: 'Editar Pastillas' }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Editar Mano de obra' }),
  ).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  await screen.findByText('Presupuesto guardado.');
  expect(router.state.location.pathname).toBe(estimateUrl);
  expect(screen.getByText('$ 1.260,00')).toBeVisible();
  expect(calls(mock, 'POST /api/estimates')).toEqual([
    {
      contact: { name: 'Ana Pérez', phone: '0351 15 555 0123', email: null },
      notes: null,
    },
  ]);
  expect(
    calls(mock, 'POST ' + estimatePath + '/items').map(
      (body) => body.description,
    ),
  ).toEqual(['Pastillas', 'Mano de obra', 'Mano de obra']);
  expect(calls(mock, 'PUT ' + estimatePath)[0].discount).toEqual({
    type: 'PERCENT',
    value: '10',
  });
  expect(calls(mock, 'POST ' + estimatePath + '/send')).toHaveLength(0);
});

test('edita y quita ítems de un borrador sin volver a crear el presupuesto', async () => {
  let saved = draft({
    items: [
      concept('i1', 'Filtro', '200.00'),
      concept('i2', 'Aceite', '1000.00'),
    ],
  });
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, saved),
    ['DELETE ' + estimatePath + '/items/i2']: () => {
      saved = { ...saved, items: saved.items.slice(0, 1) };
      return json(200, saved);
    },
    ['PUT ' + estimatePath + '/items/i1']: () => {
      saved = { ...saved, items: [concept('i1', 'Filtro nuevo', '200.00')] };
      return json(200, saved);
    },
    ['PUT ' + estimatePath]: () => json(200, saved),
  });
  renderAt(estimateUrl + '/editar');
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Aceite' }));
  fireEvent.click(screen.getByRole('button', { name: 'Editar Filtro' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Editar concepto' }),
  );
  fireEvent.change(dialog.getByLabelText('Descripción'), {
    target: { value: 'Filtro nuevo' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Guardar concepto' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  expect(await screen.findByText('Filtro nuevo')).toBeVisible();
  expect(calls(mock, 'POST /api/estimates')).toEqual([]);
  expect(calls(mock, 'DELETE ' + estimatePath + '/items/i2')).toHaveLength(1);
  expect(calls(mock, 'PUT ' + estimatePath + '/items/i1')).toHaveLength(1);
});

test('selecciona un cliente registrado y guarda un borrador sin vehículo', async () => {
  const customer = {
    id: 'c1',
    name: 'Ana Pérez',
    phone: '3515550123',
    email: null,
    active: true,
  };
  const saved = draft({ customer, contact: null, vehicleDescription: null });
  const mock = mockApi({
    'GET /api/auth/me': session,
    'GET /api/customers?q=Ana': () => json(200, [customer]),
    'POST /api/estimates': () => json(201, saved),
    ['PUT ' + estimatePath]: () => json(200, saved),
    ['GET ' + estimatePath]: () => json(200, saved),
  });
  renderAt('/presupuestos/nuevo');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Cliente registrado' }),
  );
  fill(screen, 'Cliente', 'Ana');
  fireEvent.click(await screen.findByRole('button', { name: 'Ana Pérez' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  await screen.findByText('Presupuesto guardado.');
  expect(calls(mock, 'POST /api/estimates')).toEqual([
    { customerId: 'c1', notes: null },
  ]);
});

test('muestra la espera del PDF, permite reintentar y crea la descarga con el número de presupuesto', async () => {
  let finish!: (response: Response) => void;
  let attempts = 0;
  const download = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('presupuesto-PRE-0001.pdf');
    });
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:estimate-test');
      static revokeObjectURL = vi.fn();
    },
  );
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, draft()),
    ['GET ' + estimatePath + '/pdf']: () => {
      attempts++;
      if (attempts === 1)
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      return new Response('%PDF-1.7', {
        headers: { 'Content-Type': 'application/pdf' },
      });
    },
  });
  renderAt(estimateUrl);
  fireEvent.click(await screen.findByRole('button', { name: 'Descargar PDF' }));
  expect(
    screen.getByRole('button', { name: 'Descargando PDF…' }),
  ).toBeDisabled();
  finish(apiError('No disponible por el momento.'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos descargar el PDF.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  expect(
    screen.getByText('PDF preparado. Podés adjuntarlo en WhatsApp.'),
  ).toBeVisible();
});

test('prepara el enlace de WhatsApp y cambia a Enviado solo cuando se pulsa Marcar como enviado', async () => {
  const estimate = draft({
    total: '1000.00',
    subtotal: '1000.00',
    items: [concept('i1', 'Filtro', '1000.00')],
  });
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () => json(200, estimate),
    ['POST ' + estimatePath + '/send']: () =>
      json(200, {
        ...estimate,
        status: 'SENT',
        version: 1,
        sentAt: '2026-12-10T13:00:00.000Z',
      }),
  });
  renderAt(estimateUrl);
  fireEvent.click(
    await screen.findByRole('link', { name: 'Compartir por WhatsApp' }),
  );
  const whatsapp = await screen.findByRole('link', { name: 'Abrir WhatsApp' });
  const link = new URL(whatsapp.getAttribute('href')!);
  expect(link.origin + link.pathname).toBe('https://wa.me/5493515550123');
  expect(link.searchParams.get('text')).toContain(
    'Hola, Ana. Te compartimos el presupuesto PRE-0001',
  );
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  fireEvent.click(screen.getByRole('link', { name: 'Volver al presupuesto' }));
  await screen.findByRole('heading', { name: /PRE-0001/ });
  expect(calls(mock, 'POST ' + estimatePath + '/send')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Marcar como enviado' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Marcar como enviado' }),
  );
  expect(
    dialog.getByText(/Se guardará una copia de la cotización emitida/),
  ).toBeVisible();
  expect(calls(mock, 'POST ' + estimatePath + '/send')).toHaveLength(0);
  fireEvent.click(dialog.getByRole('button', { name: 'Confirmar envío' }));
  expect(
    await screen.findByText('Presupuesto marcado como enviado.'),
  ).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Editar presupuesto' })).toBeNull();
  expect(calls(mock, 'POST ' + estimatePath + '/send')).toHaveLength(1);
});

test('comparte el PDF de la versión emitida junto con el mensaje y conserva el chat directo si falla', async () => {
  const share = vi.fn<(data: ShareData) => Promise<void>>();
  share
    .mockRejectedValueOnce(new DOMException('No disponible', 'NotAllowedError'))
    .mockResolvedValueOnce(undefined);
  const canShare = vi.fn(() => true);
  vi.stubGlobal('File', NodeFile);
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      share: { value: share },
      canShare: { value: canShare },
    }),
  );
  const pdf = '%PDF-1.7';
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () =>
      json(200, draft({ status: 'SENT', version: 2 })),
    ['GET ' + estimatePath + '/versions/2/pdf']: () =>
      new Response(pdf, { headers: { 'Content-Type': 'application/pdf' } }),
  });
  renderAt(estimateUrl);
  fireEvent.click(
    await screen.findByRole('link', { name: 'Compartir por WhatsApp' }),
  );
  const button = await screen.findByRole('button', {
    name: 'Compartir PDF y mensaje',
  });
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos compartir el PDF.',
  );
  expect(screen.getByRole('link', { name: 'Abrir WhatsApp' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(share).toHaveBeenCalledTimes(2);
  const [{ files, text }] = share.mock.calls[1];
  expect(text).toContain('Hola, Ana. Te compartimos el presupuesto PRE-0001');
  expect(files).toHaveLength(1);
  const file = files?.[0];
  expect(file?.name).toBe('presupuesto-PRE-0001-v2.pdf');
  expect(file?.type).toBe('application/pdf');
  expect(await file?.text()).toBe(pdf);
});

test('indica cómo corregir un número inválido y ofrece el PDF', async () => {
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + estimatePath]: () =>
      json(
        200,
        draft({ contact: { name: 'Ana Pérez', phone: '123', email: null } }),
      ),
  });
  renderAt(estimateUrl);
  expect(await screen.findByText(/Falta un número válido/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  expect(
    screen.queryByRole('link', { name: 'Compartir por WhatsApp' }),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole('link', { name: 'Ingresar número para WhatsApp' }),
  );
  await screen.findByRole('heading', { name: 'Compartir por WhatsApp' });
  fill(screen, 'Teléfono para WhatsApp', '+54 9 351 555 0123');
  expect(screen.getByRole('link', { name: 'Abrir WhatsApp' })).toHaveAttribute(
    'href',
    expect.stringContaining('https://wa.me/5493515550123'),
  );
});

test('bloquea la ficha a usuarios sin el permiso de presupuestos', async () => {
  const mock = mockApi({
    'GET /api/auth/me': () =>
      json(200, { ...owner, role: 'MECHANIC', permissions: [] }),
  });
  renderAt(estimateUrl);
  expect(
    await screen.findByRole('heading', { name: 'Acceso denegado' }),
  ).toBeVisible();
  expect(calls(mock, 'GET ' + estimatePath)).toHaveLength(0);
});

test('acepta los formatos móviles argentinos y los números internacionales explícitos', () => {
  expect(whatsappNumber('011 15-5555-1234')).toBe('5491155551234');
  expect(whatsappNumber('+54 (351) 555-0123')).toBe('5493515550123');
  expect(whatsappNumber('+1 (415) 555-2671')).toBe('14155552671');
  expect(whatsappNumber('351-555-0123 interno 8')).toBeNull();
});
