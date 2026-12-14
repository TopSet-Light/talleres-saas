import {
  settingsFrom,
  inspectionLines,
  type Inspection,
} from '../work-orders/inspection';
import { join } from 'node:path';
import {
  Prisma,
  type FuelLevel,
  type PaymentMethod,
  type PaymentType,
} from '@prisma/client';
import PDFDocument from 'pdfkit';
import { formatTaxId, printable } from '../../common/pdf-text';
import { formatArs, formatQuantity } from '../estimates/estimate-money';

const zone = 'America/Argentina/Buenos_Aires';
const day = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: zone,
});
const timestamp = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: zone,
  hour12: false,
});
const integer = new Intl.NumberFormat('es-AR');
const fuel: Record<FuelLevel, string> = {
  EMPTY: 'Vacío',
  QUARTER: '¼',
  HALF: '½',
  THREE_QUARTERS: '¾',
  FULL: 'Lleno',
};

const margin = 36;
const ink = '#0f172a';
const muted = '#475569';
const panel = '#f6f8fa';
const line = '#e2e8f0';
const brand = '#1d4ed8';

type Payment = {
  id: string;
  amount: Prisma.Decimal;
  method: PaymentMethod;
  type: PaymentType;
  createdAt: Date;
};

type ReceiptPayment = Payment & {
  workOrder: {
    number: string;
    mileage: number;
    reportedIssue: string;
    diagnosis: string | null;
    inspections?: Inspection[];
    fuelLevel: FuelLevel | null;
    damages: string | null;
    belongings: string | null;
    customer: { name: string | null };
    vehicle: {
      brand: string | null;
      model: string | null;
      plate: string | null;
    };
    workshop: { name: string; orderSettings?: Prisma.JsonValue };
    settlement: {
      number: string;
      total: Prisma.Decimal;
      items: {
        description: string;
        quantity: Prisma.Decimal;
        unitPrice: Prisma.Decimal;
        amount: Prisma.Decimal;
      }[];
    } | null;
  };
};

/** Datos comerciales del taller (CFG-01 a CFG-03), los mismos que usan OT y presupuestos. */
export type ReceiptWorkshop = {
  name: string;
  taxId: string | null;
  address: string | null;
  locality: string | null;
  phone: string | null;
  email: string | null;
  footer: string | null;
  /** PNG listo para PDFKit; null si el taller no tiene logo o no se pudo leer. */
  logo: Buffer | null;
};

type ReceiptAdjustment = {
  type: 'REFUND' | 'CORRECTION';
  amount: Prisma.Decimal;
  createdAt: Date;
};

export function createPaymentReceipt(
  workshop: ReceiptWorkshop,
  payment: ReceiptPayment,
  payments: readonly Payment[],
  adjustments: readonly ReceiptAdjustment[],
) {
  const order = payment.workOrder;
  const settlement = payment.type === 'PAYMENT' ? order.settlement : null;
  const folio = settlement?.number ?? order.number;
  const totalPaid = [...payments, ...adjustments].reduce(
    (sum, movement) => sum.plus(movement.amount),
    new Prisma.Decimal(0),
  );
  const balance = settlement
    ? Prisma.Decimal.max(0, settlement.total.minus(totalPaid))
    : null;
  const credit = settlement
    ? Prisma.Decimal.max(0, totalPaid.minus(settlement.total))
    : null;
  const designation =
    payment.type === 'ADVANCE'
      ? 'ANTICIPO'
      : balance?.isZero()
        ? 'PAGO FINAL'
        : 'PAGO PARCIAL';
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 36, left: margin, right: margin, bottom: 78 },
    bufferPages: true,
    info: { Title: `Liquidación y cobro · ${folio}`, Creator: 'Tsgarage' },
  });
  for (const name of ['Regular', 'SemiBold', 'Bold']) {
    doc.registerFont(
      name,
      join(__dirname, '../../../assets/estimate-pdf', `Inter-${name}.ttf`),
    );
  }
  const chunks: Buffer[] = [];
  const encoded = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  const width = doc.page.width - margin * 2;
  const usableBottom = doc.page.height - 78;
  let y = 36;

  function text(
    value: string,
    x: number,
    top: number,
    size: number,
    opts: PDFKit.Mixins.TextOptions & { font?: string; color?: string } = {},
  ) {
    const { font = 'Regular', color = ink, ...options } = opts;
    doc
      .font(font)
      .fontSize(size)
      .fillColor(color)
      .text(printable(value), x, top, options);
  }

  function box(
    x: number,
    top: number,
    w: number,
    height: number,
    color = panel,
    radius = 6,
  ) {
    doc.roundedRect(x, top, w, height, radius).fill(color);
  }

  function divider(top: number, color = line, thickness = 1) {
    doc.rect(margin, top, width, thickness).fill(color);
  }

  const contact = [
    workshop.taxId && `CUIT ${formatTaxId(workshop.taxId)}`,
    [workshop.address, workshop.locality].filter(Boolean).join(', '),
    [workshop.phone, workshop.email].filter(Boolean).join(' · '),
  ]
    .filter(Boolean)
    .join('\n');

  function header(continued = false) {
    // El monograma con la inicial reemplaza al logo cuando el taller no tiene uno legible.
    let hasLogo = false;
    if (workshop.logo) {
      try {
        doc.image(workshop.logo, margin, 36, {
          fit: [28, 28],
          align: 'center',
          valign: 'center',
        });
        hasLogo = true;
      } catch {
        // Un logo ilegible no impide emitir el comprobante.
      }
    }
    if (!hasLogo) {
      box(margin, 36, 28, 28, ink, 5);
      text(
        Array.from(workshop.name.trim())[0]?.toUpperCase() ?? 'T',
        margin,
        42,
        14,
        { width: 28, align: 'center', font: 'Bold', color: '#ffffff' },
      );
    }
    text(workshop.name, 72, 36, 13, {
      width: 285,
      height: 17,
      ellipsis: true,
      font: 'Bold',
    });
    text('COMPROBANTE INTERNO', 72, 53, 9, {
      width: 285,
      color: muted,
      font: 'Bold',
      characterSpacing: 0.45,
    });
    let identityBottom = 64;
    if (contact) {
      text(contact, 72, 67, 8, { width: 285, color: muted });
      identityBottom = doc.y;
    }
    text(`COMPROBANTE · ${designation}`, margin, 35, 9, {
      width,
      align: 'right',
      font: 'Bold',
      color: muted,
      characterSpacing: 0.45,
    });
    text(folio, margin, 50, 13, { width, align: 'right', font: 'Bold' });
    // Sin datos de contacto la línea queda en 78, como antes de CFG-03.
    const rule = Math.max(78, identityBottom + 12);
    divider(rule, brand, 2);
    text('Liquidación y cobro', margin, rule + 14, continued ? 19 : 28, {
      width,
      font: 'Bold',
    });
    text(
      `Orden ${order.number}   ·   Emitido el ${day.format(payment.createdAt)}   ·   Moneda ARS`,
      margin,
      rule + (continued ? 41 : 52),
      10,
      { width, color: muted },
    );
    y = rule + (continued ? 66 : 80);
  }

  function ensureSpace(height: number) {
    if (y + height <= usableBottom) return false;
    doc.addPage();
    header(true);
    return true;
  }

  function label(value: string, x: number, top: number, w: number) {
    text(value, x, top, 9, {
      width: w,
      color: muted,
      font: 'Bold',
      characterSpacing: 0.45,
    });
  }

  header();
  box(margin, y, width, 69);
  const third = (width - 12) / 3;
  const x2 = margin + 12 + third;
  const x3 = x2 + third;
  label('CLIENTE', margin + 12, y + 12, third);
  label('VEHÍCULO', x2, y + 12, third);
  label('KILOMETRAJE', x3, y + 12, third - 12);
  text(
    order.customer.name ?? 'Sin nombre registrado',
    margin + 12,
    y + 27,
    12,
    { width: third - 12, height: 34, ellipsis: true, font: 'SemiBold' },
  );
  text(
    [order.vehicle.brand, order.vehicle.model].filter(Boolean).join(' ') ||
      'Sin marca ni modelo',
    x2,
    y + 27,
    12,
    { width: third - 12, height: 16, ellipsis: true, font: 'SemiBold' },
  );
  if (order.vehicle.plate)
    text(`Patente ${order.vehicle.plate}`, x2, y + 46, 9, {
      width: third - 12,
      color: muted,
    });
  text(`${integer.format(order.mileage)} km`, x3, y + 27, 12, {
    font: 'SemiBold',
    width: third - 12,
  });
  y += 85;

  const column = (width - 12) / 2;
  const intake = order.reportedIssue;
  const report = order.diagnosis || 'Sin informe registrado.';
  const heights = [intake, report].map((value) => {
    const measured = doc
      .font('Regular')
      .fontSize(10)
      .heightOfString(printable(value), { width: column - 24 });
    return Math.min(190, Math.max(53, measured + 39));
  });
  for (const [index, [heading, value]] of [
    ['MOTIVO DEL INGRESO', intake],
    ['INFORME PARA EL CLIENTE', report],
  ].entries()) {
    const x = margin + index * (column + 12);
    box(x, y, column, heights[index]);
    label(heading, x + 12, y + 12, column - 24);
    text(value, x + 12, y + 28, 10, {
      width: column - 24,
      height: heights[index] - 35,
      ellipsis: true,
    });
  }
  y += Math.max(...heights) + 16;

  ensureSpace(58);
  text('Checklist de recepción', margin, y, 13, { width, font: 'Bold' });
  y += 20;
  const checks = [
    ['Nivel de combustible', order.fuelLevel && fuel[order.fuelLevel]],
    ['Daños y accesorios', order.damages],
    ['Pertenencias', order.belongings],
  ];
  for (const [index, [name, value]] of checks.entries()) {
    if (index > 0 && index % 2 === 0) y += 23;
    const x = margin + (index % 2) * (column + 12);
    box(x, y, column, 20, panel, 3);
    text(name ?? '', x + 5, y + 4, 9, { width: column * 0.44 });
    text(value || 'Sin registrar', x + column * 0.45, y + 4, 9, {
      width: column * 0.55 - 5,
      align: 'right',
      font: 'SemiBold',
      height: 13,
      ellipsis: true,
    });
  }
  y += 37;
  if (
    order.inspections?.length ||
    settingsFrom(order.workshop.orderSettings).points.length
  ) {
    ensureSpace(48);
    text('Control general del vehículo', margin, y, 13, {
      width,
      font: 'Bold',
    });
    y += 21;
    const inspection = order.inspections?.[0];
    const lines = inspectionLines(inspection).map(
      ([name, value]) => name + ' · ' + value,
    );
    if (!inspection) lines.push('Sin revisar');
    if (inspection?.notes) lines.push(inspection.notes);
    for (const line of lines) {
      const height =
        doc
          .font('Regular')
          .fontSize(9)
          .heightOfString(printable(line), { width }) + 5;
      ensureSpace(height);
      text(line, margin, y, 9, { width });
      y += height;
    }
    y += 10;
  }
  function repairHeading() {
    text('Detalle de la reparación', margin, y, 13, { width, font: 'Bold' });
    y += 23;
    box(margin, y, width, 27, ink, 4);
    ['DESCRIPCIÓN', 'CANT.', 'UNITARIO', 'IMPORTE'].forEach((value, index) => {
      const positions = [8, 215, 297, 410];
      const widths = [195, 76, 94, 95];
      text(value, margin + positions[index], y + 8, 9, {
        width: widths[index],
        align: index ? 'right' : 'left',
        color: '#ffffff',
        font: 'Bold',
      });
    });
    y += 27;
  }

  ensureSpace(88);
  repairHeading();
  if (!settlement) {
    text('Liquidación pendiente.', margin + 8, y + 8, 10, {
      width: width - 16,
      color: muted,
    });
    y += 28;
  }
  for (const [index, item] of (settlement?.items ?? []).entries()) {
    const rowHeight = Math.max(
      28,
      doc
        .font('Regular')
        .fontSize(10)
        .heightOfString(printable(item.description), { width: 207 }) + 14,
    );
    if (ensureSpace(rowHeight)) repairHeading();
    if (index % 2) doc.rect(margin, y, width, rowHeight).fill(panel);
    text(item.description, margin + 8, y + 7, 10, { width: 207 });
    text(formatQuantity(item.quantity), margin + 220, y + 7, 10, {
      width: 71,
      align: 'right',
    });
    text(formatArs(item.unitPrice), margin + 297, y + 7, 10, {
      width: 94,
      align: 'right',
    });
    text(formatArs(item.amount), margin + 410, y + 7, 10, {
      width: 95,
      align: 'right',
      font: 'SemiBold',
    });
    y += rowHeight;
    divider(y);
  }
  y += 16;

  const movementRows = [
    ...payments.map((row) => ({
      name:
        row.type === 'ADVANCE'
          ? settlement
            ? 'Anticipo aplicado'
            : 'Anticipo recibido'
          : row.id === payment.id && balance?.isZero()
            ? 'Pago final recibido'
            : 'Pago recibido',
      amount: row.amount,
      detail: `${day.format(row.createdAt)}   ·   ${row.method === 'CASH' ? 'Efectivo' : 'Transferencia'}`,
      date: row.createdAt,
    })),
    ...adjustments.map((row) => ({
      name: row.type === 'REFUND' ? 'Devolución' : 'Corrección',
      amount: row.amount,
      detail: day.format(row.createdAt),
      date: row.createdAt,
    })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());

  const summaryX = margin + column + 24;
  const summaryWidth = width - (summaryX - margin);
  const paymentWidth = summaryX - margin - 16;
  ensureSpace(credit?.greaterThan(0) ? 144 : 118);
  text('Pagos registrados', margin, y, 13, {
    width: paymentWidth,
    font: 'Bold',
  });
  text('Resumen en ARS', summaryX, y, 13, {
    width: summaryWidth,
    font: 'Bold',
  });
  y += 23;
  const summaryTop = y;
  const summaryRows = [
    ['Total liquidado', settlement ? formatArs(settlement.total) : 'Pendiente'],
    ['Total cobrado', formatArs(totalPaid)],
  ];
  if (credit?.greaterThan(0))
    summaryRows.push(['Crédito a favor', formatArs(credit)]);
  summaryRows.forEach(([name, amount], index) => {
    const top = summaryTop + index * 32;
    text(name, summaryX + 8, top + 4, 11, {
      width: summaryWidth - 100,
      font: index ? 'Regular' : 'Bold',
    });
    text(amount, summaryX + 8, top + 4, 11, {
      width: summaryWidth - 16,
      align: 'right',
      font: 'Bold',
    });
  });
  const totalTop = summaryTop + summaryRows.length * 32 - 3;
  box(summaryX, totalTop, summaryWidth, 33, ink, 5);
  text('Saldo pendiente', summaryX + 8, totalTop + 8, 13, {
    width: summaryWidth - 110,
    font: 'Bold',
    color: '#ffffff',
  });
  text(
    balance ? formatArs(balance) : 'Pendiente',
    summaryX + 8,
    totalTop + 8,
    13,
    {
      width: summaryWidth - 16,
      align: 'right',
      font: 'Bold',
      color: '#ffffff',
    },
  );
  let summaryOnPage = true;
  for (const row of movementRows) {
    if (ensureSpace(46)) {
      summaryOnPage = false;
      text('Pagos registrados', margin, y, 13, { width, font: 'Bold' });
      y += 23;
    }
    box(margin, y, paymentWidth, 43, panel, 5);
    text(row.name, margin + 8, y + 8, 10, {
      width: paymentWidth - 108,
      font: 'Bold',
    });
    text(row.detail, margin + 8, y + 23, 9, {
      width: paymentWidth - 16,
      color: muted,
    });
    text(formatArs(row.amount), margin + 8, y + 8, 10, {
      width: paymentWidth - 16,
      align: 'right',
      font: 'Bold',
    });
    y += 51;
  }
  if (summaryOnPage) y = Math.max(y, totalTop + 33);
  y += 10;
  ensureSpace(26);
  text(`Identificador del cobro: ${payment.id}`, margin, y, 8, {
    width,
    color: muted,
  });
  text(
    `Fecha y hora del cobro: ${timestamp.format(payment.createdAt)}`,
    margin,
    y + 12,
    8,
    { width, color: muted },
  );
  y += 24;
  // CFG-03: el texto para documentos del taller, igual que en OT y presupuestos.
  if (workshop.footer) {
    const height = doc
      .font('Regular')
      .fontSize(9)
      .heightOfString(printable(workshop.footer), { width });
    ensureSpace(height + 12);
    y += 12;
    text(workshop.footer, margin, y, 9, { width, color: muted });
    y += height;
  }

  const pages = doc.bufferedPageRange();
  for (let page = pages.start; page < pages.start + pages.count; page += 1) {
    doc.switchToPage(page);
    const footer = doc.page.height - 54;
    // El pie queda en el margen reservado y no abre una página adicional.
    doc.page.margins.bottom = 0;
    divider(footer);
    text(
      'Comprobante interno de pago · Sin validez fiscal',
      margin,
      footer + 8,
      9,
      { width: width - 135, color: muted },
    );
    text(
      `${folio}   ·   Página ${page + 1} de ${pages.count}`,
      margin,
      footer + 8,
      9,
      { width, color: muted, align: 'right' },
    );
  }
  doc.end();
  return encoded;
}
