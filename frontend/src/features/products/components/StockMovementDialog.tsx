import {
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { ApiError, toApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import type { MovementInput, StockMovement } from '../api/movements';
import { stockOperation, stockQuantity } from '../lib/stock';

const titles = {
  entry: 'Registrar entrada',
  adjustment: 'Ajustar stock',
  return: 'Registrar devolución',
};

export function StockMovementDialog({
  kind,
  scope,
  operations,
  canAllowNegative,
  children,
  onDismiss,
  submit,
  onSaved,
  onPending,
}: Readonly<{
  kind: keyof typeof titles;
  scope: string;
  operations: RefObject<Map<string, string>>;
  canAllowNegative?: boolean;
  children?: ReactNode;
  onDismiss: () => void;
  submit: (
    body: MovementInput & { operationId: string },
  ) => Promise<StockMovement>;
  onSaved: (movement: StockMovement) => void | Promise<void>;
  onPending?: (pending: boolean) => void;
}>) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ReturnType<typeof toApiError>>();
  const [quantityError, setQuantityError] = useState('');
  const [allowNegative, setAllowNegative] = useState(false);
  const adjustment = kind === 'adjustment';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    const quantity = stockQuantity(
      String(data.get('quantity') ?? ''),
      adjustment,
    );
    if (!quantity) {
      setQuantityError(
        adjustment
          ? 'Ingresá una cantidad distinta de cero con hasta tres decimales.'
          : 'Ingresá una cantidad positiva con hasta tres decimales.',
      );
      return;
    }
    const reason = String(data.get('reason') ?? '').trim();
    const negativeStockReason = String(
      data.get('negativeStockReason') ?? '',
    ).trim();
    setQuantityError('');
    setError(undefined);
    if (adjustment && !reason) {
      setError(new ApiError(400, 'Ingresá el motivo del ajuste.'));
      return;
    }
    if (allowNegative && !negativeStockReason) {
      setError(new ApiError(400, 'Ingresá el motivo del stock negativo.'));
      return;
    }
    busy.current = true;
    setPending(true);
    onPending?.(true);
    try {
      await onSaved(
        await stockOperation(
          operations.current,
          scope,
          {
            quantity,
            reason: reason || undefined,
            negativeStockReason: negativeStockReason || undefined,
          },
          submit,
        ),
      );
    } catch (cause) {
      setError(toApiError(cause));
    } finally {
      busy.current = false;
      setPending(false);
      onPending?.(false);
    }
  }

  const confirmButton = (
    <button type="submit" className="primary" disabled={pending}>
      {pending ? 'Guardando…' : 'Confirmar movimiento'}
    </button>
  );
  const returnMovement = kind === 'return';

  return (
    <Modal
      title={titles[kind]}
      eyebrow="Stock"
      size="form"
      dockedForm
      busy={pending}
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form className="product-form" onSubmit={save}>
          {children}
          {error && <Alert tone="error">{error.message}</Alert>}
          <fieldset disabled={pending}>
            <Field
              name="quantity"
              label="Cantidad"
              inputMode={adjustment ? 'text' : 'decimal'}
              maxLength={adjustment ? 14 : 13}
              required
              hint={
                adjustment
                  ? 'Usá una cantidad positiva para sumar o negativa para descontar.'
                  : undefined
              }
              error={quantityError || error?.fields.quantity}
            />
            <Field
              name="reason"
              label={adjustment ? 'Motivo' : 'Motivo (opcional)'}
              required={adjustment}
              maxLength={500}
              error={error?.fields.reason}
            />
            {adjustment &&
              canAllowNegative &&
              error?.code === 'INSUFFICIENT_STOCK' &&
              !allowNegative && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setAllowNegative(true)}
                >
                  Autorizar stock negativo
                </button>
              )}
            {allowNegative && (
              <>
                <Field
                  name="negativeStockReason"
                  label="Motivo del stock negativo"
                  required
                  maxLength={500}
                  error={error?.fields.negativeStockReason}
                />
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setAllowNegative(false)}
                >
                  Quitar autorización
                </button>
              </>
            )}
          </fieldset>
          <div
            className={`workspace-modal-actions${returnMovement ? ' workspace-modal-actions-primary-first' : ''}`}
          >
            {returnMovement && confirmButton}
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            {!returnMovement && confirmButton}
          </div>
        </form>
      )}
    </Modal>
  );
}
