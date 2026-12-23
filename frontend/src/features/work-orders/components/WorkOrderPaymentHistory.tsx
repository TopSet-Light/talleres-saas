import { type ReactNode, useState } from 'react';
import type { ApiError } from '../../../shared/api/http';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { pesos, scaledDecimal } from '../../estimates/lib/format';
import type {
  WorkOrderBilling,
  WorkOrderPayment,
  WorkOrderPaymentAdjustment,
} from '../api/work-orders';
import { signedPesos } from '../lib/billing';
import {
  type AdjustmentValues,
  WorkOrderPaymentAdjustmentDialog,
} from './WorkOrderPaymentAdjustment';
import { ReceiptButton } from './WorkOrderPdf';

const maxAdvanceCents = 99_999_999_999_999n;

export function WorkOrderPaymentHistory({
  billing,
  compact,
  notice,
  highlightLatest,
  openLatest,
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
  /** Junto al formulario de cobro: el último movimiento y sin correcciones. */
  compact: boolean;
  notice: ReactNode;
  highlightLatest: boolean;
  openLatest: boolean;
  canAdjustPayment: boolean;
  editing?: { paymentId: string; type: AdjustmentValues['type'] };
  pending: boolean;
  error?: ApiError;
  onEdit: (paymentId: string, type: AdjustmentValues['type']) => void;
  onBack: () => void;
  onCancel: () => void;
  onAdjust: (payment: WorkOrderPayment, values: AdjustmentValues) => void;
}>) {
  const [expanded, setExpanded] = useState(false);
  const long = compact && billing.payments.length > 2;
  const payments =
    long && !expanded ? billing.payments.slice(0, 1) : billing.payments;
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
    <section
      className="charge-card charge-history"
      aria-labelledby="payments-heading"
    >
      <h2 id="payments-heading">Historial de cobros</h2>
      {notice}
      {billing.payments.length ? (
        <ul className="charge-payments">
          {payments.map((payment) => {
            const adjustments = adjustmentsByPayment.get(payment.id);
            const net = payment.netAmount ?? payment.amount;
            const canDecrease = scaledDecimal(net, 2) > 0n;
            const latest = billing.payments[0].id === payment.id;
            return (
              <li key={payment.id}>
                <strong>
                  {payment.type === 'ADVANCE' ? 'Anticipo' : 'Cobro'} ·{' '}
                  {pesos(payment.amount)}
                </strong>
                <small>
                  {payment.receiptNumber && payment.receiptNumber + ' · '}
                  {payment.method === 'CASH'
                    ? 'Efectivo'
                    : 'Transferencia'} ·{' '}
                  <time dateTime={payment.createdAt}>
                    {formatArgentinaDateTime(payment.createdAt)}
                  </time>
                </small>
                {adjustments && (
                  <>
                    <ul
                      className="charge-adjustments"
                      aria-label="Ajustes de este cobro"
                    >
                      {adjustments.map((adjustment) => (
                        <li key={adjustment.id}>
                          <strong>
                            {adjustment.type === 'REFUND'
                              ? 'Devolución'
                              : 'Corrección'}{' '}
                            · {signedPesos(adjustment.amount)}
                          </strong>
                          <small>
                            <time dateTime={adjustment.createdAt}>
                              {formatArgentinaDateTime(adjustment.createdAt)}
                            </time>
                            {' · '}
                            {adjustment.reason}
                          </small>
                        </li>
                      ))}
                    </ul>
                    <p className="charge-remaining">
                      Importe neto <strong>{pesos(net)}</strong>
                    </p>
                  </>
                )}
                <div className="charge-payment-actions">
                  <ReceiptButton
                    billing={billing}
                    payment={payment}
                    primary={highlightLatest && latest}
                    initiallyOpen={openLatest && latest}
                  />
                  {!compact &&
                    canAdjustPayment &&
                    (canDecrease || canIncrease) && (
                      <button
                        className="billing-button"
                        type="button"
                        disabled={pending || !!editing}
                        onClick={() => onEdit(payment.id, 'CORRECTION')}
                      >
                        Corregir
                      </button>
                    )}
                  {!compact && canAdjustPayment && canDecrease && (
                    <button
                      className="billing-button"
                      data-danger
                      type="button"
                      disabled={pending || !!editing}
                      onClick={() => onEdit(payment.id, 'REFUND')}
                    >
                      Devolver
                    </button>
                  )}
                </div>
                {editing?.paymentId === payment.id && (
                  <WorkOrderPaymentAdjustmentDialog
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
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="billing-note">Todavía no hay movimientos registrados.</p>
      )}
      {long && (
        <button
          className="billing-button"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? 'Mostrar solo el último cobro'
            : 'Ver todos los cobros (' + billing.payments.length + ')'}
        </button>
      )}
    </section>
  );
}
