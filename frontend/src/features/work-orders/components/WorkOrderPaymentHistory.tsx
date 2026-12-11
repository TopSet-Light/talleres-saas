import { useCallback, useState } from 'react';
import type { ApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { pesos, scaledDecimal } from '../../estimates/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  getWorkOrderPaymentReceipt,
  type WorkOrderBilling,
  type WorkOrderPayment,
  type WorkOrderPaymentAdjustment,
} from '../api/work-orders';
import { signedPesos } from '../lib/billing';
import {
  WorkOrderPaymentAdjustmentForm,
  type AdjustmentValues,
} from './WorkOrderPaymentAdjustment';
import { PdfActions } from './WorkOrderPdf';

const maxAdvanceCents = 99_999_999_999_999n;

export function WorkOrderPaymentHistory({
  billing,
  canAdjustPayment,
  editing,
  pending,
  error,
  onEdit,
  onBack,
  onCancel,
  onAdjust,
}: Readonly<{
  billing: WorkOrderBilling;
  canAdjustPayment: boolean;
  editing?: { paymentId: string; type: AdjustmentValues['type'] };
  pending: boolean;
  error?: ApiError;
  onEdit: (paymentId: string, type: AdjustmentValues['type']) => void;
  onBack: () => void;
  onCancel: () => void;
  onAdjust: (payment: WorkOrderPayment, values: AdjustmentValues) => void;
}>) {
  const adjustmentsByPayment = new Map<string, WorkOrderPaymentAdjustment[]>();
  for (const adjustment of billing.adjustments ?? []) {
    const history = adjustmentsByPayment.get(adjustment.paymentId);
    if (history) history.push(adjustment);
    else adjustmentsByPayment.set(adjustment.paymentId, [adjustment]);
  }
  const canIncrease =
    billing.canRegisterPayment &&
    (billing.settlement !== null ||
      scaledDecimal(billing.totalPaid, 2) < maxAdvanceCents);

  return (
    <section className="work-order-panel" aria-labelledby="payments-heading">
      <h2 id="payments-heading">Historial de cobros</h2>
      {billing.payments.length ? (
        <ul className="work-order-records">
          {billing.payments.map((payment) => {
            const adjustments = adjustmentsByPayment.get(payment.id);
            const net = payment.netAmount ?? payment.amount;
            const canDecrease = scaledDecimal(net, 2) > 0n;
            return (
              <li key={payment.id}>
                <strong>
                  {payment.type === 'ADVANCE' ? 'Anticipo' : 'Cobro'} ·{' '}
                  {pesos(payment.amount)}
                </strong>
                <p>
                  {payment.method === 'CASH' ? 'Efectivo' : 'Transferencia'} ·{' '}
                  <time dateTime={payment.createdAt}>
                    {formatArgentinaDateTime(payment.createdAt)}
                  </time>
                </p>
                <div className="work-order-actions">
                  <PaymentReceipt
                    orderId={billing.workOrderId}
                    paymentId={payment.id}
                  />
                  {canAdjustPayment && canDecrease && (
                    <button
                      className="secondary"
                      type="button"
                      disabled={pending || Boolean(editing)}
                      onClick={() => onEdit(payment.id, 'REFUND')}
                    >
                      Devolver cobro
                    </button>
                  )}
                  {canAdjustPayment && (canDecrease || canIncrease) && (
                    <button
                      className="secondary"
                      type="button"
                      disabled={pending || Boolean(editing)}
                      onClick={() => onEdit(payment.id, 'CORRECTION')}
                    >
                      Corregir cobro
                    </button>
                  )}
                </div>
                {editing?.paymentId === payment.id && (
                  <WorkOrderPaymentAdjustmentForm
                    payment={payment}
                    type={editing.type}
                    canDecrease={canDecrease}
                    canIncrease={canIncrease}
                    pending={pending}
                    error={error}
                    onSubmit={(values) => onAdjust(payment, values)}
                    onBack={onBack}
                    onCancel={onCancel}
                  />
                )}
                {adjustments && (
                  <>
                    <p>
                      Importe neto del cobro <strong>{pesos(net)}</strong>
                    </p>
                    <ul aria-label="Ajustes de este cobro">
                      {adjustments.map((adjustment) => (
                        <li key={adjustment.id}>
                          <strong>
                            {adjustment.type === 'REFUND'
                              ? 'Devolución'
                              : 'Corrección'}{' '}
                            · {signedPesos(adjustment.amount)}
                          </strong>
                          <p>
                            <time dateTime={adjustment.createdAt}>
                              {formatArgentinaDateTime(adjustment.createdAt)}
                            </time>
                            {' · '}
                            {adjustment.reason}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted">Todavía no hay movimientos registrados.</p>
      )}
    </section>
  );
}

function PaymentReceipt({
  orderId,
  paymentId,
}: Readonly<{ orderId: string; paymentId: string }>) {
  const [show, setShow] = useState(false);
  return show ? (
    <div className="work-order-main">
      <ReceiptActions orderId={orderId} paymentId={paymentId} />
      <button
        className="secondary"
        type="button"
        onClick={() => setShow(false)}
      >
        Cerrar comprobante
      </button>
    </div>
  ) : (
    <button className="secondary" type="button" onClick={() => setShow(true)}>
      Ver comprobante
    </button>
  );
}

function ReceiptActions({
  orderId,
  paymentId,
}: Readonly<{ orderId: string; paymentId: string }>) {
  const read = useCallback(
    (id: string) => getWorkOrderPaymentReceipt(orderId, id),
    [orderId],
  );
  const { result, retry } = useQuery(read, paymentId);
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
    <PdfActions pdf={result.data} filename={`comprobante-${paymentId}.pdf`} />
  );
}
