import { inspectionLines, type Inspection } from './inspection';
import PDFDocument from 'pdfkit';
import { formatTaxId, printable } from '../../common/pdf-text';
import type {
  FuelLevel,
  WorkOrderItemType,
  WorkOrderStatus,
} from '@prisma/client';

/** Datos que muestra el PDF de la OT (OT-15). Sin precios ni fotos (decisión 0004). */
export interface WorkOrderPdfData {
  workshop: {
    name: string;
    taxId: string | null;
    address: string | null;
    locality: string | null;
    phone: string | null;
    email: string | null;
    footer: string | null;
    /** PNG o JPEG; el servicio convierte otros formatos antes de llamar. */
    logo: Buffer | null;
  };
  order: {
    number: string;
    status: WorkOrderStatus;
    receivedAt: Date;
    estimatedDeliveryAt: Date | null;
    finishedAt: Date | null;
    deliveredAt: Date | null;
    cancelledAt: Date | null;
    cancelReason: string | null;
    mileage: number;
    reportedIssue: string;
    showInspection?: boolean;
    inspections?: Inspection[];
    fuelLevel: FuelLevel | null;
    damages: string | null;
    belongings: string | null;
    diagnosis: string | null;
    technicalNotes: string | null;
    mechanic: string | null;
    items: {
      type: WorkOrderItemType;
      code: string | null;
      description: string;
      quantity: string;
    }[];
  };
  customer: { name: string | null; phone: string; taxId: string | null };
  vehicle: {
    plate: string | null;
    brand: string | null;
    model: string | null;
    year: number | null;
    vin: string | null;
  };
  generatedAt: Date;
}

export const STATUS_LABELS: Record<WorkOrderStatus, string> = {
  RECEIVED: 'Ingresado',
  IN_DIAGNOSIS: 'En diagnóstico',
  AWAITING_APPROVAL: 'Esperando aprobación',
  IN_REPAIR: 'En reparación',
  IN_TESTING: 'En pruebas',
  READY_FOR_DELIVERY: 'Listo para entregar',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

export const FUEL_LABELS: Record<FuelLevel, string> = {
  EMPTY: 'Vacío',
  QUARTER: '¼ tanque',
  HALF: '½ tanque',
  THREE_QUARTERS: '¾ tanque',
  FULL: 'Lleno',
};

// El taller opera en Argentina (supuesto del MVP): las fechas se muestran en su hora local.
const dateTime = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const integer = new Intl.NumberFormat('es-AR');

const formatDate = (date: Date | null) => (date ? dateTime.format(date) : '—');

const MARGIN = 50;
const COLORS = { text: '#111827', muted: '#4b5563', line: '#d1d5db' };

export function renderWorkOrderPdf(
  data: WorkOrderPdfData,
  options: { compress?: boolean } = {},
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    compress: options.compress ?? true,
    info: {
      Title: `Orden de trabajo ${data.order.number}`,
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
  const write = (
    text: string,
    { size = 10, bold = false, color = COLORS.text, gap = 2 } = {},
  ) => {
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(size)
      .fillColor(color)
      .text(printable(text), { width });
    doc.moveDown(gap / 10);
  };
  const section = (title: string) => {
    if (doc.y > doc.page.height - MARGIN - 80) doc.addPage();
    doc.moveDown(0.6);
    write(title.toUpperCase(), { size: 9, bold: true, color: COLORS.muted });
    const y = doc.y;
    doc
      .moveTo(MARGIN, y)
      .lineTo(MARGIN + width, y)
      .strokeColor(COLORS.line)
      .lineWidth(0.5)
      .stroke();
    doc.moveDown(0.3);
  };
  const field = (label: string, value: string | null | undefined) => {
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(COLORS.text)
      .text(`${label}: `, { continued: true, width })
      .font('Helvetica')
      .text(printable(value?.trim() ? value : '—'));
    doc.moveDown(0.15);
  };

  const { workshop, order, customer, vehicle } = data;

  // Encabezado: logo y datos del taller.
  const top = doc.y;
  let textLeft = MARGIN;
  if (workshop.logo) {
    try {
      doc.image(workshop.logo, MARGIN, top, { fit: [80, 60] });
      textLeft = MARGIN + 95;
    } catch {
      // Un logo ilegible no impide emitir la orden.
    }
  }
  doc
    .font('Helvetica-Bold')
    .fontSize(14)
    .fillColor(COLORS.text)
    .text(printable(workshop.name), textLeft, top, {
      width: width - (textLeft - MARGIN),
    });
  const contact = [
    workshop.taxId && `CUIT ${formatTaxId(workshop.taxId)}`,
    [workshop.address, workshop.locality].filter(Boolean).join(', '),
    [workshop.phone, workshop.email].filter(Boolean).join(' · '),
  ].filter(Boolean);
  doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted);
  for (const line of contact) {
    doc.text(printable(line as string), textLeft, doc.y, {
      width: width - (textLeft - MARGIN),
    });
  }
  doc.x = MARGIN;
  doc.y = Math.max(doc.y, top + (workshop.logo ? 64 : 0)) + 12;

  write(`Orden de trabajo ${order.number}`, { size: 18, bold: true });
  write(`Estado: ${STATUS_LABELS[order.status]}`, { color: COLORS.muted });

  section('Fechas');
  field('Ingreso', formatDate(order.receivedAt));
  field('Entrega estimada', formatDate(order.estimatedDeliveryAt));
  if (order.finishedAt) field('Finalizada', formatDate(order.finishedAt));
  if (order.deliveredAt) field('Entregada', formatDate(order.deliveredAt));
  if (order.cancelledAt) {
    field('Cancelada', formatDate(order.cancelledAt));
    field('Motivo de la cancelación', order.cancelReason);
  }

  section('Cliente');
  field('Nombre', customer.name ?? 'Sin nombre registrado');
  field('Teléfono', customer.phone);
  field('DNI/CUIT', customer.taxId);

  section('Vehículo');
  field('Patente', vehicle.plate);
  field(
    'Marca y modelo',
    [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' '),
  );
  field('VIN', vehicle.vin);
  field('Kilometraje', `${integer.format(order.mileage)} km`);

  section('Problema informado');
  write(order.reportedIssue);

  section('Checklist de recepción');
  field('Combustible', order.fuelLevel && FUEL_LABELS[order.fuelLevel]);
  field('Daños y accesorios', order.damages);
  field('Pertenencias', order.belongings);
  const inspection = order.inspections?.[0];
  if (inspection || order.showInspection !== false) {
    section('Control general del vehículo');
    if (!inspection) field('Control', 'Sin revisar');
    for (const [label, value] of inspectionLines(inspection))
      field(label, value);
    if (inspection?.notes) field('Observaciones del control', inspection.notes);
  }
  section('Diagnóstico');
  field('Mecánico', order.mechanic);
  field('Diagnóstico', order.diagnosis);
  field('Observaciones técnicas', order.technicalNotes);

  section('Servicios y repuestos');
  if (!order.items.length) write('Sin servicios ni repuestos cargados.');
  for (const item of order.items) {
    const kind = item.type === 'SERVICE' ? 'Servicio' : 'Repuesto';
    const code = item.code ? ` [${item.code}]` : '';
    write(`• ${kind}${code}: ${item.description} — Cantidad: ${item.quantity}`);
  }

  // Firmas al pie del contenido, en una página nueva si no entran.
  if (doc.y > doc.page.height - MARGIN - 110) doc.addPage();
  doc.y += 50;
  const y = doc.y;
  const half = (width - 40) / 2;
  doc.strokeColor(COLORS.text).lineWidth(0.5);
  doc
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + half, y)
    .stroke();
  doc
    .moveTo(MARGIN + half + 40, y)
    .lineTo(MARGIN + width, y)
    .stroke();
  doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted);
  doc.text('Firma del cliente', MARGIN, y + 4, { width: half });
  doc.text('Firma del taller', MARGIN + half + 40, y + 4, { width: half });
  doc.x = MARGIN;
  doc.moveDown(2);

  if (workshop.footer) write(workshop.footer, { size: 8, color: COLORS.muted });
  write(
    `Documento interno, no válido como factura. Generado el ${formatDate(data.generatedAt)}.`,
    { size: 8, color: COLORS.muted },
  );

  doc.end();
  return done;
}

export { printable };
