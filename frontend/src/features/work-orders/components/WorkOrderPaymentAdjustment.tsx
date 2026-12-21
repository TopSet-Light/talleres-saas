import { type SubmitEvent, useId, useState } from 'react';
import type { ApiError } from '../../../shared/api/http';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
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

export function WorkOrderPaymentAdjustmentForm({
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
  const [direction, setDirection] = useState(
    canDecrease ? 'decrease' : 'increase',
  );
  const [review, setReview] = useState<AdjustmentValues>();
  const [validation, setValidation] = useState<{
    field: 'amount' | 'reason';
    message: string;
  }>();
  const headingId = useId();
  const errorId = useId();
  const refund = type === 'REFUND';
  const title = refund ? 'Devolución' : 'Corrección';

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

  return (
    <form
      className="work-order-adjustment"
      aria-labelledby={headingId}
      onSubmit={submit}
      noValidate
    >
      <h3 id={headingId}>
        {review ? `Revisar ${title.toLowerCase()}` : title}
      </h3>
      <p>
        {payment.type === 'ADVANCE' ? 'Anticipo original' : 'Cobro original'} ·{' '}
        {pesos(payment.amount)} ·{' '}
        {payment.method === 'CASH' ? 'Efectivo' : 'Transferencia'} ·{' '}
        {formatArgentinaDateTime(payment.createdAt)}
      </p>
      <fieldset className="work-order-main" disabled={pending}>
        {review ? (
          <>
            <dl className="work-order-reception">
              <div>
                <dt>Ajuste al total cobrado</dt>
                <dd>
                  {signedPesos(refund ? `-${review.amount}` : review.amount)}
                </dd>
              </div>
              <div>
                <dt>Motivo</dt>
                <dd>{review.reason}</dd>
              </div>
            </dl>
            <WorkOrderMutationError error={error} />
          </>
        ) : (
          <>
            {!refund && (
              <label className="field">
                <span>Sentido de la corrección</span>
                <select
                  value={direction}
                  onChange={(event) => setDirection(event.target.value)}
                >
                  {canDecrease && (
                    <option value="decrease">Reducir el cobro</option>
                  )}
                  {canIncrease && (
                    <option value="increase">Aumentar el cobro</option>
                  )}
                </select>
              </label>
            )}
            <label className="field">
              <span>Importe del ajuste (ARS)</span>
              <input
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                aria-invalid={validation?.field === 'amount' || undefined}
                aria-describedby={
                  validation?.field === 'amount' ? errorId : undefined
                }
                required
              />
            </label>
            <label className="field">
              <span>Motivo del ajuste</span>
              <textarea
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                aria-invalid={validation?.field === 'reason' || undefined}
                aria-describedby={
                  validation?.field === 'reason' ? errorId : undefined
                }
                required
              />
            </label>
            {validation && (
              <p className="field-error" role="alert" id={errorId}>
                {validation.message}
              </p>
            )}
          </>
        )}
      </fieldset>
      <div className="workspace-modal-actions">
        <button
          type="button"
          className="secondary"
          disabled={pending}
          onClick={onCancel}
        >
          Cancelar ajuste
        </button>
        {review && (
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() => {
              setReview(undefined);
              onBack();
            }}
          >
            Editar ajuste
          </button>
        )}
        <button type="submit" disabled={pending}>
          {pending
            ? 'Guardando…'
            : review
              ? `Confirmar ${title.toLowerCase()}`
              : 'Revisar ajuste'}
        </button>
      </div>
    </form>
  );
}
