import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { EstimatePdfViewer } from '../../estimates/components/EstimatePdfViewer';
import '../../estimates/styles/estimates.css';
import useMediaQuery from '@mui/material/useMediaQuery';
import WhatsApp from '@mui/icons-material/WhatsApp';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import { whatsappLink, whatsappNumber } from '../../estimates/lib/whatsapp';
import '../../billing/styles/billing.css';
import { Modal } from '../../../shared/ui/Modal';
import { Alert } from '../../../shared/ui/Alert';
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
        <PaymentReceipt billing={doc.billing} paymentId={paymentId} />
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
      {loading && (
        <RecordSkeleton label="Buscando documentos…" variant="rows" />
      )}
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

function useObjectUrl(pdf: Blob) {
  const [objectUrl, setObjectUrl] = useState<{ pdf: Blob; href: string }>();
  useLayoutEffect(() => {
    const href = URL.createObjectURL(pdf);
    setObjectUrl({ pdf, href });
    return () => URL.revokeObjectURL(href);
  }, [pdf]);
  return objectUrl?.pdf === pdf ? objectUrl.href : null;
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
  const href = useObjectUrl(pdf);
  const [showPreview, setShowPreview] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const previewVisible = preview || (mobilePreview && showPreview);

  if (!href) return null;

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
            href={href}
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
          href={href}
          className="button-link primary"
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir para imprimir
        </a>
      )}
      <a href={href} className="button-link" download={filename}>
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

/** Comprobante dentro de la solapa PDF de la orden. */
function PaymentReceipt({
  billing,
  paymentId,
}: Readonly<{ billing: WorkOrderBilling; paymentId: string }>) {
  const me = useMe();
  const { include, setInclude } = useReceiptChecklist();
  const desktop = useMediaQuery('(min-width: 900px)');
  const payment = billing.payments.find((p) => p.id === paymentId);
  const [manualPhone, setManualPhone] = useState(
    billing.contact?.customer.phone ?? '',
  );
  if (!payment) return null;
  const checked = !!payment.hasChecklist && include;
  return (
    <div className="receipt-tools">
      {payment.hasChecklist && (
        <ReceiptChecklistSwitch checked={checked} onChange={setInclude} />
      )}
      <div className="work-order-main receipt-content">
        {desktop && billing.contact && (
          <PhoneField value={manualPhone} onChange={setManualPhone} />
        )}
        <ReceiptDocument
          orderId={billing.workOrderId}
          payment={payment}
          include={checked}
          phone={whatsappNumber(manualPhone)}
          message={receiptMessage(billing, payment, me?.workshop.name ?? '')}
          desktop={desktop}
        />
      </div>
    </div>
  );
}

function PhoneField({
  value,
  onChange,
}: Readonly<{ value: string; onChange: (value: string) => void }>) {
  return (
    <label className="field">
      <span>Teléfono para WhatsApp</span>
      <input
        type="tel"
        placeholder="Ej. 351 555 1234"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="field-hint">
        Solo para este envío. La ficha del cliente no cambia.
      </span>
    </label>
  );
}

const receiptFilename = (payment: WorkOrderPayment) =>
  'comprobante-' + (payment.receiptNumber ?? payment.id) + '.pdf';

function useReceipt(orderId: string, paymentId: string, include: boolean) {
  // Con o sin checklist son dos archivos: cambia la clave y se vuelve a pedir.
  const [read] = useState(
    () => (version: string) =>
      getWorkOrderPaymentReceipt(orderId, paymentId, version === 'checklist'),
  );
  return useQuery(read, include ? 'checklist' : 'plain');
}

function useShare(files: File[], text: string) {
  const [failure, setFailure] = useState(false);
  const data = { files, text };
  const canShare =
    files.length > 0 &&
    typeof navigator.share === 'function' &&
    navigator.canShare?.(data);
  async function share() {
    try {
      setFailure(false);
      await navigator.share(data);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setFailure(true);
    }
  }
  return { canShare, share, failure };
}

const desktopShareNote =
  'Para compartir el comprobante por WhatsApp, primero descargá el PDF y después adjuntalo manualmente al chat.';

const shareFailure =
  'No pudimos compartir el archivo. Descargá el PDF para adjuntarlo manualmente.';

/** Abre el comprobante de un cobro en un popup, listo para enviar. */
export function ReceiptButton({
  billing,
  payment,
  primary = false,
  initiallyOpen = false,
}: Readonly<{
  billing: WorkOrderBilling;
  payment: WorkOrderPayment;
  primary?: boolean;
  initiallyOpen?: boolean;
}>) {
  const [open, setOpen] = useState(initiallyOpen);
  const { include, setInclude } = useReceiptChecklist();
  const checked = !!payment.hasChecklist && include;
  const [phone, setPhone] = useState(billing.contact?.customer.phone ?? '');
  const dialog = useDialogDetails(payment);
  return (
    <>
      <button
        type="button"
        className="billing-strong"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {primary ? 'Enviar comprobante' : 'Comprobante'}
      </button>
      {open && (
        <Modal
          title={dialog.title}
          eyebrow="Cobros"
          description={dialog.description}
          busy={false}
          onDismiss={() => setOpen(false)}
        >
          <ReceiptDialogBody
            billing={billing}
            payment={payment}
            include={checked}
            desktop={dialog.desktop}
            phone={phone}
            onPhone={setPhone}
            onInclude={setInclude}
            close={() => setOpen(false)}
          />
        </Modal>
      )}
    </>
  );
}

function useDialogDetails(payment: WorkOrderPayment) {
  const desktop = useMediaQuery('(min-width: 900px)');
  return {
    desktop,
    title: desktop ? 'Comprobante de cobro' : 'Comprobante',
    description: [
      payment.receiptNumber,
      pesos(payment.amount),
      desktop && (payment.method === 'CASH' ? 'Efectivo' : 'Transferencia'),
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

function ReceiptDialogBody({
  billing,
  payment,
  include,
  desktop,
  phone,
  onPhone,
  onInclude,
  close,
}: Readonly<{
  billing: WorkOrderBilling;
  payment: WorkOrderPayment;
  include: boolean;
  desktop: boolean;
  phone: string;
  onPhone: (value: string) => void;
  onInclude: (include: boolean) => void;
  close: () => void;
}>) {
  const me = useMe();
  const { result, retry } = useReceipt(
    billing.workOrderId,
    payment.id,
    include,
  );
  const filename = receiptFilename(payment);
  const message = receiptMessage(billing, payment, me?.workshop.name ?? '');
  const recipient = whatsappNumber(phone);
  const files =
    result.status === 'success'
      ? [new File([result.data], filename, { type: 'application/pdf' })]
      : [];
  const { canShare, share, failure } = useShare(files, message);
  return (
    <>
      <div className="receipt-dialog">
        {billing.contact && (
          <div>
            <h3>Mensaje preparado</h3>
            <p className="receipt-message">{message}</p>
          </div>
        )}
        {desktop && billing.contact && (
          <PhoneField value={phone} onChange={onPhone} />
        )}
        {payment.hasChecklist && (
          <ReceiptChecklistSwitch checked={include} onChange={onInclude} />
        )}
        {result.status === 'loading' && (
          <output>Preparando comprobante…</output>
        )}
        {result.status === 'error' && (
          <div className="billing-dialog-error">
            <p role="alert" className="field-error">
              No pudimos cargar el comprobante. {result.message}
            </p>
            <button type="button" className="billing-button" onClick={retry}>
              Reintentar
            </button>
          </div>
        )}
        {result.status === 'success' && (
          <ReceiptFile
            pdf={result.data}
            filename={filename}
            desktop={desktop}
          />
        )}
        {desktop && (
          <Alert tone="info">
            <div className="workspace-modal-info">
              <InfoOutlined fontSize="small" aria-hidden="true" />
              <span>{desktopShareNote}</span>
            </div>
          </Alert>
        )}
        {desktop && billing.contact && !recipient && (
          <p className="billing-note">
            Ingresá un número válido con código de área para abrir WhatsApp.
          </p>
        )}
        {failure && (
          <p role="alert" className="field-error">
            {shareFailure}
          </p>
        )}
      </div>
      <div className="workspace-modal-actions billing-confirm-actions">
        {desktop &&
          billing.contact &&
          (recipient ? (
            <a
              className="billing-strong"
              href={whatsappLink(recipient, message)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir WhatsApp
            </a>
          ) : (
            <button type="button" disabled>
              Abrir WhatsApp
            </button>
          ))}
        {!desktop && canShare && (
          <button type="button" onClick={() => void share()}>
            Compartir PDF
          </button>
        )}
        <button type="button" className="secondary" onClick={close}>
          Cancelar
        </button>
      </div>
    </>
  );
}

function ReceiptFile({
  pdf,
  filename,
  desktop,
}: Readonly<{ pdf: Blob; filename: string; desktop: boolean }>) {
  const href = useObjectUrl(pdf);
  const [preview, setPreview] = useState(false);
  if (!href) return null;
  const download = (
    <a
      className="billing-button"
      href={href}
      download={filename}
      aria-label={'Descargar ' + filename}
    >
      {desktop ? 'Descargar' : 'Descargar PDF'}
    </a>
  );
  return (
    <>
      <div className="receipt-file">
        <strong>{filename}</strong>
        {desktop ? (
          <span>
            <a
              className="billing-button"
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={'Ver ' + filename}
            >
              Ver
            </a>
            {download}
          </span>
        ) : (
          <button
            type="button"
            className="billing-button"
            aria-label={(preview ? 'Ocultar ' : 'Ver ') + filename}
            aria-expanded={preview}
            onClick={() => setPreview(!preview)}
          >
            {preview ? 'Ocultar' : 'Ver'}
          </button>
        )}
      </div>
      {preview && !desktop && (
        <div className="receipt-preview" title="Vista previa del comprobante">
          <EstimatePdfViewer
            pdf={pdf}
            href={href}
            number={filename}
            label="Vista previa del comprobante"
          />
        </div>
      )}
      {!desktop && download}
    </>
  );
}

function ReceiptDocument({
  orderId,
  payment,
  include,
  phone,
  message,
  desktop,
}: Readonly<{
  orderId: string;
  payment: WorkOrderPayment;
  include: boolean;
  phone: string | null;
  message: string;
  desktop: boolean;
}>) {
  const { result, retry } = useReceipt(orderId, payment.id, include);
  const filename = receiptFilename(payment);
  const files =
    result.status === 'success'
      ? [new File([result.data], filename, { type: 'application/pdf' })]
      : [];
  const { canShare, share, failure } = useShare(files, message);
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
  return (
    <>
      <PdfActions
        pdf={result.data}
        filename={filename}
        mobilePreview={!desktop}
      />
      {desktop && <Alert tone="info">{desktopShareNote}</Alert>}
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
        <button type="button" onClick={() => void share()}>
          Compartir PDF
        </button>
      )}
      {failure && <p role="alert">{shareFailure}</p>}
    </>
  );
}
