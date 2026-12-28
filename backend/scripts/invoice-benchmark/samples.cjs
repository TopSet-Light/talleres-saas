// Facturas inventadas para comparar modelos. Nombres, CUIT y números son ficticios.
const sharp = require('sharp');

const WIDTH = 1240;
const HEIGHT = 1754;

const cents = (value) => Math.round(value * 100 + Number.EPSILON) / 100;

function line(code, description, quantity, unitCost, discountPercent = 0) {
  return {
    code,
    description,
    quantity,
    unitCost,
    discountPercent,
    subtotal: cents(quantity * unitCost * (1 - discountPercent / 100)),
  };
}

function invoice(name, header, lines, perceptionPercent = 0) {
  const net = cents(lines.reduce((sum, item) => sum + item.subtotal, 0));
  const vat = header.type === 'A' ? cents(net * 0.21) : 0;
  const perceptions = cents((net * perceptionPercent) / 100);
  return {
    name,
    ...header,
    lines,
    net,
    vat,
    perceptions,
    total: cents(net + vat + perceptions),
  };
}

const parts = [
  ['PF-123', 'PAST. FRENO DEL. RANGER'],
  ['FA-712', 'FILTRO ACEITE 5W30 W712'],
  ['BU-IR22', 'BUJIA IRIDIO IKH20'],
  ['KD-0091', 'KIT DISTRIBUCION 1.6 16V'],
  ['LH4-12', 'LAMPARA H4 12V 60/55W'],
  ['AM-889', 'AMORTIGUADOR DELANTERO'],
  ['0B8I-17', 'RETEN CIGÜEÑAL 80X100X10'],
  ['FC-1108', 'FILTRO COMBUSTIBLE DIESEL'],
];

const invoices = [
  invoice(
    'a-simple',
    {
      type: 'A',
      supplier: 'REPUESTOS FICTICIOS SUR S.A.',
      cuit: '30-11111111-1',
      number: '0003-00012345',
      date: '2026-12-18',
    },
    [
      line('PF-123', 'PAST. FRENO DEL. RANGER', 4, 98000),
      line('FA-712', 'FILTRO ACEITE 5W30 W712', 6, 9800),
      line('LD4-500', 'LIQ. FRENOS DOT4 X 500ML', 4, 6900),
      line('LH4-12', 'LAMPARA H4 12V 60/55W', 10, 4100),
    ],
  ),
  invoice(
    'a-descuentos-percepcion',
    {
      type: 'A',
      supplier: 'AUTOPARTES INVENTADAS S.R.L.',
      cuit: '30-22222222-2',
      number: '0012-00087001',
      date: '2026-12-11',
    },
    [
      line('BU-IR22', 'BUJIA IRIDIO IKH20', 8, 13450.5, 10),
      line('KD-0091', 'KIT DISTRIBUCION 1.6 16V', 1, 118300, 15),
      line('AM-889', 'AMORTIGUADOR DELANTERO', 2, 141275.75),
      line('ML-15W40', 'ACEITE 15W40 SUELTO X LITRO', 12.5, 7320.4, 5),
      line('0B8I-17', 'RETEN CIGÜEÑAL 80X100X10', 3, 8118.18),
    ],
    3,
  ),
  invoice(
    'b-iva-incluido',
    {
      type: 'B',
      supplier: 'LUBRICENTRO DE PRUEBA',
      cuit: '20-33333333-3',
      number: '0001-00004410',
      date: '2026-12-15',
    },
    [
      line('7791234567898', 'ACEITE SINTETICO 5W30 4L', 3, 68999.99),
      line('W712', 'FILTRO ACEITE', 3, 11858),
      line('WD-40', 'LUBRICANTE AEROSOL 311G', 2, 12750),
    ],
  ),
  invoice(
    'a-larga',
    {
      type: 'A',
      supplier: 'DISTRIBUIDORA EJEMPLO S.A.',
      cuit: '30-44444444-4',
      number: '0105-00230187',
      date: '2026-12-09',
    },
    Array.from({ length: 24 }, (_, index) => {
      const [code, description] = parts[index % parts.length];
      return line(
        `${code}/${index + 10}`,
        `${description} MOD ${index + 1}`,
        (index % 7) + 1,
        1830.35 + index * 4717.9,
      );
    }),
  ),
];

const money = (value) =>
  value.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const escape = (value) =>
  String(value).replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char],
  );

function svg(data) {
  const text = (x, y, value, size = 20, extra = '') =>
    `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${escape(value)}</text>`;
  const right = 'text-anchor="end"';
  const bold = 'font-weight="bold"';
  const [year, month, day] = data.date.split('-');
  const out = [
    text(60, 90, data.supplier, 30, bold),
    text(60, 130, `CUIT: ${data.cuit}`),
    `<rect x="585" y="50" width="70" height="80" fill="none" stroke="#000" stroke-width="2"/>`,
    text(620, 108, data.type, 52, 'text-anchor="middle"'),
    text(1180, 90, `FACTURA N° ${data.number}`, 26, `${right} ${bold}`),
    text(1180, 130, `Fecha: ${day}/${month}/${year}`, 20, right),
    text(60, 200, 'Señores: TALLER DE PRUEBA    CUIT: 20-55555555-5'),
    `<rect x="50" y="235" width="1140" height="40" fill="#ddd"/>`,
    text(60, 262, 'CODIGO', 17, bold),
    text(250, 262, 'DESCRIPCION', 17, bold),
    text(740, 262, 'CANT.', 17, `${right} ${bold}`),
    text(920, 262, 'P. UNIT.', 17, `${right} ${bold}`),
    text(1000, 262, '% DTO', 17, `${right} ${bold}`),
    text(1180, 262, 'SUBTOTAL', 17, `${right} ${bold}`),
  ];
  data.lines.forEach((item, index) => {
    const y = 315 + index * 42;
    out.push(
      text(60, y, item.code, 18),
      text(250, y, item.description, 18),
      text(740, y, item.quantity.toLocaleString('es-AR'), 18, right),
      text(920, y, money(item.unitCost), 18, right),
      text(
        1000,
        y,
        item.discountPercent ? money(item.discountPercent) : '',
        18,
        right,
      ),
      text(1180, y, money(item.subtotal), 18, right),
    );
  });
  const totals =
    data.type === 'A'
      ? [
          ['Neto gravado', data.net],
          ['IVA 21%', data.vat],
          ...(data.perceptions ? [['Percep. IIBB 3%', data.perceptions]] : []),
          ['TOTAL', data.total],
        ]
      : [['TOTAL', data.total]];
  totals.forEach(([label, value], index) => {
    const y = 1450 + index * 40;
    out.push(
      text(950, y, label, 22, `${right} ${bold}`),
      text(1180, y, money(value), 22, `${right} ${bold}`),
    );
  });
  out.push(
    text(60, 1700, 'MUESTRA FICTICIA - SIN VALIDEZ FISCAL', 24, 'fill="#777"'),
  );
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${out.join('')}</svg>`,
  );
}

/** Imita una foto de celular: inclinada, algo borrosa, con poca luz, sombra y compresión. */
async function photo(clean) {
  const tilted = await sharp(clean)
    .rotate(3.5, { background: '#6b5a48' })
    .toBuffer({ resolveWithObject: true });
  const { width, height } = tilted.info;
  const shadow = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0.3" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.5"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/></svg>`,
  );
  return sharp(tilted.data)
    .composite([{ input: shadow }])
    .blur(1.1)
    .modulate({ brightness: 0.85 })
    .jpeg({ quality: 55 })
    .toBuffer();
}

async function createSamples() {
  const samples = [];
  for (const { name, ...expected } of invoices) {
    const clean = await sharp(svg(expected)).png().toBuffer();
    samples.push(
      { name: `${name}-limpia`, extension: 'png', image: clean, expected },
      {
        name: `${name}-foto`,
        extension: 'jpg',
        image: await photo(clean),
        expected,
      },
    );
  }
  return samples;
}

module.exports = { createSamples };
