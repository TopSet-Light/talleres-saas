import PDFDocument from 'pdfkit';
import type { EstimateItemType } from '@prisma/client';
import { formatTaxId, printable } from '../../common/pdf-text';
import { formatArs, formatQuantity } from './estimate-money';
import type { EstimateContent } from './estimate-view';

export const ITEM_LABELS: Record<EstimateItemType, string> = {
  PART: 'Repuesto',
  LABOR: 'Mano de obra',
  OTHER: 'Concepto libre',
};

const MARGIN = 50;
const FOOTER = 36;
const COLORS = {
  text: '#111827',
  muted: '#4b5563',
  line: '#e5e7eb',
  accent: '#1d4ed8',
  header: '#111827',
  panel: '#f3f4f6',
  total: '#dbeafe',
};

/** «2026-11-13» → «13/11/2026». */
const formatDay = (date: string) => date.split('-').reverse().join('/');

const issuedDay = (iso: string) =>
  new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));

/**
 * PRE-04 · PDF «Presupuesto comercial». Se genera en cada pedido, dentro de la misma respuesta
 * HTTP. Las filas largas se parten en varias páginas y el encabezado de la tabla se repite.
 */
export function renderEstimatePdf(
  content: EstimateContent,
  logo: Buffer | null,
  options: { compress?: boolean } = {},
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: {
      top: MARGIN,
      left: MARGIN,
      right: MARGIN,
      bottom: MARGIN + FOOTER,
    },
    bufferPages: true,
    compress: options.compress ?? true,
    info: {
      Title: `Presupuesto ${content.number}`,
      Creator: 'Tsgarage',
    },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - MARGIN - FOOTER;
  const text = (
    value: string,
    x: number,
    y: number,
    opts: PDFKit.Mixins.TextOptions & {
      size?: number;
      bold?: boolean;
      color?: string;
    } = {},
  ) => {
    const { size = 10, bold = false, color = COLORS.text, ...rest } = opts;
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(size)
      .fillColor(color)
      .text(printable(value), x, y, rest);
  };
  // addPage deja el cursor en el margen superior; durante la tabla, el evento `pageAdded`
  // dibuja el encabezado y baja el cursor.
  const ensureSpace = (height: number) => {
    if (doc.y + height > bottom()) doc.addPage();
  };

  const { workshop, recipient } = content;

  // Encabezado: taller a la izquierda, número y versión a la derecha.
  const top = MARGIN;
  let left = MARGIN;
  if (logo) {
    try {
      doc.image(logo, MARGIN, top, { fit: [64, 44] });
      left = MARGIN + 76;
    } catch {
      // Un logo ilegible no impide emitir el presupuesto.
    }
  }
  const half = width / 2;
  text(workshop.name, left, top, {
    size: 13,
    bold: true,
    width: half - (left - MARGIN),
  });
  const contact = [
    workshop.taxId && `CUIT ${formatTaxId(workshop.taxId)}`,
    [workshop.address, workshop.locality].filter(Boolean).join(', '),
    [workshop.phone, workshop.email].filter(Boolean).join(' · '),
  ].filter(Boolean) as string[];
  for (const line of contact) {
    text(line, left, doc.y, {
      size: 8,
      color: COLORS.muted,
      width: half - (left - MARGIN),
    });
  }
  const headerBottom = Math.max(doc.y, top + (logo ? 46 : 0));
  const label =
    content.status === 'DRAFT'
      ? 'PRESUPUESTO · BORRADOR'
      : `PRESUPUESTO · VERSIÓN ${content.version ?? 1}`;
  text(label, MARGIN + half, top, {
    size: 8,
    bold: true,
    color: COLORS.muted,
    width: half,
    align: 'right',
  });
  text(content.number, MARGIN + half, doc.y + 2, {
    size: 13,
    bold: true,
    width: half,
    align: 'right',
  });

  let y = Math.max(headerBottom, doc.y) + 10;
  doc
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + width, y)
    .lineWidth(1.5)
    .strokeColor(COLORS.accent)
    .stroke();

  text('Presupuesto comercial', MARGIN, y + 16, { size: 24, bold: true });
  const dates = [
    content.issuedAt
      ? `Emitido el ${issuedDay(content.issuedAt)}`
      : 'Borrador sin emitir',
    `Válido hasta el ${formatDay(content.validUntil)}`,
  ].join('   ·   ');
  text(dates, MARGIN, doc.y + 4, { size: 9, color: COLORS.muted });

  // Destinatario y vehículo.
  y = doc.y + 14;
  const recipientLines = [
    recipient.name,
    [recipient.phone, recipient.email].filter(Boolean).join(' · '),
    recipient.taxId ? `DNI/CUIT ${formatTaxId(recipient.taxId)}` : '',
  ].filter(Boolean);
  const column = (width - 24) / 2;
  doc.font('Helvetica').fontSize(10);
  const panelHeight =
    Math.max(
      doc.heightOfString(printable(recipientLines.join('\n')), {
        width: column,
      }),
      doc.heightOfString(printable(content.vehicle ?? '—'), { width: column }),
    ) + 34;
  doc.rect(MARGIN, y, width, panelHeight).fill(COLORS.panel);
  text('CLIENTE', MARGIN + 12, y + 10, {
    size: 7,
    bold: true,
    color: COLORS.muted,
  });
  text(recipientLines.join('\n'), MARGIN + 12, y + 22, { width: column });
  text('VEHÍCULO', MARGIN + 12 + column + 12, y + 10, {
    size: 7,
    bold: true,
    color: COLORS.muted,
  });
  text(content.vehicle ?? '—', MARGIN + 12 + column + 12, y + 22, {
    width: column,
  });
  doc.y = y + panelHeight + 18;

  // Tabla de ítems.
  text('Detalle cotizado', MARGIN, doc.y, { size: 12, bold: true });
  doc.y += 6;
  const cols = {
    concept: { x: MARGIN + 8, w: width - 8 - 60 - 90 - 90 - 16 },
    quantity: { x: 0, w: 60 },
    unit: { x: 0, w: 90 },
    amount: { x: 0, w: 90 },
  };
  cols.quantity.x = cols.concept.x + cols.concept.w + 4;
  cols.unit.x = cols.quantity.x + cols.quantity.w + 4;
  cols.amount.x = cols.unit.x + cols.unit.w + 4;
  const tableHeader = () => {
    const top = doc.y;
    doc.rect(MARGIN, top, width, 20).fill(COLORS.header);
    const head = { size: 7, bold: true, color: '#ffffff' };
    text('CONCEPTO', cols.concept.x, top + 7, {
      ...head,
      width: cols.concept.w,
    });
    text('CANT.', cols.quantity.x, top + 7, {
      ...head,
      width: cols.quantity.w,
      align: 'right',
    });
    text('P. UNITARIO', cols.unit.x, top + 7, {
      ...head,
      width: cols.unit.w,
      align: 'right',
    });
    text('IMPORTE (ARS)', cols.amount.x, top + 7, {
      ...head,
      width: cols.amount.w,
      align: 'right',
    });
    doc.y = top + 20;
  };
  tableHeader();
  // Cada página que se abre mientras se dibuja la tabla repite el encabezado, también cuando
  // PDFKit la abre en mitad de un texto largo. Se conserva la fuente y el color de ese texto,
  // que sigue escribiéndose debajo del encabezado.
  const state = doc as unknown as {
    _font: unknown;
    _fontSize: number;
    _fillColor?: [string, number];
  };
  const repeatHeader = () => {
    const { _font: font, _fontSize: size, _fillColor: fill } = state;
    tableHeader();
    doc.y += 4;
    state._font = font;
    state._fontSize = size;
    if (fill) doc.fillColor(...fill);
  };
  doc.on('pageAdded', repeatHeader);

  if (!content.items.length) {
    text('Sin ítems cargados.', cols.concept.x, doc.y + 8, {
      size: 9,
      color: COLORS.muted,
    });
    doc.y += 8;
  }
  for (const item of content.items) {
    const description = printable(item.description);
    const detail = [ITEM_LABELS[item.type], item.code && `Código ${item.code}`]
      .filter(Boolean)
      .join(' · ');
    doc.font('Helvetica').fontSize(9);
    const descriptionHeight = doc.heightOfString(description, {
      width: cols.concept.w,
    });
    doc.fontSize(7);
    const detailHeight = doc.heightOfString(printable(detail), {
      width: cols.concept.w,
    });
    const rowHeight = descriptionHeight + detailHeight + 14;
    // Una fila más alta que una página se escribe partida; las demás pasan enteras.
    if (rowHeight <= bottom() - MARGIN - 20) ensureSpace(rowHeight);
    const rowTop = doc.y;
    text(formatQuantity(item.quantity), cols.quantity.x, rowTop + 6, {
      size: 9,
      width: cols.quantity.w,
      align: 'right',
    });
    text(formatArs(item.unitPrice), cols.unit.x, rowTop + 6, {
      size: 9,
      width: cols.unit.w,
      align: 'right',
    });
    text(formatArs(item.amount), cols.amount.x, rowTop + 6, {
      size: 9,
      bold: true,
      width: cols.amount.w,
      align: 'right',
    });
    text(description, cols.concept.x, rowTop + 6, {
      size: 9,
      width: cols.concept.w,
    });
    text(detail, cols.concept.x, doc.y + 1, {
      size: 7,
      color: COLORS.muted,
      width: cols.concept.w,
    });
    doc.y += 6;
    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(MARGIN + width, doc.y)
      .lineWidth(0.5)
      .strokeColor(COLORS.line)
      .stroke();
  }
  doc.off('pageAdded', repeatHeader);

  // Importes.
  ensureSpace(110);
  const totalsX = MARGIN + width - 230;
  let rowY = doc.y + 14;
  const amountRow = (label: string, value: string) => {
    text(label, totalsX + 12, rowY, { size: 10, width: 120 });
    text(value, totalsX + 110, rowY, {
      size: 10,
      bold: true,
      width: 108,
      align: 'right',
    });
    rowY += 22;
  };
  amountRow('Subtotal', formatArs(content.subtotal));
  if (content.discount) {
    const percent =
      content.discount.type === 'PERCENT'
        ? ` (${formatQuantity(content.discount.value)} %)`
        : '';
    amountRow(`Descuento${percent}`, `-${formatArs(content.discount.amount)}`);
  }
  doc.roundedRect(totalsX, rowY, 230, 30, 4).fill(COLORS.total);
  text('Total ARS', totalsX + 12, rowY + 9, {
    size: 12,
    bold: true,
    color: COLORS.accent,
    width: 100,
  });
  text(formatArs(content.total), totalsX + 100, rowY + 9, {
    size: 12,
    bold: true,
    color: COLORS.accent,
    width: 118,
    align: 'right',
  });
  doc.x = MARGIN;
  doc.y = rowY + 46;

  // Condiciones, observaciones y forma de aprobación.
  const block = (title: string | null, body: string) => {
    doc.font('Helvetica').fontSize(9);
    ensureSpace(
      Math.min(
        doc.heightOfString(printable(body), { width }) + 24,
        bottom() - MARGIN,
      ),
    );
    if (title) text(title, MARGIN, doc.y, { size: 10, bold: true, width });
    text(body, MARGIN, doc.y + 4, { size: 9, color: COLORS.muted, width });
    doc.y += 14;
  };
  if (content.terms) block('Condiciones', content.terms);
  if (content.notes) block('Observaciones', content.notes);
  block(
    'Para aprobar el presupuesto',
    `Respondé al taller indicando el número ${content.number} antes del ${formatDay(content.validUntil)}.`,
  );
  if (workshop.footer) block(null, workshop.footer);

  // Pie en cada página: taller, número y paginación.
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const footerY = doc.page.height - MARGIN - 12;
    doc.page.margins.bottom = 0;
    doc
      .moveTo(MARGIN, footerY - 8)
      .lineTo(MARGIN + width, footerY - 8)
      .lineWidth(0.5)
      .strokeColor(COLORS.line)
      .stroke();
    text(`${workshop.name} · ${content.number}`, MARGIN, footerY, {
      size: 8,
      color: COLORS.muted,
      width: half,
      lineBreak: false,
    });
    text(`Página ${i + 1} de ${range.count}`, MARGIN + half, footerY, {
      size: 8,
      color: COLORS.muted,
      width: half,
      align: 'right',
      lineBreak: false,
    });
  }

  doc.end();
  return done;
}
