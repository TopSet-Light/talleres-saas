import { type SubmitEvent, useId, useState } from 'react';
import type { ApiError } from '../../../shared/api/http';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Modal } from '../../../shared/ui/Modal';
import { BillingSum } from '../../billing/components/BillingSum';
import { Segments } from '../../billing/components/Segments';
import { EstimatePriceField } from '../../estimates/components/EstimatePriceField';
import { pesos } from '../../estimates/lib/format';
import type {
  WorkOrderPayment,
  WorkOrderPaymentAdjustmentInput,
} from '../api/work-orders';
import { moneyInput, signedPesos } from '../lib/billing';
import { WorkOrderMutationError } from './WorkOrderMutationError';

export type AdjustmentValues = Omit<
  WorkOrderPaymentAdjustmentInput,
  'operationId'
>;

export function WorkOrderPaymentAdjustmentDialog({
  payment,
  type,
  canDecrease,
  canIncrease,
  pending,
  error,
  onSubmit,
  onBack,
  onCancel,
}: Readonly<{
  payment: WorkOrderPayment;
  type: AdjustmentValues['type'];
  canDecrease: boolean;
  canIncrease: boolean;
  pending: boolean;
  error?: ApiError;
  onSubmit: (values: AdjustmentValues) => void;
  onBack: () => void;
  onCancel: () => void;
}>) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [direction, setDirection] = useState<'decrease' | 'increase'>(
    canDecrease ? 'decrease' : 'increase',
  );
  const [review, setReview] = useState<AdjustmentValues>();
  const [validation, setValidation] = useState<{
    field: 'amount' | 'reason';
    message: string;
  }>();
  const errorId = useId();
  const refund = type === 'REFUND';

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (review) {
      onSubmit(review);
      return;
    }
    const normalized = moneyInput(amount);
    if (normalized === null || normalized === '0.00') {
      setValidation({
        field: 'amount',
        message: 'Ingresá un importe mayor que cero, con hasta dos decimales.',
      });
      return;
    }
    const trimmedReason = reason.trim();
    if (!trimmedReason || trimmedReason.length > 500) {
      setValidation({
        field: 'reason',
        message: 'Ingresá un motivo de 1 a 500 caracteres.',
      });
      return;
    }
    setValidation(undefined);
    setReview({
      type,
      amount:
        !refund && direction === 'decrease' ? `-${normalized}` : normalized,
      reason: trimmedReason,
    });
  }

  const title = refund
    ? review
      ? 'Revisar devolución'
      : 'Devolver cobro'
    : review
      ? 'Revisar corrección'
      : 'Corregir cobro';
  return (
    <Modal
      title={title}
      eyebrow="Cobros"
      description={
        review
          ? 'Último paso antes de registrarla.'
          : (payment.receiptNumber ??
            (payment.type === 'ADVANCE' ? 'Anticipo' : 'Cobro'))
      }
      busy={pending}
      hasDraft={!!(amount || reason)}
      onDismiss={onCancel}
    >
      {(dismiss) => (
        <form className="charge-stack" onSubmit={submit} noValidate>
          {review ? (
            <>
              <BillingSum
                rows={[
                  { label: 'Motivo', value: review.reason },
                  {
                    label: 'Ajuste al total cobrado',
                    value: signedPesos(
                      refund ? `-${review.amount}` : review.amount,
                    ),
                    due: true,
                  },
                ]}
              />
              <WorkOrderMutationError error={error} />
            </>
          ) : (
            <>
              <BillingSum
                rows={[
                  {
                    label:
                      payment.type === 'ADVANCE'
                        ? 'Anticipo original'
                        : 'Cobro original',
                    value: pesos(payment.amount),
                  },
                  {
                    label: 'Medio y fecha',
                    value:
                      (payment.method === 'CASH'
                        ? 'Efectivo'
                        : 'Transferencia') +
                      ' · ' +
                      formatArgentinaDateTime(payment.createdAt),
                  },
                ]}
              />
              {!refund && (
                <div className="billing-choice">
                  <span>Sentido de la corrección</span>
                  <Segments
                    label="Sentido de la corrección"
                    options={[
                      ...(canDecrease
                        ? [{ value: 'decrease' as const, label: 'Reducir' }]
                        : []),
                      ...(canIncrease
                        ? [{ value: 'increase' as const, label: 'Aumentar' }]
                        : []),
                    ]}
                    value={direction}
                    onChange={setDirection}
                  />
                </div>
              )}
              <EstimatePriceField
                label={
                  refund
                    ? 'Importe a devolver (ARS)'
                    : 'Importe del ajuste (ARS)'
                }
                name="amount"
                value={amount}
                error={
                  validation?.field === 'amount'
                    ? validation.message
                    : undefined
                }
                onChange={setAmount}
              />
              <label className="field">
                <span>Motivo del ajuste</span>
                <textarea
                  value={reason}
                  rows={3}
                  maxLength={500}
                  onChange={(event) => setReason(event.target.value)}
                  aria-invalid={validation?.field === 'reason' || undefined}
                  aria-describedby={
                    validation?.field === 'reason' ? errorId : undefined
                  }
                  required
                />
              </label>
              {validation?.field === 'reason' && (
                <p className="field-error" id={errorId}>
                  {validation.message}
                </p>
              )}
            </>
          )}
          <div className="workspace-modal-actions billing-confirm-actions">
            <button type="submit" disabled={pending}>
              {pending ? 'Guardando…' : review ? 'Confirmar' : 'Revisar'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => {
                if (review) {
                  setReview(undefined);
                  onBack();
                } else dismiss();
              }}
            >
              {review ? 'Editar ajuste' : 'Cancelar'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
