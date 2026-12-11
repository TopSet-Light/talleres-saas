import { type RefObject, type SubmitEvent, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { decimalInput, pesos } from '../../estimates/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  createWorkOrderSettlement,
  getWorkOrderBilling,
  registerWorkOrderPayment,
  type SettlementPrice,
  type WorkOrderBilling,
  type WorkOrderDetail,
  type WorkOrderItem,
  type WorkOrderPaymentMethod,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderStatusBadge } from './WorkOrderHeader';
import { WorkOrderMutationError } from './WorkOrderMutationError';

const itemTypes = { SERVICE: 'Mano de obra', PART: 'Repuesto' };
const paymentMethods = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };

function moneyInput(value: FormDataEntryValue | null) {
  const normalized = typeof value === 'string' ? decimalInput(value) : '';
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, cents = ''] = normalized.split('.');
  return `${BigInt(whole)}.${cents.padEnd(2, '0')}`;
}

type Props = Readonly<{
  order: WorkOrderDetail;
  canRegisterPayment: boolean;
  paymentOperations: RefObject<Map<string, string>>;
  onPending: (pending: boolean) => void;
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
  paymentOperations,
  onPending,
}: Props & Readonly<{ initial: WorkOrderBilling }>) {
  const [billing, setBilling] = useState(initial);
  const [showPrices, setShowPrices] = useState(false);
  const [notice, setNotice] = useState('');
  const { run, pending, error, clearError } = useWorkOrderMutation(onPending);
  const { settlement, payments } = billing;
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

  return (
    <>
      {notice && <Alert tone="success">{notice}</Alert>}
      <WorkOrderMutationError error={error} />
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
              pending={pending}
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
              disabled={pending}
              onClick={() => setShowPrices(true)}
            >
              Generar liquidación
            </button>
          ))}
      </section>
      {canRegisterPayment && billing.canRegisterPayment && (
        <section className="work-order-panel" aria-labelledby="payment-heading">
          <h2 id="payment-heading">
            {isAdvance ? 'Registrar anticipo' : 'Registrar cobro'}
          </h2>
          <PaymentForm isAdvance={isAdvance} pending={pending} onSubmit={pay} />
        </section>
      )}
      <section className="work-order-panel" aria-labelledby="payments-heading">
        <h2 id="payments-heading">Historial de cobros</h2>
        {payments.length ? (
          <ul className="work-order-records">
            {payments.map((payment) => (
              <li key={payment.id}>
                <strong>
                  {payment.type === 'ADVANCE' ? 'Anticipo' : 'Cobro'} ·{' '}
                  {pesos(payment.amount)}
                </strong>
                <p>
                  {paymentMethods[payment.method]} ·{' '}
                  <time dateTime={payment.createdAt}>
                    {formatArgentinaDateTime(payment.createdAt)}
                  </time>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Todavía no hay movimientos registrados.</p>
        )}
      </section>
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
