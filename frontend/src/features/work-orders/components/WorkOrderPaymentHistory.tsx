import { useState } from 'react';
import type { ApiError } from '../../../shared/api/http';

import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Modal } from '../../../shared/ui/Modal';
import { pesos, scaledDecimal } from '../../estimates/lib/format';

import {
  type WorkOrderBilling,
  type WorkOrderPayment,
  type WorkOrderPaymentAdjustment,
} from '../api/work-orders';
import { signedPesos } from '../lib/billing';
import {
  WorkOrderPaymentAdjustmentForm,
  type AdjustmentValues,
} from './WorkOrderPaymentAdjustment';
import { PaymentReceipt } from './WorkOrderPdf';

const maxAdvanceCents = 99_999_999_999_999n;

export function WorkOrderPaymentHistory({
  billing,
  openLatest,
  historyFirst,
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
  openLatest?: boolean;
  historyFirst?: boolean;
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
  const longHistory = !historyFirst && billing.payments.length > 2;
  const payments =
    longHistory && !expanded ? billing.payments.slice(0, 1) : billing.payments;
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
          {payments.map((payment) => {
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
                  {payment.receiptNumber && payment.receiptNumber + ' · '}
                  {payment.method === 'CASH'
                    ? 'Efectivo'
                    : 'Transferencia'} ·{' '}
                  <time dateTime={payment.createdAt}>
                    {formatArgentinaDateTime(payment.createdAt)}
                  </time>
                </p>
                <div className="work-order-actions payment-history-actions">
                  <PaymentReceipt
                    initiallyOpen={
                      openLatest && billing.payments[0].id === payment.id
                    }
                    billing={billing}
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
                  <Modal
                    title={
                      editing.type === 'REFUND'
                        ? 'Devolver cobro'
                        : 'Corregir cobro'
                    }
                    eyebrow="Cobros"
                    dockedForm
                    busy={pending}
                    onDismiss={onCancel}
                  >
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
                  </Modal>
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
      {longHistory && (
        <button
          className="secondary"
          type="button"
          disabled={pending || !!editing}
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
