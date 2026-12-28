const assert = require('node:assert/strict');
const { test } = require('node:test');
const sharp = require('sharp');
const testEnv = require('./test-env.cjs');
const { loadConfig } = require('../dist/config/app-config');
const {
  normalizePhoto,
  straighten,
} = require('../dist/modules/purchases/invoice-image');
const {
  closes,
  parseInvoice,
} = require('../dist/modules/purchases/invoice-reading');
const {
  InvoiceReaderService,
  ReaderUnavailableError,
} = require('../dist/modules/purchases/invoice-reader.service');

const ACCOUNT = 'a'.repeat(32);
const today = new Date('2026-12-23T12:00:00Z');
const line = {
  code: 'pf-123',
  description: 'PAST. FRENO',
  quantity: '4',
  unitCost: '61200.00',
  discountPercent: '0',
  subtotal: '244800.00',
};
const answer = (more = {}) =>
  JSON.stringify({
    type: 'A',
    supplier: 'Distribuidora Ficticia S.A.',
    cuit: '30-71234567-1',
    number: '3-12345',
    date: '2026-12-18',
    lines: [line],
    vat: '51408.00',
    perceptions: null,
    total: '296208.00',
    ...more,
  });
const parse = (content, ownTaxId = null) =>
  parseInvoice(content, { ownTaxId, today });

test('lectura: normaliza la factura y tolera texto alrededor del JSON', () => {
  const invoice = parse('```json\n' + answer() + '\n```');
  assert.equal(invoice.documentType, 'INVOICE_A');
  assert.equal(invoice.documentNumber, '00003-00012345');
  assert.equal(invoice.supplierTaxId, '30712345671');
  assert.equal(invoice.issuedOn, '2026-12-18');
  assert.equal(invoice.total, '296208.00');
  assert.equal(invoice.perceptions, null);
  assert.equal(invoice.lines[0].code, 'PF-123');
  assert.equal(closes(invoice.lines[0]), true);
});

test('lectura: lo dudoso queda vacío, nunca inventado', () => {
  const invoice = parse(
    answer({
      cuit: '30-71234567-9',
      date: '2026-02-31',
      total: 'ilegible',
      lines: [
        { ...line, quantity: null, unitCost: null },
        { ...line, unitCost: '-5' },
        { description: null, code: null },
        'renglón roto',
        { description: 'FLETE', quantity: null, unitCost: '5.000,50' },
      ],
    }),
  );
  assert.equal(invoice.supplierTaxId, null);
  assert.equal(invoice.issuedOn, null);
  assert.equal(invoice.total, null);
  assert.equal(invoice.lines.length, 3);
  const [blank, negative, freight] = invoice.lines;
  assert.equal(blank.quantity.toFixed(), '0');
  assert.equal(blank.unitCost, null);
  // El costo negativo se descarta y se deduce del subtotal impreso.
  assert.equal(negative.unitCost.toFixed(), '61200');
  assert.equal(freight.ignored, true);
  assert.equal(freight.quantity.toFixed(), '1');
  assert.equal(freight.unitCost.toFixed(), '5000.5');
  assert.equal(parse(answer({ date: '2027-05-01' })).issuedOn, null);
});

test('lectura: la mano de obra no suma stock y «no aplica» no es un código', () => {
  const { lines } = parse(
    answer({
      lines: [
        { ...line, description: 'MANO DE OBRA', code: 'No aplica' },
        { ...line, code: 'S/C' },
        { ...line, code: 'N-A20' },
      ],
    }),
  );
  assert.deepEqual(
    lines.map(({ code, ignored }) => [code, ignored]),
    [
      [null, true],
      [null, false],
      ['N-A20', false],
    ],
  );
});

test('lectura: el punto de miles de un importe no es un decimal', () => {
  const invoice = parse(
    answer({
      total: '1.250.000',
      lines: [
        { ...line, quantity: '10', unitCost: '40.000', subtotal: '400.000' },
        { ...line, quantity: '1.500', unitCost: '12.5', subtotal: null },
        { ...line, quantity: '1', unitCost: '0.125', subtotal: null },
      ],
    }),
  );
  const [grouped, fraction, small] = invoice.lines;
  assert.equal(invoice.total, '1250000.00');
  assert.equal(grouped.unitCost.toFixed(), '40000');
  assert.equal(grouped.printedSubtotal.toFixed(), '400000');
  assert.equal(closes(grouped), true);
  // La cantidad sí admite tres decimales: litros o metros.
  assert.equal(fraction.quantity.toFixed(), '1.5');
  assert.equal(fraction.unitCost.toFixed(), '12.5');
  assert.equal(small.unitCost.toFixed(), '0.125');
});

test('lectura: marca el renglón cuyos importes no cierran', () => {
  const [wrong] = parse(answer({ lines: [{ ...line, quantity: '6' }] })).lines;
  assert.equal(closes(wrong), false);
});

test('lectura: no confunde al taller con el proveedor', () => {
  const invoice = parse(answer(), '30712345671');
  assert.equal(invoice.supplierName, null);
  assert.equal(invoice.supplierTaxId, null);
});

test('lectura: rechaza notas de crédito y respuestas sin renglones', () => {
  const failure = (value) => (error) => error.failure === value;
  assert.throws(() => parse(answer({ type: 'NC' })), failure('CREDIT_NOTE'));
  assert.throws(
    () => parse(answer({ type: 'Nota de crédito A' })),
    failure('CREDIT_NOTE'),
  );
  assert.throws(() => parse(answer({ lines: [] })), failure('UNREADABLE'));
  assert.throws(() => parse('{"type":"A","lines":['), failure('UNREADABLE'));
  assert.throws(() => parse('No veo una factura'), failure('UNREADABLE'));
});

test('foto: la reduce, le quita los metadatos y rechaza lo que no es imagen', async () => {
  const photo = await sharp({
    create: { width: 3000, height: 1000, channels: 3, background: 'white' },
  })
    .withExif({ IFD0: { Artist: 'Persona Ficticia' } })
    .jpeg()
    .toBuffer();
  assert.ok((await sharp(photo).metadata()).exif);
  const saved = await sharp(await normalizePhoto(photo)).metadata();
  assert.equal(saved.format, 'jpeg');
  assert.equal(saved.width, 2000);
  assert.equal(saved.exif, undefined);
  assert.equal(await normalizePhoto(Buffer.from('%PDF-1.7')), null);
  assert.equal(await normalizePhoto(photo.subarray(0, 40)), null);
  // Sin texto no hay nada que enderezar.
  const plain = await normalizePhoto(photo);
  assert.equal(await straighten(plain), plain);
});

test('configuración: la lectura es opcional y necesita una cuenta', () => {
  assert.equal(loadConfig(testEnv).invoiceReader, undefined);
  assert.throws(
    () => loadConfig({ ...testEnv, CLOUDFLARE_AI_TOKEN: 'token-ficticio' }),
    (error) =>
      /CLOUDFLARE_AI_TOKEN/.test(error.message) &&
      !error.message.includes('token-ficticio'),
  );
  assert.deepEqual(
    loadConfig({
      ...testEnv,
      CLOUDFLARE_AI_TOKEN: 'token-ficticio',
      CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
    }).invoiceReader,
    { accountId: ACCOUNT, token: 'token-ficticio' },
  );
});

test('proveedor: informa el consumo y oculta el detalle de sus errores', async (t) => {
  const reader = new InvoiceReaderService({
    invoiceReader: { accountId: ACCOUNT, token: 'token-ficticio' },
  });
  const respond = (response) =>
    t.mock.method(globalThis, 'fetch', async () => response);
  const signal = new AbortController().signal;
  const image = Buffer.from('imagen');

  const ok = respond(
    Response.json({
      choices: [{ message: { content: '{}' } }],
      usage: { prompt_tokens: 2678, completion_tokens: 2257 },
    }),
  );
  assert.deepEqual(await reader.read(image, signal), {
    content: '{}',
    neurons: 200,
  });
  const [url, init] = ok.mock.calls[0].arguments;
  assert.ok(url.includes(`/accounts/${ACCOUNT}/ai/`));
  assert.equal(JSON.parse(init.body).temperature, 0);

  respond(new Response('detalle interno', { status: 429 }));
  await assert.rejects(
    reader.read(image, signal),
    (error) =>
      error instanceof ReaderUnavailableError &&
      !String(error).includes('detalle interno'),
  );
  respond(Response.json({ choices: [] }));
  await assert.rejects(reader.read(image, signal), ReaderUnavailableError);
  assert.equal(new InvoiceReaderService({}).isConfigured, false);
});
