import {
  type Check,
  checks,
  outcomes,
  type Inspection,
} from '../work-orders/inspection';
import { join } from 'node:path';
import { Prisma, type PaymentMethod, type PaymentType } from '@prisma/client';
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

export function hasChecklist(record?: Inspection | null) {
  return (
    !!record &&
    (!!record.notes.trim() ||
      (record.checks as Check[]).some(
        (c) => c.result !== 'pending' || c.note?.trim(),
      ))
  );
}
type ReceiptPayment = Payment & {
  workDescription?: string | null;
  receiptSequence: number;
  inspection?: Inspection | null;
  workOrder: {
    number: string;
    mileage: number;
    reportedIssue: string;
    diagnosis: string | null;

    customer: {
      name: string | null;
      phone: string;
      email: string | null;
      address: string | null;
      taxId: string | null;
    };
    vehicle: {
      year: number | null;
      vin: string | null;
      brand: string | null;
      model: string | null;
      plate: string | null;
    };
    workshop: { name: string; orderSettings?: Prisma.JsonValue };
    settlement: {
      concepts?: Prisma.JsonValue;
      discount?: Prisma.JsonValue;
      manualDescription?: string | null;
      supplements?: {
        concepts?: Prisma.JsonValue;
        discount?: Prisma.JsonValue;
        number: string;
        description: string;
        amount: Prisma.Decimal;
      }[];
      number: string;
      total: Prisma.Decimal;
      items: {
        type: string;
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
  includeChecklist = false,
) {
  const order = payment.workOrder;
  const settlement = payment.type === 'PAYMENT' ? order.settlement : null;
  const supplements = settlement?.supplements ?? [];
  const total =
    settlement &&
    supplements.reduce((sum, s) => sum.plus(s.amount), settlement.total);
  const folio = payment.receiptSequence
    ? 'COB-' + String(payment.receiptSequence).padStart(6, '0')
    : (settlement?.number ?? order.number);
  const totalPaid = [...payments, ...adjustments].reduce(
    (sum, movement) => sum.plus(movement.amount),
    new Prisma.Decimal(0),
  );
  const balance = total ? Prisma.Decimal.max(0, total.minus(totalPaid)) : null;
  const credit = total ? Prisma.Decimal.max(0, totalPaid.minus(total)) : null;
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
      `Orden ${order.number}${settlement ? '   ·   ' + settlement.number : ''}   ·   Emitido el ${day.format(payment.createdAt)}   ·   Moneda ARS`,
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
  const column = (width - 12) / 2;
  const { customer, vehicle } = order;
  const cards = [
    [
      customer.name,
      customer.taxId && 'DNI/CUIT ' + formatTaxId(customer.taxId),
      customer.phone && 'Tel. ' + customer.phone,
      customer.email,
      customer.address,
    ],
    [
      [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' '),
      vehicle.plate && 'Patente ' + vehicle.plate,
      vehicle.vin && 'VIN ' + vehicle.vin,
      integer.format(order.mileage) + ' km',
    ],
  ].map((fields) => fields.filter(Boolean).join('\n'));
  const height =
    40 +
    Math.max(
      ...cards.map((value) =>
        doc
          .font('Regular')
          .fontSize(10)
          .heightOfString(printable(value), { width: column - 24 }),
      ),
    );
  cards.forEach((value, i) => {
    if (!value) return;
    const x = margin + i * (column + 12);
    box(x, y, column, height);
    label(i ? 'VEHÍCULO' : 'CLIENTE', x + 12, y + 10, column - 24);
    text(value, x + 12, y + 26, 10, { width: column - 24 });
  });
  y += height + 12;

  function paragraph(title: string, value: string) {
    if (!value.trim()) return;
    const heading = () => {
      label(title, margin, y, width);
      y += 16;
    };
    let needsHeading = true;
    // Cortar también observaciones largas con saltos manuales.
    for (const line of value.split(/\r?\n/).filter(Boolean)) {
      for (const part of line.match(/.{1,400}(?:\s|$)|.{1,400}/gu) ?? []) {
        const h =
          doc
            .font('Regular')
            .fontSize(10)
            .heightOfString(printable(part), { width }) + 3;
        if (ensureSpace(h + (needsHeading ? 16 : 0)) || needsHeading) heading();
        needsHeading = false;
        text(part, margin, y, 10, { width });
        y += h;
      }
    }
    y += 7;
  }
  paragraph('MOTIVO DEL INGRESO', order.reportedIssue);
  if (
    includeChecklist &&
    payment.inspection &&
    hasChecklist(payment.inspection)
  ) {
    const inspection = payment.inspection;
    const colors = {
      ok: ['#dcfce7', '#166534'],
      observed: ['#fef3c7', '#92400e'],
      critical: ['#fee2e2', '#991b1b'],
      na: ['#f1f5f9', muted],
      pending: ['#dbeafe', '#1e40af'],
    };
    const badgeWidth = 72;
    const nameWidth = column - badgeWidth - 28;
    const points = (inspection.checks as Check[]).map((check) => {
      const name =
        check.label ?? checks[check.key as keyof typeof checks] ?? check.key;
      const note = check.note?.trim().replace(/\s+/g, ' ');
      const nameHeight = doc
        .font('SemiBold')
        .fontSize(10)
        .heightOfString(printable(name), { width: nameWidth });
      const noteHeight = note
        ? doc
            .font('Regular')
            .fontSize(9)
            .heightOfString(printable(note), { width: column - 20 })
        : 0;
      const topHeight = Math.max(18, nameHeight);
      return {
        name,
        note,
        result: check.result,
        nameHeight,
        topHeight,
        height: 16 + topHeight + (noteHeight ? 6 + noteHeight : 0),
      };
    });
    function evaluationHeading() {
      text('Evaluación técnica', margin, y, 13, { width, font: 'Bold' });
      y += 23;
    }
    ensureSpace(
      23 +
        (points.length
          ? Math.max(...points.slice(0, 2).map((point) => point.height))
          : 64),
    );
    evaluationHeading();
    for (let i = 0; i < points.length; i += 2) {
      const row = points.slice(i, i + 2);
      const rowHeight = Math.max(...row.map((point) => point.height));
      if (ensureSpace(rowHeight)) evaluationHeading();
      row.forEach((point, index) => {
        const x = margin + index * (column + 12);
        doc.roundedRect(x, y, column, rowHeight, 6).lineWidth(0.8).stroke(line);
        text(
          point.name,
          x + 10,
          y + 8 + (point.topHeight - point.nameHeight) / 2,
          10,
          { font: 'SemiBold', width: nameWidth },
        );
        const badgeX = x + column - badgeWidth - 10;
        const badgeY = y + 8 + (point.topHeight - 18) / 2;
        const [background, color] = colors[point.result];
        box(badgeX, badgeY, badgeWidth, 18, background, 9);
        text(outcomes[point.result], badgeX, badgeY + 3.5, 9, {
          font: 'SemiBold',
          width: badgeWidth,
          align: 'center',
          color,
        });
        if (point.note)
          text(point.note, x + 10, y + 14 + point.topHeight, 9, {
            width: column - 20,
            color: muted,
          });
      });
      y += rowHeight + 7;
    }
    if (inspection.notes.trim())
      paragraph('Observaciones del control', inspection.notes);
    y += 7;
  }
  if (order.diagnosis) paragraph('INFORME PARA EL CLIENTE', order.diagnosis);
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
  function discountRows(value: Prisma.JsonValue | undefined, prefix = '') {
    if (!value) return [];
    const {
      type,
      value: rate,
      amount,
    } = value as { type: string; value: string; amount: string };
    const negative = new Prisma.Decimal(amount).negated();
    return [
      {
        description:
          prefix +
          'Descuento' +
          (type === 'PERCENT' ? ' ' + formatQuantity(rate) + ' %' : ''),
        quantity: new Prisma.Decimal(1),
        unitPrice: negative,
        amount: negative,
      },
    ];
  }
  const discounts = discountRows(settlement?.discount);
  const details = settlement?.manualDescription
    ? [
        {
          description: settlement.manualDescription,
          quantity: new Prisma.Decimal(1),
          unitPrice: settlement.total.minus(discounts[0]?.amount ?? 0),
          amount: settlement.total.minus(discounts[0]?.amount ?? 0),
        },
      ]
    : (settlement?.items ?? []).map((item) => ({
        ...item,
        description:
          (item.type === 'PART'
            ? 'Repuesto · '
            : 'Servicio / mano de obra · ') + item.description,
      }));
  function concepts(value: Prisma.JsonValue | undefined, prefix = '') {
    const rows = (value ?? []) as {
      description: string;
      code: string | null;
      type: 'PART' | 'LABOR' | 'OTHER';
      quantity: string;
      unitPrice: string;
      amount: string;
    }[];
    const types = {
      PART: 'Repuesto',
      LABOR: 'Mano de obra',
      OTHER: 'Concepto libre',
    };
    return rows.map((row) => ({
      description:
        prefix +
        [types[row.type], row.description, row.code]
          .filter(Boolean)
          .join(' · '),
      quantity: new Prisma.Decimal(row.quantity),
      unitPrice: new Prisma.Decimal(row.unitPrice),
      amount: new Prisma.Decimal(row.amount),
    }));
  }
  const additional = supplements.flatMap((s) => {
    const rows = concepts(s.concepts, s.number + ' · ');
    const extraDiscount = discountRows(s.discount, s.number + ' · ');
    const gross = s.amount.minus(extraDiscount[0]?.amount ?? 0);
    if (!rows.length)
      rows.push({
        description: s.number + ' · ' + s.description,
        quantity: new Prisma.Decimal(1),
        unitPrice: gross,
        amount: gross,
      });
    return [...rows, ...extraDiscount];
  });
  for (const [index, item] of [
    ...details,
    ...concepts(settlement?.concepts),
    ...discounts,
    ...additional,
  ].entries()) {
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
  ensureSpace(credit?.greaterThan(0) ? 160 : 130);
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
    ['Total liquidado', total ? formatArs(total) : 'Pendiente'],
    ['Saldo pendiente', balance ? formatArs(balance) : 'Por definir'],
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
  text('Importe final', summaryX + 8, totalTop + 8, 13, {
    width: summaryWidth - 110,
    font: 'Bold',
    color: '#ffffff',
  });
  text(formatArs(totalPaid), summaryX + 8, totalTop + 8, 13, {
    width: summaryWidth - 16,
    align: 'right',
    font: 'Bold',
    color: '#ffffff',
  });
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
  if (payment.workDescription?.trim()) {
    y += 12;
    paragraph('Descripción del trabajo finalizado', payment.workDescription);
  }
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
