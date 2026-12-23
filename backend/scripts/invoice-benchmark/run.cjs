// Compara modelos que leen facturas de compra. Uso y métricas: docs/operacion/prueba-lectura-facturas.md
const { existsSync, realpathSync } = require('node:fs');
const { mkdir, readFile, readdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { parseArgs } = require('node:util');
const sharp = require('sharp');
const { createSamples } = require('./samples.cjs');
const { deskew } = require('./deskew.cjs');
const { MODELS, credentials, readInvoice } = require('./providers.cjs');
const {
  invoiceAddsUp,
  lineAddsUp,
  parseReading,
  score,
} = require('./scoring.cjs');

const ROOT = path.resolve(__dirname, '../../..');
const READS_PER_MODEL = 4;
const IMAGE = /\.(jpe?g|png|webp)$/i;

function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return (
    !relative ||
    (relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}

function selectModels(names, env, real) {
  const selected = names ?? Object.keys(MODELS);
  const unknown = selected.filter((name) => !Object.hasOwn(MODELS, name));
  if (unknown.length)
    throw new Error(
      `Modelo desconocido: ${unknown.join(', ')}. Opciones: ${Object.keys(MODELS).join(', ')}.`,
    );
  const blocked = selected.filter(
    (name) => real && MODELS[name].fictitiousOnly,
  );
  if (names && blocked.length)
    throw new Error(
      `${blocked.join(', ')} solo se puede usar con facturas ficticias: el proveedor puede usar lo enviado.`,
    );
  const allowed = selected.filter((name) => !blocked.includes(name));
  return {
    ready: allowed.filter((name) => credentials(MODELS[name].provider, env)),
    withoutKey: allowed.filter(
      (name) => !credentials(MODELS[name].provider, env),
    ),
  };
}

async function loadFolder(folder) {
  const directory = realpathSync(path.resolve(folder));
  if (isInside(realpathSync(ROOT), directory))
    throw new Error(
      'Las facturas reales tienen que estar fuera del repositorio.',
    );
  const files = (await readdir(directory)).sort();
  const skipped = files.filter((file) => /\.(pdf|heic|heif)$/i.test(file));
  const samples = [];
  for (const file of files.filter((name) => IMAGE.test(name))) {
    const answer = path.join(directory, `${path.parse(file).name}.json`);
    let expected = null;
    if (existsSync(answer)) {
      expected = JSON.parse(await readFile(answer, 'utf8'));
      if (!Array.isArray(expected.lines))
        throw new Error(`${path.basename(answer)} no trae la lista "lines".`);
    }
    samples.push({
      name: file,
      image: await readFile(path.join(directory, file)),
      expected,
    });
  }
  return { directory, samples, skipped };
}

const prepare = async (image) =>
  sharp(await deskew(image))
    .resize({
      width: 2000,
      height: 2000,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 88 })
    .toBuffer();

const percent = (part, total) =>
  total ? `${((part / total) * 100).toFixed(1)}%` : '—';

function summarize(results) {
  return [...new Set(results.map(({ model }) => model))].map((model) => {
    const rows = results.filter((row) => row.model === model);
    const answered = rows.filter((row) => !row.error);
    // Una lectura fallida cuenta como cero renglones correctos.
    const graded = rows.filter((row) => row.expectedLines !== null);
    const sum = (pick) =>
      graded.reduce(
        (total, row) => total + (row.score ? pick(row.score) : 0),
        0,
      );
    const lines = graded.reduce((total, row) => total + row.expectedLines, 0);
    const headers = sum(
      ({ header }) => Object.values(header).filter(Boolean).length,
    );
    const costs = answered
      .map((row) => row.cost)
      .filter((cost) => cost !== null);
    return {
      Modelo: model,
      'Renglones correctos': percent(
        sum((s) => s.correct),
        lines,
      ),
      Códigos: percent(
        sum((s) => s.fields.code),
        lines,
      ),
      Cantidades: percent(
        sum((s) => s.fields.quantity),
        lines,
      ),
      Costos: percent(
        sum((s) => s.fields.unitCost),
        lines,
      ),
      Encabezado: percent(headers, graded.length * 4),
      'La suma no cierra': answered.filter((row) => row.addsUp === false)
        .length,
      'Errores sin aviso': sum((s) => s.silentErrors),
      Omitidos: sum((s) => s.missing),
      Inventados: sum((s) => s.invented),
      Fallas: rows.length - answered.length,
      'Seg. prom.': answered.length
        ? (
            answered.reduce((total, row) => total + row.seconds, 0) /
            answered.length
          ).toFixed(1)
        : '—',
      'USD c/1000': costs.length
        ? ((costs.reduce((a, b) => a + b, 0) / costs.length) * 1000).toFixed(2)
        : '—',
    };
  });
}

function toMarkdown(summary, results, real) {
  const columns = Object.keys(summary[0]);
  const row = (cells) => `| ${cells.join(' | ')} |`;
  return [
    '# Lectura de facturas: comparación de modelos',
    '',
    real
      ? 'Facturas reales: no compartir ni subir al repositorio.'
      : 'Facturas ficticias.',
    '',
    row(columns),
    row(columns.map(() => '---')),
    ...summary.map((item) => row(columns.map((column) => item[column]))),
    '',
    '## Por factura',
    '',
    row(['Modelo', 'Factura', 'Resultado']),
    row(['---', '---', '---']),
    ...results.map((item) =>
      row([
        item.model,
        item.sample,
        item.error
          ? `Falla: ${item.error.replace(/[|\r\n]+/g, ' ')}`
          : item.score
            ? `${item.score.correct}/${item.score.lines} renglones`
            : `${item.reading.lines.length} renglones leídos, ${item.suspicious} no cierran. Sin respuesta de referencia.`,
      ]),
    ),
    '',
  ].join('\n');
}

async function readSample({ sample, image, model, options, log }) {
  const result = {
    model,
    sample: sample.name,
    expectedLines: sample.expected?.lines.length ?? null,
  };
  let content;
  try {
    const answer = await readInvoice(MODELS[model], image, options);
    ({ content } = answer);
    Object.assign(result, {
      seconds: answer.seconds,
      input: answer.input,
      output: answer.output,
      cost: answer.cost,
    });
    result.reading = parseReading(content);
    result.suspicious = result.reading.lines.filter(
      (item) => !lineAddsUp(item),
    ).length;
    result.addsUp = invoiceAddsUp(result.reading);
    if (sample.expected) result.score = score(sample.expected, result.reading);
  } catch (error) {
    result.error = error.message;
    if (content) result.content = content;
  }
  const outcome = result.error
    ? `falla (${result.error})`
    : result.score
      ? `${result.score.correct}/${result.score.lines} renglones`
      : `${result.reading.lines.length} renglones leídos`;
  const warning = result.addsUp === false ? ' · la suma no cierra' : '';
  log(`${sample.name} · ${model}: ${outcome}${warning}`);
  return result;
}

/** Los modelos avanzan en paralelo, con pocas lecturas a la vez en cada uno para no agotar sus límites. */
async function benchmark({ samples, models, log, ...options }) {
  const images = [];
  for (const sample of samples) images.push(await prepare(sample.image));
  const byModel = await Promise.all(
    models.map(async (model) => {
      const results = [];
      let next = 0;
      const worker = async () => {
        while (next < samples.length) {
          const index = next++;
          results[index] = await readSample({
            sample: samples[index],
            image: images[index],
            model,
            options,
            log,
          });
        }
      };
      await Promise.all(Array.from({ length: READS_PER_MODEL }, worker));
      return results;
    }),
  );
  return byModel.flat();
}

async function main() {
  const { values } = parseArgs({
    // pnpm puede reenviar el separador «--».
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    options: {
      dir: { type: 'string' },
      models: { type: 'string' },
      limit: { type: 'string' },
      only: { type: 'string' },
      'dry-run': { type: 'boolean' },
    },
  });
  const limit = values.limit === undefined ? Infinity : Number(values.limit);
  if (values.limit !== undefined && !(Number.isInteger(limit) && limit > 0))
    throw new Error('--limit tiene que ser un entero mayor que cero.');
  const envFile = path.join(ROOT, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const real = values.dir !== undefined;
  const { ready, withoutKey } = selectModels(
    values.models?.split(',').map((name) => name.trim()),
    process.env,
    real,
  );
  let samples;
  let output;
  if (real) {
    const folder = await loadFolder(values.dir);
    samples = folder.samples;
    output = path.join(folder.directory, 'resultados');
    if (folder.skipped.length)
      console.log(
        `Se omiten ${folder.skipped.length} archivos PDF o HEIC: pasalos a JPG o PNG.`,
      );
  } else {
    samples = await createSamples();
    output = path.join(ROOT, 'tmp', 'lectura-facturas');
    await mkdir(output, { recursive: true });
    for (const sample of samples)
      await writeFile(
        path.join(output, `${sample.name}.${sample.extension}`),
        sample.image,
      );
  }
  samples = samples
    .filter(({ name }) => name.includes(values.only ?? ''))
    .slice(0, limit);
  if (!samples.length) throw new Error('No hay imágenes para leer.');
  if (withoutKey.length)
    console.log(`Sin credenciales, se omiten: ${withoutKey.join(', ')}.`);
  console.log(
    `${samples.length} facturas ${real ? 'REALES' : 'ficticias'} × ${ready.length} modelos = ${samples.length * ready.length} lecturas.`,
  );
  if (values['dry-run']) {
    console.log('Simulación: no se envió nada.');
    return;
  }
  if (!ready.length)
    throw new Error(
      'Falta configurar CLOUDFLARE_AI_TOKEN u OPENROUTER_API_KEY en .env.',
    );

  const results = await benchmark({
    samples,
    models: ready,
    env: process.env,
    real,
    log: console.log,
  });
  const summary = summarize(results);
  await mkdir(output, { recursive: true });
  await writeFile(
    path.join(output, 'resultados.json'),
    JSON.stringify(results, null, 2),
  );
  await writeFile(
    path.join(output, 'resumen.md'),
    toMarkdown(summary, results, real),
  );
  console.table(summary);
  console.log(`Detalle en ${output}`);
  if (results.every((result) => result.error)) process.exitCode = 1;
}

if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });

module.exports = { benchmark, loadFolder, selectModels, summarize, toMarkdown };
