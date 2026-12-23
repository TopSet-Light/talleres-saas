const assert = require('node:assert/strict');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  benchmark,
  loadFolder,
  selectModels,
  summarize,
  toMarkdown,
} = require('../scripts/invoice-benchmark/run.cjs');
const sharp = require('sharp');
const {
  deskew,
  measureSkew,
} = require('../scripts/invoice-benchmark/deskew.cjs');
const { createSamples } = require('../scripts/invoice-benchmark/samples.cjs');
const {
  invoiceAddsUp,
  parseReading,
  score,
  toNumber,
} = require('../scripts/invoice-benchmark/scoring.cjs');

const env = {
  CLOUDFLARE_ACCOUNT_ID: 'cuenta',
  CLOUDFLARE_AI_TOKEN: 'token-cf',
  OPENROUTER_API_KEY: 'token-or',
};
const invoice = () => ({
  cuit: '30-11111111-1',
  number: '0001-00000002',
  date: '2026-12-18',
  total: 363,
  lines: [
    {
      code: 'A-1',
      description: 'UNO',
      quantity: 2,
      unitCost: 100,
      subtotal: 200,
    },
    {
      code: 'B-2',
      description: 'DOS',
      quantity: 1,
      unitCost: 100,
      subtotal: 100,
    },
  ],
});
const reply = (content) =>
  Response.json({
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 1000, completion_tokens: 1000 },
  });

test('interpreta importes con formato argentino y decimal', () => {
  assert.equal(toNumber('$ 1.234.567,89'), 1234567.89);
  assert.equal(toNumber('98000.50'), 98000.5);
  assert.equal(toNumber('1.234.567'), 1234567);
  assert.equal(toNumber('abc'), null);
  assert.equal(toNumber(null), null);
});

test('extrae el JSON aunque venga envuelto y rechaza respuestas cortadas', () => {
  assert.equal(
    parseReading('Listo:\n```json\n{"lines":[]}\n```').lines.length,
    0,
  );
  assert.throws(() => parseReading('{"lines":[{"code":"A"}'), /inválido/);
  assert.throws(() => parseReading('no se lee'), /no trae JSON/);
});

test('puntúa una lectura exacta aunque cambie el orden', () => {
  const reading = invoice();
  reading.lines.reverse();
  const result = score(invoice(), reading);
  assert.equal(result.correct, 2);
  assert.equal(result.missing + result.invented + result.silentErrors, 0);
  assert.ok(Object.values(result.header).every(Boolean));
});

test('distingue errores sin aviso, omitidos e inventados', () => {
  const silent = invoice();
  silent.lines[0].code = 'A-7';
  assert.equal(score(invoice(), silent).silentErrors, 1);

  const visible = invoice();
  visible.lines[0].quantity = 7;
  const flagged = score(invoice(), visible);
  assert.equal(flagged.correct, 1);
  assert.equal(flagged.silentErrors, 0);

  const changed = invoice();
  changed.lines[1] = {
    code: 'Z-9',
    description: 'OTRO',
    quantity: 5,
    unitCost: 7,
    subtotal: 35,
  };
  const result = score(invoice(), changed);
  assert.equal(result.missing, 1);
  assert.equal(result.invented, 1);
});

test('la suma de la factura delata renglones corridos o repetidos', () => {
  const reading = { ...invoice(), net: '300.00' };
  assert.equal(invoiceAddsUp(reading), true);
  reading.lines.push({ ...reading.lines[0] });
  assert.equal(invoiceAddsUp(reading), false);
  assert.equal(invoiceAddsUp({ lines: [] }), false);
});

test('endereza fotos inclinadas y no altera las derechas', async () => {
  const samples = await createSamples();
  for (const { name, image } of samples) {
    const tilt = name.endsWith('-foto') ? 3.5 : 0;
    const measured = await measureSkew(image);
    assert.ok(Math.abs(measured - tilt) <= 0.2, `${name}: ${measured}`);
  }
  for (const tilt of [-8, -2, 6]) {
    const tilted = await sharp(samples[0].image)
      .rotate(tilt, { background: '#6b5a48' })
      .toBuffer();
    const measured = await measureSkew(tilted);
    assert.ok(Math.abs(measured - tilt) <= 0.2, `${tilt}: ${measured}`);
    const remaining = await measureSkew(await deskew(tilted));
    assert.ok(Math.abs(remaining) <= 0.2, `${tilt} → ${remaining}`);
  }
});

test('las muestras ficticias son coherentes', async () => {
  const samples = await createSamples();
  assert.equal(samples.length, 8);
  for (const { expected } of samples) {
    const result = score(expected, structuredClone(expected));
    assert.equal(result.correct, expected.lines.length);
  }
});

test('las facturas reales no van a modelos gratis ni pueden estar en el repositorio', async () => {
  assert.throws(
    () => selectModels(['or-gemma-gratis'], env, true),
    /ficticias/,
  );
  assert.ok(
    !selectModels(undefined, env, true).ready.includes('or-gemma-gratis'),
  );
  assert.ok(
    selectModels(undefined, env, false).ready.includes('or-gemma-gratis'),
  );
  await assert.rejects(loadFolder(__dirname), /fuera del repositorio/);
});

test('lee la carpeta con sus respuestas y avisa los formatos omitidos', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'facturas-'));
  try {
    await writeFile(path.join(folder, 'uno.jpg'), 'imagen');
    await writeFile(path.join(folder, 'uno.json'), JSON.stringify(invoice()));
    await writeFile(path.join(folder, 'dos.png'), 'imagen');
    await writeFile(path.join(folder, 'tres.pdf'), 'pdf');
    const { samples, skipped } = await loadFolder(folder);
    assert.deepEqual(
      samples.map(({ name, expected }) => [name, Boolean(expected)]),
      [
        ['dos.png', false],
        ['uno.jpg', true],
      ],
    );
    assert.deepEqual(skipped, ['tres.pdf']);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('reintenta, exige privacidad con datos reales y cuenta las fallas', async () => {
  const [sample] = await createSamples();
  const calls = [];
  const request = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body });
    if (calls.length === 1) return new Response('ocupado', { status: 429 });
    return body.model.startsWith('@cf/')
      ? reply(JSON.stringify(sample.expected))
      : reply('no pude');
  };
  const results = await benchmark({
    samples: [sample],
    models: ['cf-mistral', 'or-gemma'],
    env,
    real: true,
    request,
    retryDelay: 0,
    log() {},
  });
  assert.equal(calls.length, 3);
  assert.ok(
    calls.some(({ url }) =>
      /accounts\/cuenta\/ai\/v1\/chat\/completions$/.test(url),
    ),
  );
  const routed = calls.find(({ url }) => url.includes('openrouter.ai'));
  assert.deepEqual(routed.body.provider, { data_collection: 'deny' });
  const [good, bad] = summarize(results);
  assert.equal(good['Renglones correctos'], '100.0%');
  assert.equal(good['USD c/1000'], '0.91');
  assert.equal(bad['Renglones correctos'], '0.0%');
  assert.equal(bad.Fallas, 1);
  assert.ok(!toMarkdown([good, bad], results, true).includes('token-'));
});
