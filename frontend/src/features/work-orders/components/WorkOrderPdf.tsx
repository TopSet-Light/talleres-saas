import { EstimatePdfViewer } from '../../estimates/components/EstimatePdfViewer';
import '../../estimates/styles/estimates.css';
import useMediaQuery from '@mui/material/useMediaQuery';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { whatsappLink, whatsappNumber } from '../../estimates/lib/whatsapp';
import '../../billing/styles/billing.css';
import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { useMe } from '../../auth/providers/session';
import {
  ReceiptChecklistSwitch,
  useReceiptChecklist,
} from './ReceiptChecklist';
import { getEstimatePdf, listEstimates } from '../../estimates/api/estimates';
import { estimateStatuses, pesos } from '../../estimates/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  getWorkOrderBilling,
  type WorkOrderBilling,
  type WorkOrderPayment,
  getWorkOrderPaymentReceipt,
  receiptPath,
} from '../api/work-orders';

type Document = {
  id: string;
  title: string;
  description: string;
  filename: string;
  paymentId?: string;
  billing?: WorkOrderBilling;
};

function DocumentRow({
  document: doc,
  only,
}: Readonly<{ document: Document; only: boolean }>) {
  const [show, setShow] = useState(false);
  const { paymentId } = doc;
  const { result, retry } = useQuery(
    getEstimatePdf,
    !paymentId && (only || show) ? doc.id : null,
  );
  return (
    <section className="work-order-panel" aria-label={doc.title}>
      <h2>{doc.title}</h2>
      <p>{doc.description}</p>
      {!only && !show ? (
        <button
          type="button"
          className="secondary"
          onClick={() => setShow(true)}
        >
          Ver PDF
        </button>
      ) : paymentId && doc.billing ? (
        <PaymentReceipt
          initiallyOpen
          embedded
          billing={doc.billing}
          paymentId={paymentId}
        />
      ) : result.status === 'loading' ? (
        <output>Preparando PDF…</output>
      ) : result.status === 'error' ? (
        <VehicleQueryError
          title="No pudimos cargar el PDF."
          message={result.message}
          retry={retry}
        />
      ) : (
        <PdfActions pdf={result.data} filename={doc.filename} />
      )}
    </section>
  );
}

export function WorkOrderPdf({ id }: Readonly<{ id: string }>) {
  const me = useMe();
  const estimates = me?.permissions.includes('estimates.manage');
  const billing = me?.permissions.includes('pricing.manage');
  const quotes = useQuery(
    listEstimates,
    estimates
      ? new URLSearchParams({ workOrderId: id, limit: '500' }).toString()
      : null,
  );
  const charges = useQuery(getWorkOrderBilling, billing ? id : null);
  const loading =
    (estimates && quotes.result.status === 'loading') ||
    (billing && charges.result.status === 'loading');
  const docs: Document[] = [];
  if (estimates && quotes.result.status === 'success') {
    for (const estimate of quotes.result.data.items)
      docs.push({
        id: estimate.id,
        title: 'Presupuesto · ' + estimate.number,
        description:
          estimateStatuses[estimate.status] + ' · ' + pesos(estimate.total),
        filename: 'presupuesto-' + estimate.number + '.pdf',
      });
  }
  if (billing && charges.result.status === 'success') {
    const { payments, settlement } = charges.result.data;
    for (const payment of payments)
      docs.push({
        id: payment.id,
        paymentId: payment.id,
        billing: charges.result.data,
        title:
          (payment.type === 'ADVANCE' ? 'Anticipo' : 'Cobro') +
          ' · ' +
          pesos(payment.amount),
        description: [
          settlement?.number,
          formatArgentinaDateTime(payment.createdAt),
          payment.method === 'CASH' ? 'Efectivo' : 'Transferencia',
        ]
          .filter(Boolean)
          .join(' · '),
        filename: 'comprobante-' + payment.id + '.pdf',
      });
  }
  const quoteError =
    estimates && quotes.result.status === 'error' && quotes.result.message;
  const billingError =
    billing && charges.result.status === 'error' && charges.result.message;
  const unpaid =
    billing &&
    charges.result.status === 'success' &&
    charges.result.data.settlement &&
    !charges.result.data.payments.length;
  return (
    <div className="work-order-main work-order-edit-panel">
      {loading && <output>Buscando documentos…</output>}
      {quoteError && (
        <VehicleQueryError
          title="No pudimos consultar los presupuestos."
          message={quoteError}
          retry={quotes.retry}
        />
      )}
      {billingError && (
        <VehicleQueryError
          title="No pudimos consultar los cobros."
          message={billingError}
          retry={charges.retry}
        />
      )}
      {!loading &&
        docs.map((doc) => (
          <DocumentRow key={doc.id} document={doc} only={docs.length === 1} />
        ))}
      {estimates &&
        quotes.result.status === 'success' &&
        quotes.result.data.truncated && (
          <p>Se muestran los 500 presupuestos más recientes.</p>
        )}
      {unpaid && (
        <p className="work-order-panel">
          La liquidación todavía no tiene cobros con comprobante.
        </p>
      )}
      {!loading && !docs.length && !unpaid && !quoteError && !billingError && (
        <p className="work-order-panel">
          Todavía no hay documentos PDF vinculados a esta orden.
        </p>
      )}
    </div>
  );
}

export function PdfActions({
  pdf,
  filename,
  preview = false,
  mobilePreview = false,
}: Readonly<{
  pdf: Blob;
  filename: string;
  preview?: boolean;
  mobilePreview?: boolean;
}>) {
  const [objectUrl, setObjectUrl] = useState<{ pdf: Blob; href: string }>();
  const [showPreview, setShowPreview] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const previewVisible = preview || (mobilePreview && showPreview);

  useLayoutEffect(() => {
    const href = URL.createObjectURL(pdf);
    setObjectUrl({ pdf, href });
    return () => URL.revokeObjectURL(href);
  }, [pdf]);

  if (objectUrl?.pdf !== pdf) return null;

  return (
    <div className="work-order-actions">
      {previewVisible && (
        <div
          ref={previewRef}
          className="receipt-preview"
          title="Vista previa del comprobante"
        >
          <EstimatePdfViewer
            pdf={pdf}
            href={objectUrl.href}
            number={filename}
            label="Vista previa del comprobante"
          />
        </div>
      )}
      {mobilePreview ? (
        <button
          type="button"
          aria-expanded={previewVisible}
          onClick={() => {
            setShowPreview(true);
            requestAnimationFrame(() =>
              previewRef.current?.scrollIntoView?.({ block: 'start' }),
            );
          }}
        >
          Ver PDF
        </button>
      ) : (
        <a
          href={objectUrl.href}
          className="button-link primary"
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir para imprimir
        </a>
      )}
      <a href={objectUrl.href} className="button-link" download={filename}>
        Descargar PDF
      </a>
    </div>
  );
}

const receiptDate = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Argentina/Buenos_Aires',
});

export function receiptMessage(
  billing: WorkOrderBilling,
  payment: WorkOrderPayment,
  workshop: string,
) {
  const contact = billing.contact;
  const vehicle = contact?.vehicle;
  const car = [
    vehicle?.brand,
    vehicle?.model,
    vehicle?.plate && 'patente ' + vehicle.plate,
  ]
    .filter(Boolean)
    .join(' ');
  const advance = payment.type === 'ADVANCE';
  return [
    contact?.customer.name
      ? 'Hola, ' + contact.customer.name + '. 👋'
      : 'Hola. 👋',
    'Te compartimos el comprobante de ' +
      (advance ? 'anticipo' : 'pago') +
      (car ? ' de tu vehículo ' + car : '') +
      '.',
    '',
    contact?.receivedAt
      ? 'Tu ' +
        (car || 'vehículo') +
        ' ingresó a nuestro taller el ' +
        receiptDate.format(new Date(contact.receivedAt)) +
        '.'
      : '',
    (advance ? 'Anticipo recibido: ' : 'Importe abonado: ') +
      pesos(payment.amount),
    payment.netAmount && payment.netAmount !== payment.amount
      ? 'Importe neto tras ajustes: ' + pesos(payment.netAmount)
      : '',
    billing.balance === null
      ? 'El anticipo se descontará al definir el total del trabajo.'
      : billing.credit !== '0.00'
        ? 'Saldo a favor actual: ' + pesos(billing.credit)
        : billing.balance === '0.00'
          ? 'El trabajo quedó completamente abonado.'
          : 'Saldo pendiente actual: ' + pesos(billing.balance),
    '',
    '¡Gracias por confiar en nosotros!',
    workshop,
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

export function PaymentReceipt({
  billing,
  paymentId,
  initiallyOpen = false,
  embedded = false,
}: Readonly<{
  billing: WorkOrderBilling;
  paymentId: string;
  initiallyOpen?: boolean;
  embedded?: boolean;
}>) {
  const me = useMe();
  const { include, setInclude } = useReceiptChecklist();
  const desktop = useMediaQuery('(min-width: 900px)');
  const [open, setOpen] = useState(initiallyOpen && (!desktop || embedded));
  const [sharing, setSharing] = useState(false);
  const payment = billing.payments.find((p) => p.id === paymentId);
  const [manualPhone, setManualPhone] = useState(
    billing.contact?.customer.phone ?? '',
  );

  const recipient = whatsappNumber(manualPhone);
  const checked = !!payment?.hasChecklist && include;
  if (!payment) return null;
  const message = receiptMessage(billing, payment, me?.workshop.name ?? '');
  return (
    <div className="receipt-tools">
      {payment.hasChecklist && (open || desktop) && (
        <ReceiptChecklistSwitch checked={checked} onChange={setInclude} />
      )}
      {!embedded && !open && desktop && (
        <a
          className="button-link"
          target="_blank"
          rel="noopener noreferrer"
          href={'/api' + receiptPath(billing.workOrderId, paymentId, checked)}
        >
          Ver comprobante
        </a>
      )}
      {!embedded && !open && !desktop && (
        <button
          className="secondary"
          type="button"
          onClick={() => setOpen(true)}
        >
          Ver comprobante
        </button>
      )}
      {!open && billing.contact && (
        <button
          type="button"
          className="button-link whatsapp-link"
          onClick={() => {
            setSharing(true);
            setOpen(true);
          }}
        >
          <WhatsApp aria-hidden="true" fontSize="small" /> Compartir por
          WhatsApp
        </button>
      )}
      {open && (
        <div className="work-order-main receipt-content">
          {sharing && (
            <div className="charge-message">
              <h3>Mensaje preparado</h3>
              <p>{message}</p>
            </div>
          )}
          {desktop && billing.contact && (
            <label className="field">
              <span>Teléfono para WhatsApp</span>
              <input
                type="tel"
                placeholder="Ej. 351 555 1234"
                value={manualPhone}
                onChange={(event) => setManualPhone(event.target.value)}
              />
              <span className="field-hint">
                Solo para este envío. La ficha del cliente no cambia.
              </span>
            </label>
          )}
          <ReceiptDocument
            key={paymentId + checked}
            orderId={billing.workOrderId}
            payment={payment}
            include={checked}
            phone={recipient}
            message={message}
            desktop={desktop}
            preview={!desktop && !embedded && !sharing}
          />
          {!embedded && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setOpen(false);
                setSharing(false);
              }}
            >
              Cerrar comprobante
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ReceiptDocument({
  orderId,
  payment,
  include,
  phone,
  message,
  desktop,
  preview,
}: Readonly<{
  orderId: string;
  payment: WorkOrderPayment;
  include: boolean;
  phone: string | null;
  message: string;
  desktop: boolean;
  preview: boolean;
}>) {
  const [failure, setFailure] = useState(false);
  const [read] = useState(
    () => (id: string) => getWorkOrderPaymentReceipt(orderId, id, include),
  );
  const { result, retry } = useQuery(read, payment.id);
  if (result.status === 'loading')
    return <output>Preparando comprobante…</output>;
  if (result.status === 'error')
    return (
      <VehicleQueryError
        title="No pudimos cargar el comprobante."
        message={result.message}
        retry={retry}
      />
    );
  const filename =
    'comprobante-' + (payment.receiptNumber ?? payment.id) + '.pdf';
  const data = {
    files: [new File([result.data], filename, { type: 'application/pdf' })],
    text: message,
  };
  const canShare =
    typeof navigator.share === 'function' && navigator.canShare?.(data);
  return (
    <>
      <PdfActions
        pdf={result.data}
        filename={filename}
        preview={preview}
        mobilePreview={!desktop}
      />
      {desktop && (
        <p className="muted">
          En escritorio, descargá el PDF y adjuntalo manualmente en WhatsApp. El
          mensaje se abrirá listo para revisar.
        </p>
      )}
      {desktop && phone && (
        <a
          className="button-link whatsapp-link"
          href={whatsappLink(phone, message)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <WhatsApp aria-hidden="true" fontSize="small" /> Abrir WhatsApp
        </a>
      )}
      {desktop && !phone && (
        <p>Ingresá un número válido con código de área para abrir WhatsApp.</p>
      )}
      {canShare && (
        <button
          type="button"
          onClick={async () => {
            try {
              setFailure(false);
              await navigator.share(data);
            } catch (error) {
              if (!(
                error instanceof DOMException && error.name === 'AbortError'
              ))
                setFailure(true);
            }
          }}
        >
          Compartir PDF
        </button>
      )}
      {!desktop && !canShare && (
        <p className="muted">Descargá el PDF para compartirlo manualmente.</p>
      )}
      {failure && (
        <p role="alert">
          No pudimos compartir el archivo. Descargá el PDF para adjuntarlo
          manualmente.
        </p>
      )}
    </>
  );
}
