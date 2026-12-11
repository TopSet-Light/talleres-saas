import { type RefObject, type SubmitEvent, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { pesos } from '../../estimates/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  adjustWorkOrderPayment,
  createWorkOrderSettlement,
  getWorkOrderBilling,
  registerWorkOrderPayment,
  type SettlementPrice,
  type WorkOrderBilling,
  type WorkOrderDetail,
  type WorkOrderItem,
  type WorkOrderPayment,
  type WorkOrderPaymentMethod,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { moneyInput } from '../lib/billing';
import { WorkOrderStatusBadge } from './WorkOrderHeader';
import { WorkOrderMutationError } from './WorkOrderMutationError';
import { type AdjustmentValues } from './WorkOrderPaymentAdjustment';
import { WorkOrderPaymentHistory } from './WorkOrderPaymentHistory';

const itemTypes = { SERVICE: 'Mano de obra', PART: 'Repuesto' };

type Props = Readonly<{
  order: WorkOrderDetail;
  canRegisterPayment: boolean;
  canAdjustPayment: boolean;
  paymentOperations: RefObject<Map<string, string>>;
  onPending?: (pending: boolean) => void;
  paymentFirst?: boolean;
}>;

export function WorkOrderBillingPanel(props: Props) {
  const { result, retry } = useQuery(getWorkOrderBilling, props.order.id);
  return (
    <div className="work-order-main">
      <section className="work-order-panel">
        <div className="work-order-status-heading">
          <h2 className="work-order-eyebrow">Estado operativo</h2>
          <WorkOrderStatusBadge status={props.order.status} />
        </div>
      </section>
      {result.status === 'loading' && (
        <output>Cargando liquidación y cobros…</output>
      )}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar la liquidación ni los cobros."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <BillingDetails {...props} initial={result.data} />
      )}
    </div>
  );
}

function BillingDetails({
  order,
  initial,
  canRegisterPayment,
  canAdjustPayment,
  paymentOperations,
  paymentFirst,
  onPending,
}: Props & Readonly<{ initial: WorkOrderBilling }>) {
  const [billing, setBilling] = useState(initial);
  const [showPrices, setShowPrices] = useState(false);
  const [notice, setNotice] = useState('');
  const [adjustment, setAdjustment] = useState<{
    paymentId: string;
    type: AdjustmentValues['type'];
  }>();
  const { run, pending, error, clearError } = useWorkOrderMutation(onPending);
  const { settlement } = billing;
  const billingLocked = pending || Boolean(adjustment);
  const activeItems = (order.items ?? []).filter(
    (item) => item.voidedAt === null,
  );
  const isAdvance = settlement === null;

  function settle(prices: SettlementPrice[]) {
    setNotice('');
    void run(async () => {
      const updated = await createWorkOrderSettlement(order.id, prices);
      setBilling(updated);
      setShowPrices(false);
      setNotice('Liquidación generada.');
    });
  }

  function pay(
    amount: string,
    method: WorkOrderPaymentMethod,
    form: HTMLFormElement,
  ) {
    const signature = `${method}:${amount}`;
    setNotice('');
    void run(async () => {
      const operations = paymentOperations.current;
      const operationId = operations.get(signature) ?? crypto.randomUUID();
      operations.set(signature, operationId);
      const updated = await registerWorkOrderPayment(order.id, {
        operationId,
        amount,
        method,
      });
      operations.delete(signature);
      form.reset();
      setBilling(updated);
      setNotice('Movimiento registrado.');
    });
  }

  function adjust(payment: WorkOrderPayment, values: AdjustmentValues) {
    const signature = JSON.stringify([
      payment.id,
      values.type,
      values.amount,
      values.reason,
    ]);
    setNotice('');
    void run(async () => {
      const operations = paymentOperations.current;
      const operationId = operations.get(signature) ?? crypto.randomUUID();
      operations.set(signature, operationId);
      const updated = await adjustWorkOrderPayment(order.id, payment.id, {
        ...values,
        operationId,
      });
      operations.delete(signature);
      setBilling(updated);
      setAdjustment(undefined);
      setNotice(
        values.type === 'REFUND'
          ? 'Devolución registrada.'
          : 'Corrección registrada.',
      );
    });
  }

  const paymentForm = canRegisterPayment && billing.canRegisterPayment && (
    <section className="work-order-panel" aria-labelledby="payment-heading">
      <h2 id="payment-heading">
        {isAdvance ? 'Registrar anticipo' : 'Registrar cobro'}
      </h2>
      <PaymentForm
        isAdvance={isAdvance}
        pending={billingLocked}
        onSubmit={pay}
      />
    </section>
  );

  return (
    <>
      {notice && <Alert tone="success">{notice}</Alert>}
      {!adjustment && <WorkOrderMutationError error={error} />}
      {paymentFirst && paymentForm}
      <section
        className="work-order-panel"
        aria-labelledby="settlement-heading"
      >
        <h2 id="settlement-heading">
          {settlement ? `Liquidación ${settlement.number}` : 'Liquidación'}
        </h2>
        {settlement ? (
          <>
            <p className="muted">
              {formatArgentinaDateTime(settlement.createdAt)}
            </p>
            <ul className="work-order-records">
              {settlement.items.map((item) => (
                <li key={item.workOrderItemId}>
                  <strong>{item.description}</strong>
                  <p>
                    {[
                      itemTypes[item.type],
                      item.code,
                      `${item.quantity.replace('.', ',')} × ${pesos(item.unitPrice)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p>
                    <strong>{pesos(item.amount)}</strong>
                  </p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="muted">Esta orden todavía no tiene liquidación.</p>
        )}
        <dl className="work-order-reception">
          {settlement && (
            <div>
              <dt>Total liquidado</dt>
              <dd>{pesos(settlement.total)}</dd>
            </div>
          )}
          <div>
            <dt>{isAdvance ? 'Anticipos registrados' : 'Total cobrado'}</dt>
            <dd>{pesos(billing.totalPaid)}</dd>
          </div>
          {billing.balance !== null && (
            <div>
              <dt>Saldo pendiente</dt>
              <dd>{pesos(billing.balance)}</dd>
            </div>
          )}
          {billing.credit !== '0.00' && (
            <div>
              <dt>Saldo a favor</dt>
              <dd>{pesos(billing.credit)}</dd>
            </div>
          )}
        </dl>
        {billing.canSettle && !activeItems.length && (
          <p className="muted">
            Agregá un servicio o repuesto a la orden para poder liquidarla.
          </p>
        )}
        {billing.canSettle &&
          activeItems.length > 0 &&
          (showPrices ? (
            <SettlementForm
              items={activeItems}
              pending={billingLocked}
              onSubmit={settle}
              onCancel={() => {
                clearError();
                setShowPrices(false);
              }}
            />
          ) : (
            <button
              className="work-order-next"
              type="button"
              disabled={billingLocked}
              onClick={() => setShowPrices(true)}
            >
              Generar liquidación
            </button>
          ))}
      </section>
      {!paymentFirst && paymentForm}
      <WorkOrderPaymentHistory
        billing={billing}
        canAdjustPayment={canAdjustPayment}
        pending={pending}
        editing={adjustment}
        error={error}
        onEdit={(paymentId, type) => {
          clearError();
          setNotice('');
          setAdjustment({ paymentId, type });
        }}
        onBack={clearError}
        onCancel={() => {
          clearError();
          setAdjustment(undefined);
        }}
        onAdjust={adjust}
      />
    </>
  );
}

function SettlementForm({
  items,
  pending,
  onSubmit,
  onCancel,
}: Readonly<{
  items: WorkOrderItem[];
  pending: boolean;
  onSubmit: (items: SettlementPrice[]) => void;
  onCancel: () => void;
}>) {
  const [invalidItem, setInvalidItem] = useState<string>();
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    const prices: SettlementPrice[] = [];
    for (const item of items) {
      const unitPrice = moneyInput(values.get(item.id));
      if (unitPrice === null) {
        setInvalidItem(item.id);
        return;
      }
      prices.push({ workOrderItemId: item.id, unitPrice });
    }
    setInvalidItem(undefined);
    onSubmit(prices);
  }

  return (
    <form className="work-order-rule" onSubmit={submit} noValidate>
      <fieldset className="work-order-main" disabled={pending}>
        <legend>Precios unitarios definitivos (ARS)</legend>
        {items.map((item) => (
          <label className="field" key={item.id}>
            <span>
              {item.description} · {itemTypes[item.type]} · Cantidad{' '}
              {item.quantity.replace('.', ',')}
            </span>
            <input
              name={item.id}
              inputMode="decimal"
              placeholder="0,00"
              required
              aria-label={`Precio unitario de ${item.description}`}
              aria-invalid={invalidItem === item.id || undefined}
              aria-describedby={
                invalidItem === item.id ? 'invalid-settlement-price' : undefined
              }
            />
          </label>
        ))}
        {invalidItem && (
          <p className="field-error" role="alert" id="invalid-settlement-price">
            Ingresá un precio no negativo, con hasta dos decimales.
          </p>
        )}
        <div className="intake-actions">
          <button type="submit">
            {pending ? 'Guardando…' : 'Confirmar liquidación'}
          </button>
          <button type="button" className="secondary" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function PaymentForm({
  isAdvance,
  pending,
  onSubmit,
}: Readonly<{
  isAdvance: boolean;
  pending: boolean;
  onSubmit: (
    amount: string,
    method: WorkOrderPaymentMethod,
    form: HTMLFormElement,
  ) => void;
}>) {
  const [validation, setValidation] = useState<'amount' | 'method'>();
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const amount = moneyInput(values.get('amount'));
    const method = values.get('method');
    if (amount === null || amount === '0.00') {
      setValidation('amount');
    } else if (method !== 'CASH' && method !== 'TRANSFER') {
      setValidation('method');
    } else {
      setValidation(undefined);
      onSubmit(amount, method, form);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <fieldset className="work-order-main" disabled={pending}>
        <label className="field">
          <span>Importe (ARS)</span>
          <input
            name="amount"
            inputMode="decimal"
            placeholder="0,00"
            required
            aria-invalid={validation === 'amount' || undefined}
            aria-describedby={
              validation === 'amount' ? 'invalid-payment-field' : undefined
            }
          />
        </label>
        <label className="field">
          <span>Medio de pago</span>
          <select
            name="method"
            required
            aria-invalid={validation === 'method' || undefined}
            aria-describedby={
              validation === 'method' ? 'invalid-payment-field' : undefined
            }
          >
            <option value="">Elegí un medio de pago</option>
            <option value="CASH">Efectivo</option>
            <option value="TRANSFER">Transferencia</option>
          </select>
        </label>
        {validation && (
          <p className="field-error" role="alert" id="invalid-payment-field">
            {validation === 'amount'
              ? 'Ingresá un importe mayor que cero, con hasta dos decimales.'
              : 'Elegí efectivo o transferencia.'}
          </p>
        )}
        <button className="work-order-next" type="submit">
          {pending
            ? 'Guardando…'
            : isAdvance
              ? 'Guardar anticipo'
              : 'Guardar cobro'}
        </button>
      </fieldset>
    </form>
  );
}
