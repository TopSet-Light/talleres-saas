import { useCallback, useLayoutEffect, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { useMe } from '../../auth/providers/session';
import { getEstimatePdf, listEstimates } from '../../estimates/api/estimates';
import { estimateStatuses, pesos } from '../../estimates/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  getWorkOrderBilling,
  getWorkOrderPaymentReceipt,
} from '../api/work-orders';

type Document = {
  id: string;
  title: string;
  description: string;
  filename: string;
  paymentId?: string;
};

function DocumentRow({
  orderId,
  document: doc,
  only,
}: Readonly<{ orderId: string; document: Document; only: boolean }>) {
  const [show, setShow] = useState(false);
  const { paymentId } = doc;
  const load = useCallback(
    (id: string) =>
      paymentId
        ? getWorkOrderPaymentReceipt(orderId, paymentId)
        : getEstimatePdf(id),
    [orderId, paymentId],
  );
  const { result, retry } = useQuery(load, only || show ? doc.id : null);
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
          <DocumentRow
            key={doc.id}
            orderId={id}
            document={doc}
            only={docs.length === 1}
          />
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
}: Readonly<{ pdf: Blob; filename: string }>) {
  const [objectUrl, setObjectUrl] = useState<{ pdf: Blob; href: string }>();

  useLayoutEffect(() => {
    const href = URL.createObjectURL(pdf);
    setObjectUrl({ pdf, href });
    return () => URL.revokeObjectURL(href);
  }, [pdf]);

  if (objectUrl?.pdf !== pdf) return null;

  return (
    <div className="work-order-actions">
      <a
        href={objectUrl.href}
        className="button-link primary"
        target="_blank"
        rel="noopener noreferrer"
      >
        Abrir para imprimir
      </a>
      <a href={objectUrl.href} className="button-link" download={filename}>
        Descargar PDF
      </a>
    </div>
  );
}
