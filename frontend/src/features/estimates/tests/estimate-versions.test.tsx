import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { calls, json, mockApi, owner, renderAt } from '../../../test-utils';
import type { Estimate, EstimateVersionDetail } from '../api/estimates';

const id = 'estimate-1';
const details = '/presupuestos/' + id;
const versions = details + '/versiones';
const api = '/api/estimates/' + id;
const versionsApi = api + '/versions';
const issued = '2026-12-12T12:00:00.000Z';
const acceptedAt = '2026-12-13T01:30:00.000Z';
const recipient = { name: 'Ana Pérez', phone: '3515550123', email: null };
const item = {
  id: 'line-1',
  type: 'PART' as const,
  description: 'Filtro nuevo',
  quantity: '2',
  unitPrice: '300.00',
  amount: '600.00',
  code: 'FL-50',
};
const sent: Estimate = {
  id,
  number: 'PRE-0088',
  status: 'SENT',
  customer: null,
  contact: recipient,
  vehicle: null,
  vehicleBrand: null,
  vehicleModel: null,
  vehicleYear: null,
  vehiclePlate: null,
  vehicleDescription: 'Fiat Cronos',
  validUntil: '2099-12-20',
  sentAt: issued,
  updatedAt: issued,
  subtotal: '600.00',
  discountAmount: '0.00',
  total: '600.00',
  items: [item],
  discount: null,
  terms: 'Condiciones vigentes.',
  notes: null,
  version: 2,
  acceptedVersion: null,
  acceptedAt: null,
  rejectedAt: null,
  rejectionReason: null,
  sourceWorkOrder: null,
  workOrder: null,
  convertedAt: null,
};
const accepted: Estimate = {
  ...sent,
  status: 'ACCEPTED',
  acceptedVersion: 2,
  acceptedAt,
};
const session = () =>
  json(200, { ...owner, permissions: ['estimates.manage'] });

const list = {
  acceptedVersion: 2,
  items: [
    {
      version: 2,
      issuedAt: issued,
      acceptedAt,
      issuedBy: { id: 'u1', name: 'Recepción' },
    },
    {
      version: 1,
      issuedAt: '2026-11-03T14:00:00.000Z',
      acceptedAt: null,
      issuedBy: null,
    },
  ],
};

function snapshot(version: number): EstimateVersionDetail {
  const current = version === 2;
  const line = {
    type: item.type,
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    amount: item.amount,
    code: item.code,
  };
  return {
    issuedBy: current ? { id: 'u1', name: 'Recepción' } : null,
    acceptedAt: current ? acceptedAt : null,
    content: {
      number: sent.number,
      version,
      issuedAt: list.items.find((entry) => entry.version === version)!.issuedAt,
      validUntil: current ? sent.validUntil : '2026-11-10',
      recipient: current
        ? recipient
        : { ...recipient, name: 'Destinataria original' },
      vehicle: current ? sent.vehicleDescription : 'Fiat Uno',
      items: current
        ? [line]
        : [
            {
              ...line,
              description: 'Filtro original',
              code: 'OLD',
              unitPrice: '100.00',
              amount: '200.00',
            },
          ],
      subtotal: current ? '600.00' : '200.00',
      total: current ? '600.00' : '180.00',
      discount: current
        ? null
        : { type: 'PERCENT', value: '10.00', amount: '20.00' },
      terms: current ? sent.terms : 'Condiciones originales.',
      notes: current ? null : 'Observación registrada al emitir.',
    },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('desde la ficha identifica la cotización aceptada y abre la copia anterior en solo lectura', async () => {
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + api]: () => json(200, accepted),
    ['GET ' + versionsApi]: () => json(200, list),
    ['GET ' + versionsApi + '/2']: () => json(200, snapshot(2)),
    ['GET ' + versionsApi + '/1']: () => json(200, snapshot(1)),
  });
  const router = renderAt(details);
  expect(await screen.findByText('Versión aceptada 2')).toBeVisible();
  expect(
    screen.getByText('Versión vigente', { exact: false }),
  ).toHaveTextContent('2');
  expect(
    screen.getByText('Fecha de aceptación').nextElementSibling,
  ).toHaveTextContent('12/12/2026');
  expect(screen.getByText('20/12/2099')).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Emitir nueva versión' }),
  ).toBeNull();

  fireEvent.click(screen.getByRole('link', { name: 'Ver versiones' }));
  expect(
    await screen.findByRole('heading', { name: 'Detalle de la versión 2' }),
  ).toBeVisible();
  const entries = within(
    screen.getByRole('list', { name: 'Versiones emitidas' }),
  );
  expect(entries.getByRole('link', { name: /Versión 2/ })).toHaveTextContent(
    'VigenteAceptada',
  );
  fireEvent.click(entries.getByRole('link', { name: /Versión 1/ }));
  const historical = await screen.findByRole('region', {
    name: 'Detalle de la versión 1',
  });
  expect(historical).toHaveTextContent('Destinataria original');
  expect(historical).toHaveTextContent('Filtro original');
  expect(historical).toHaveTextContent('Condiciones originales.');
  expect(historical).toHaveTextContent('10/11/2026');
  expect(historical).toHaveTextContent('$ 180,00');
  expect(historical).not.toHaveTextContent('Fecha de aceptación');
  expect(within(historical).queryByRole('textbox')).toBeNull();
  expect(calls(mock, 'GET ' + versionsApi + '/1')).toHaveLength(1);
  expect(router.state.location.pathname).toBe(versions + '/1');
});

test('reintenta la lectura y descarga el PDF del historial con su propio folio y versión', async () => {
  let fail = true;
  const anchor = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('presupuesto-PRE-0088-v1.pdf');
    });
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:historical-pdf');
      static revokeObjectURL = vi.fn();
    },
  );
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + api]: () => json(200, accepted),
    ['GET ' + versionsApi]: () => json(200, list),
    ['GET ' + versionsApi + '/1']: () => {
      if (!fail) return json(200, snapshot(1));
      fail = false;
      return json(503, { message: 'Servicio temporalmente no disponible.' });
    },
    ['GET ' + versionsApi + '/1/pdf']: () =>
      new Response('%PDF-1.7', {
        headers: { 'Content-Type': 'application/pdf' },
      }),
  });
  renderAt(versions + '/1');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos cargar la versión 1.',
  );
  expect(
    screen.getByRole('list', { name: 'Versiones emitidas' }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  const historical = await screen.findByRole('region', {
    name: 'Detalle de la versión 1',
  });
  fireEvent.click(
    within(historical).getByRole('button', { name: 'Descargar PDF' }),
  );
  await waitFor(() => expect(anchor).toHaveBeenCalledOnce());
  expect(calls(mock, 'GET ' + versionsApi + '/1/pdf')).toHaveLength(1);
  expect(calls(mock, 'GET ' + api + '/pdf')).toHaveLength(0);
});

test('emite una revisión de un presupuesto vencido con la cabecera y todos los conceptos en una sola operación', async () => {
  const expired = { ...sent, validUntil: '2020-12-20' };
  let current = expired;
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + api]: () => json(200, current),
    ['POST ' + versionsApi]: (body) => {
      const payload = body as {
        validUntil: string;
        items: Array<{ description: string }>;
      };
      current = {
        ...expired,
        version: 3,
        validUntil: payload.validUntil,
        items: [{ ...item, description: payload.items[0].description }],
      };
      return json(201, current);
    },
  });
  const router = renderAt(details);
  fireEvent.click(
    await screen.findByRole('link', { name: 'Emitir nueva versión' }),
  );
  expect(
    await screen.findByRole('heading', {
      name: 'Nueva versión del presupuesto',
    }),
  ).toBeVisible();
  fireEvent.change(screen.getByLabelText('Vigencia'), {
    target: { value: '2099-12-22' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Editar Filtro nuevo/ }));
  const itemDialog = within(
    await screen.findByRole('dialog', { name: 'Editar concepto' }),
  );
  fireEvent.change(itemDialog.getByLabelText('Descripción'), {
    target: { value: 'Filtro revisado' },
  });
  fireEvent.click(itemDialog.getByRole('button', { name: 'Guardar concepto' }));
  fireEvent.click(screen.getByRole('button', { name: 'Emitir nueva versión' }));
  expect(await screen.findByText('Versión 3 emitida.')).toBeVisible();
  expect(screen.getByText('22/12/2099')).toBeVisible();
  expect(router.state.location.pathname).toBe(details);
  const request = calls(mock, 'POST ' + versionsApi);
  expect(request).toEqual([
    {
      contact: recipient,
      vehicleDescription: 'Fiat Cronos',
      validUntil: '2099-12-22',
      terms: sent.terms,
      notes: null,
      discount: null,
      version: 2,
      items: [
        {
          type: 'PART',
          description: 'Filtro revisado',
          quantity: '2',
          unitPrice: '300.00',
          code: 'FL-50',
        },
      ],
    },
  ]);
  expect(calls(mock, 'PUT ' + api)).toHaveLength(0);
  expect(calls(mock, 'PUT ' + api + '/items/' + item.id)).toHaveLength(0);
});

test('un conflicto de versión mantiene los datos de la revisión e indica volver a la emisión vigente', async () => {
  mockApi({
    'GET /api/auth/me': session,
    ['GET ' + api]: () => json(200, sent),
    ['POST ' + versionsApi]: () =>
      json(409, {
        code: 'ESTIMATE_VERSION_MISMATCH',
        message: 'La versión vigente es otra.',
      }),
  });
  renderAt(details + '/revisar');
  await screen.findByRole('heading', { name: 'Nueva versión del presupuesto' });
  fireEvent.change(screen.getByLabelText('Vigencia'), {
    target: { value: '2099-12-26' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Emitir nueva versión' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'La versión vigente cambió.',
  );
  expect(screen.getByLabelText('Vigencia')).toHaveValue('2099-12-26');
  expect(
    screen.getByRole('button', { name: /Editar Filtro nuevo/ }),
  ).toBeVisible();
});

test('actualiza la vigencia de un borrador sin crear una versión emitida', async () => {
  let current: Estimate = {
    ...sent,
    status: 'DRAFT',
    version: null,
    sentAt: null,
  };
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + api]: () => json(200, current),
    ['PUT ' + api]: (body) => {
      current = {
        ...current,
        validUntil: (body as { validUntil: string }).validUntil,
      };
      return json(200, current);
    },
  });
  renderAt(details + '/editar');
  await screen.findByRole('heading', { name: 'Editar presupuesto' });
  fireEvent.change(screen.getByLabelText('Vigencia'), {
    target: { value: '2099-12-24' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
  expect(await screen.findByText('24/12/2099')).toBeVisible();
  expect(calls(mock, 'PUT ' + api)[0]).toMatchObject({
    validUntil: '2099-12-24',
  });
  expect(calls(mock, 'POST ' + versionsApi)).toHaveLength(0);
});

test('una cotización aceptada queda en solo lectura al abrir la ruta de revisión directamente', async () => {
  const mock = mockApi({
    'GET /api/auth/me': session,
    ['GET ' + api]: () => json(200, accepted),
  });
  renderAt(details + '/revisar');
  expect(
    await screen.findByText(
      'Solo se puede emitir una nueva versión de un presupuesto enviado.',
    ),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Emitir nueva versión' }),
  ).toBeNull();
  expect(calls(mock, 'POST ' + versionsApi)).toHaveLength(0);
});
