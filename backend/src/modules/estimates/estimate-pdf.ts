import { join } from 'node:path';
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

const MARGIN = 36;
const FOOTER = 55;
const COLORS = {
  text: '#0f172a',
  muted: '#475569',
  line: '#e2e8f0',
  accent: '#1d4ed8',
  panel: '#f8fafc',
  total: '#dbeafe',
  totalText: '#1e40af',
};
const TABLE_HEADER_HEIGHT = 27;
const ROW_PADDING = 8;
const AMOUNT_WIDTH = 119;
const ITEM_TYPE_WIDTH = 100;
const TOTALS_WIDTH = 236;
const FONTS = {
  regular: 'Inter-Regular',
  semibold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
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
      top: 35,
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
  for (const font of Object.values(FONTS)) {
    doc.registerFont(
      font,
      join(__dirname, '../../../assets/estimate-pdf', `${font}.ttf`),
    );
  }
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
      weight?: keyof typeof FONTS;
      color?: string;
    } = {},
  ) => {
    const {
      size = 10,
      weight = 'regular',
      color = COLORS.text,
      ...rest
    } = opts;
    doc
      .font(FONTS[weight])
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

  const rule = (y: number, color = COLORS.line, thickness = 1) => {
    doc.rect(MARGIN, y, width, thickness).fill(color);
  };

  // Identidad y folio. El monograma usa el nombre del taller cuando no hay logo.
  const top = 35;
  const markSize = 28;
  const left = MARGIN + markSize + 8;
  let hasLogo = false;
  if (logo) {
    try {
      doc.image(logo, MARGIN, top + 1, {
        fit: [markSize, markSize],
        align: 'center',
        valign: 'center',
      });
      hasLogo = true;
    } catch {
      // Un logo ilegible no impide emitir el presupuesto.
    }
  }
  if (!hasLogo) {
    const initial = Array.from(workshop.name.trim())[0]?.toUpperCase() ?? 'T';
    doc.roundedRect(MARGIN, top + 1, markSize, markSize, 5).fill(COLORS.text);
    text(initial, MARGIN, top + 8, {
      size: 14,
      weight: 'bold',
      color: '#ffffff',
      width: markSize,
      align: 'center',
    });
  }

  const identityWidth = width - markSize - 8 - 155 - 8;
  text(workshop.name, left, top + 3, {
    size: 13,
    weight: 'bold',
    width: identityWidth,
  });
  text('SERVICIO MECÁNICO', left, doc.y, {
    size: 9,
    weight: 'bold',
    color: COLORS.muted,
    characterSpacing: 0.45,
    width: identityWidth,
  });
  const contact = [
    workshop.taxId && `CUIT ${formatTaxId(workshop.taxId)}`,
    [workshop.address, workshop.locality].filter(Boolean).join(', '),
    workshop.phone && `Teléfono: ${workshop.phone}`,
    workshop.email && `Email: ${workshop.email}`,
  ]
    .filter(Boolean)
    .join('\n');
  if (contact) {
    text(contact, left, doc.y + 3, {
      size: 8,
      color: COLORS.muted,
      width: identityWidth,
    });
  }
  const identityBottom = Math.max(doc.y, top + 30);
  const folioX = MARGIN + width - 155;
  const label =
    content.status === 'DRAFT'
      ? 'PRESUPUESTO · BORRADOR'
      : `PRESUPUESTO · VERSIÓN ${content.version ?? 1}`;
  text(label, folioX, top, {
    size: 9,
    weight: 'bold',
    characterSpacing: 0.45,
    color: COLORS.muted,
    width: 155,
    align: 'right',
  });
  text(content.number, folioX, doc.y + 4, {
    size: 13,
    weight: 'bold',
    width: 155,
    align: 'right',
  });

  let y = Math.max(identityBottom, doc.y) + 16;
  rule(y, COLORS.accent, 2);
  text('Presupuesto comercial', MARGIN, y + 19, {
    size: 31,
    weight: 'bold',
    width,
  });
  const dates = [
    content.issuedAt
      ? `Emitido el ${issuedDay(content.issuedAt)}`
      : `Borrador sin emitir · Generado el ${issuedDay(new Date().toISOString())}`,
    `Válido hasta el ${formatDay(content.validUntil)}`,
  ].join('   ·   ');
  text(dates, MARGIN, doc.y + 5, { size: 10, color: COLORS.muted, width });

  y = doc.y + 16;
  const recipientContact = [
    recipient.phone && `Teléfono: ${recipient.phone}`,
    recipient.email && `Email: ${recipient.email}`,
    recipient.taxId ? `DNI/CUIT ${formatTaxId(recipient.taxId)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const column = (width - 36) / 2;
  const vehicleX = MARGIN + 24 + column;
  const vehicle =
    [
      content.vehicle,
      content.vehiclePlate && `Patente: ${content.vehiclePlate}`,
    ]
      .filter(Boolean)
      .join('\n') || 'Sin vehículo';
  const measure = (
    value: string,
    weight: keyof typeof FONTS,
    size: number,
    width: number,
  ) =>
    doc
      .font(FONTS[weight])
      .fontSize(size)
      .heightOfString(printable(value), { width });
  const panelHeight = Math.max(
    54,
    38 +
      Math.max(
        measure(recipient.name, 'semibold', 12, column) +
          (recipientContact
            ? measure(recipientContact, 'regular', 9, column) + 2
            : 0),
        measure(vehicle, 'semibold', 12, column),
      ),
  );
  doc.roundedRect(MARGIN, y, width, panelHeight, 6).fill(COLORS.panel);
  const panelLabel = {
    size: 9,
    weight: 'bold',
    color: COLORS.muted,
    characterSpacing: 0.45,
    width: column,
  } as const;
  text('CLIENTE', MARGIN + 12, y + 12, panelLabel);
  text(recipient.name, MARGIN + 12, y + 27, {
    size: 12,
    weight: 'semibold',
    width: column,
  });
  if (recipientContact) {
    text(recipientContact, MARGIN + 12, doc.y + 2, {
      size: 9,
      color: COLORS.muted,
      width: column,
    });
  }
  text('VEHÍCULO', vehicleX, y + 12, panelLabel);
  text(vehicle, vehicleX, y + 27, {
    size: 12,
    weight: 'semibold',
    width: column,
  });

  text('Detalle cotizado', MARGIN, y + panelHeight + 16, {
    size: 13,
    weight: 'bold',
    width,
  });
  doc.y += 8;
  const conceptX = MARGIN + ROW_PADDING;
  const amountX = MARGIN + width - ROW_PADDING - AMOUNT_WIDTH;
  const typeX = amountX - ROW_PADDING - ITEM_TYPE_WIDTH;
  const conceptWidth = typeX - ROW_PADDING - conceptX;
  const tableHeader = () => {
    const headerY = doc.y;
    doc
      .roundedRect(MARGIN, headerY, width, TABLE_HEADER_HEIGHT, 4)
      .fill(COLORS.text);
    const options = { size: 9, weight: 'bold', color: '#ffffff' } as const;
    text('CONCEPTO', conceptX, headerY + 8, {
      ...options,
      width: conceptWidth,
    });
    text('TIPO DE CONCEPTO', typeX, headerY + 8, {
      ...options,
      width: ITEM_TYPE_WIDTH,
    });
    text('IMPORTE (ARS)', amountX, headerY + 8, {
      ...options,
      width: AMOUNT_WIDTH,
      align: 'right',
    });
    doc.y = headerY + TABLE_HEADER_HEIGHT;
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
    text('Sin ítems cargados.', conceptX, doc.y + ROW_PADDING, {
      size: 9,
      color: COLORS.muted,
      width: conceptWidth,
    });
    doc.y += ROW_PADDING;
  }
  for (const [index, item] of content.items.entries()) {
    const quantity = formatQuantity(item.quantity);
    const detail = [
      item.code && `Código ${item.code}`,
      quantity !== '1' && `${quantity} × ${formatArs(item.unitPrice)}`,
    ]
      .filter(Boolean)
      .join(' · ');
    const rowHeight =
      Math.ceil(measure(item.description, 'regular', 10, conceptWidth)) +
      (detail
        ? Math.ceil(measure(detail, 'regular', 8, conceptWidth)) + 2
        : 0) +
      ROW_PADDING * 2;
    const fitsOnPage = rowHeight <= bottom() - MARGIN - TABLE_HEADER_HEIGHT - 4;
    if (fitsOnPage) ensureSpace(rowHeight);
    else ensureSpace(ROW_PADDING * 2 + 16);
    const rowTop = doc.y;
    if (index % 2 && fitsOnPage) {
      doc.rect(MARGIN, rowTop, width, rowHeight).fill(COLORS.panel);
    }
    text(ITEM_LABELS[item.type], typeX, rowTop + ROW_PADDING, {
      size: 10,
      color: COLORS.muted,
      width: ITEM_TYPE_WIDTH,
    });
    text(formatArs(item.amount), amountX, rowTop + ROW_PADDING, {
      size: 10,
      weight: 'semibold',
      width: AMOUNT_WIDTH,
      align: 'right',
    });
    text(item.description, conceptX, rowTop + ROW_PADDING, {
      size: 10,
      width: conceptWidth,
    });
    if (detail) {
      text(detail, conceptX, doc.y + 2, {
        size: 8,
        color: COLORS.muted,
        width: conceptWidth,
      });
    }
    doc.y += ROW_PADDING;
    rule(doc.y, COLORS.line, 0.75);
  }
  doc.off('pageAdded', repeatHeader);

  // Importes.
  ensureSpace(content.discount ? 196 : 163);
  const totalsX = MARGIN + width - TOTALS_WIDTH;
  let rowY = doc.y + 17;
  const totalAmount = (
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color = COLORS.text,
  ) => {
    const measured = doc.font(FONTS.bold).fontSize(size).widthOfString(value);
    text(value, x, y, {
      size: Math.min(size, (size * (width - 0.5)) / measured),
      weight: 'bold',
      color,
      width,
      align: 'right',
    });
  };
  const amountRow = (label: string, value: string) => {
    text(label, totalsX + 8, rowY + 8, { size: 11, width: 109 });
    totalAmount(value, totalsX + 115, rowY + 8, TOTALS_WIDTH - 123, 11);
    rowY += 33;
  };
  amountRow('Subtotal', formatArs(content.subtotal));
  if (content.discount) {
    const percent =
      content.discount.type === 'PERCENT'
        ? ` (${formatQuantity(content.discount.value)} %)`
        : '';
    amountRow(`Descuento${percent}`, `-${formatArs(content.discount.amount)}`);
  }
  doc.roundedRect(totalsX, rowY, TOTALS_WIDTH, 41, 5).fill(COLORS.total);
  text('Total ARS', totalsX + 12, rowY + 12, {
    size: 14,
    weight: 'bold',
    color: COLORS.totalText,
    width: 76,
  });
  totalAmount(
    formatArs(content.total),
    totalsX + 88,
    rowY + 12,
    TOTALS_WIDTH - 100,
    14,
    COLORS.totalText,
  );
  doc.x = MARGIN;
  doc.y = rowY + 57;

  // Condiciones, observaciones y forma de aprobación.
  const block = (title: string | null, body: string) => {
    ensureSpace(
      Math.min(measure(body, 'regular', 11, width) + 28, bottom() - MARGIN),
    );
    if (title) text(title, MARGIN, doc.y, { size: 12, weight: 'bold', width });
    text(body, MARGIN, doc.y + 6, { size: 11, color: COLORS.muted, width });
    doc.y += 14;
  };
  ensureSpace(58);
  rule(doc.y);
  doc.y += 9;
  block(
    'Para aprobar el presupuesto',
    `Respondé al taller indicando el número ${content.number} hasta el ${formatDay(content.validUntil)} inclusive.`,
  );
  if (content.terms) block('Condiciones', content.terms);
  if (content.notes) block('Observaciones', content.notes);
  if (workshop.footer) block(null, workshop.footer);

  // Pie en cada página: taller, número y paginación.
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const footerY = doc.page.height - FOOTER;
    doc.page.margins.bottom = 0;
    rule(footerY);
    const pageLabel = `Página ${i + 1} de ${range.count}`;
    text(`${workshop.name}  ·  ${content.number}`, MARGIN, footerY + 9, {
      size: 9,
      color: COLORS.muted,
      width: width - 82,
      height: 12,
      ellipsis: true,
    });
    text(pageLabel, MARGIN + width - 76, footerY + 9, {
      size: 9,
      color: COLORS.muted,
      width: 76,
      align: 'right',
    });
  }

  doc.end();
  return done;
}
