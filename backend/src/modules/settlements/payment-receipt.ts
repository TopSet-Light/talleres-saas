import type { PaymentMethod, PaymentType, Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { formatArs } from '../estimates/estimate-money';

const paymentDate = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
  hour12: false,
});

type ReceiptPayment = {
  id: string;
  amount: Prisma.Decimal;
  method: PaymentMethod;
  type: PaymentType;
  createdAt: Date;
  workOrder: { number: string };
};

export function createPaymentReceipt(payment: ReceiptPayment) {
  const title = 'Comprobante interno de cobro';
  const pdf = new PDFDocument({
    size: 'A5',
    margin: 32,
    info: { Title: title },
  });
  const content = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
  });

  pdf.font('Helvetica-Bold').fontSize(19).text(title);
  pdf
    .font('Helvetica')
    .fontSize(11)
    .fillColor('#475569')
    .text('Sin validez fiscal');
  pdf.moveDown(1.5).fillColor('#172033');
  const fields = [
    ['Orden de trabajo', payment.workOrder.number],
    ['Identificador del cobro', payment.id],
    ['Fecha y hora del cobro', paymentDate.format(payment.createdAt)],
    ['Medio de pago', payment.method === 'CASH' ? 'Efectivo' : 'Transferencia'],
    ['Tipo de movimiento', payment.type === 'ADVANCE' ? 'Anticipo' : 'Cobro'],
    ['Importe original', formatArs(payment.amount)],
  ];
  for (const [label, value] of fields) {
    pdf.font('Helvetica-Bold').fontSize(10).text(label);
    pdf.font('Helvetica').fontSize(12).text(value).moveDown(0.75);
  }
  pdf.end();
  return content;
}
