import useMediaQuery from '@mui/material/useMediaQuery';
import { type ReactNode, type SubmitEvent, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { ApiError } from '../../../shared/api/http';
import { Modal } from '../../../shared/ui/Modal';
import { paymentMethods } from '../../billing/components/BillingDialogs';
import { BillingSum, type SumRow } from '../../billing/components/BillingSum';
import { Segments } from '../../billing/components/Segments';
import { useBillingDraft } from '../../billing/components/useBillingDraft';
import { EstimatePriceField } from '../../estimates/components/EstimatePriceField';
import { pesos, scaledDecimal } from '../../estimates/lib/format';
import type {
  PaymentBreakdown,
  SettlementInput,
  WorkOrderBilling,
  WorkOrderItem,
  WorkOrderPaymentMethod,
} from '../api/work-orders';
import { moneyInput } from '../lib/billing';
import {
  ReceiptChecklistSwitch,
  useReceiptChecklist,
} from './ReceiptChecklist';
import { WorkOrderMutationError } from './WorkOrderMutationError';
import {
  absolute,
  itemTypes,
  SettlementCard,
  useSettlementFields,
} from './WorkOrderSettlement';

export type PaymentValues = {
  amount: string;
  method: WorkOrderPaymentMethod;
  workDescription: string;
  settlement?: SettlementInput;
  breakdown?: PaymentBreakdown;
};

function savedTotals(billing: WorkOrderBilling, draftDiscount: bigint) {
  const settlement = billing.settlement;
  const extras = settlement?.supplements ?? [];
  const total =
    billing.total != null
      ? scaledDecimal(billing.total, 2)
      : extras.reduce(
          (sum, extra) => sum + scaledDecimal(extra.amount, 2),
          scaledDecimal(settlement?.total ?? '0', 2),
        );
  const discount = extras.reduce(
    (sum, extra) => sum + scaledDecimal(extra.discount?.amount ?? '0', 2),
    scaledDecimal(settlement?.discount?.amount ?? '0', 2) + draftDiscount,
  );
  return { total, discount };
}

export function WorkOrderPaymentForm({
  billing,
  full,
  items,
  hasChecklist,
  pending,
  error,
  reference,
  customerCard,
  history,
  listUrl,
  onMode,
  onSubmit,
  onSettle,
  onCancel,
  onDraftChange,
}: Readonly<{
  billing: WorkOrderBilling;
  full: boolean;
  items: WorkOrderItem[];
  hasChecklist: boolean;
  pending: boolean;
  error?: ApiError;
  /** Orden y cliente, para reconocerla en la confirmación. */
  reference: string;
  customerCard: ReactNode;
  history: ReactNode;
  listUrl?: string;
  onMode: (mode: 'full' | 'partial') => void;
  onSubmit: (values: PaymentValues) => void;
  onSettle: (initial: SettlementInput) => void;
  onCancel: () => void;
  onDraftChange?: (dirty: boolean) => void;
}>) {
  const { balance, totalPaid, canSettle, settlement } = billing;
  const desktop = useMediaQuery('(min-width: 900px)');
  const paid = scaledDecimal(totalPaid, 2);
  const { include, setInclude } = useReceiptChecklist();
  const form = useRef<HTMLFormElement>(null);
  const [entered, setEntered] = useState('');
  const [description, setDescription] = useState('');
  const [method, setMethod] = useState<WorkOrderPaymentMethod>();
  const [totalChoice, setKnown] = useState<boolean>();
  const quick =
    settlement?.quick && !settlement.concepts?.length ? settlement : null;
  const ask = balance === null && canSettle;
  const {
    fields,
    discountFields,
    discountRows,
    read,
    due,
    dialog,
    hasDraft,
    hasConcepts,
    total: draftTotal,
    totals,
    manual,
    breakdown,
  } = useSettlementFields(quick ? [] : items, totalPaid, undefined, !!quick);
  const detailing = !!quick && hasConcepts;
  const difference = quick ? scaledDecimal(quick.total, 2) - totals.total : 0n;
  const mismatch = detailing && (difference !== 0n || !!totals.error);
  const known = totalChoice ?? hasDraft;
  const combined = ask && (full || known);
  const limit =
    balance !== null ? scaledDecimal(balance, 2) : combined ? due : null;
  const covered = combined && limit !== null && limit <= 0n;
  const amount = full
    ? limit !== null && limit > 0n
      ? limit / 100n + '.' + String(limit % 100n).padStart(2, '0')
      : null
    : moneyInput(entered);
  const remaining =
    limit !== null && amount !== null ? limit - scaledDecimal(amount, 2) : null;
  const [validation, setValidation] = useState('');
  const [confirmation, setConfirmation] = useState<PaymentValues>();
  const draftGuard = useBillingDraft(
    hasDraft ||
      !!(entered || description || method) ||
      totalChoice !== undefined,
    pending,
    onCancel,
    onDraftChange,
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || mismatch || confirmation) return;
    const initial = combined ? read() : undefined;
    if (combined && !initial) {
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLInputElement>('[aria-invalid=true]')
          ?.focus(),
      );
      return;
    }
    const submitter = (event.nativeEvent as globalThis.SubmitEvent).submitter;
    if (initial && (covered || submitter?.getAttribute('name') === 'settle')) {
      onSettle(initial);
      return;
    }
    if (!amount || amount === '0.00')
      setValidation(
        'Ingresá un importe mayor que cero, con hasta dos decimales.',
      );
    else if (!full && remaining !== null && remaining <= 0n)
      setValidation(
        'El cobro parcial debe ser menor al saldo. Para saldarlo, elegí Cobro total.',
      );
    else if (!method) setValidation('Elegí efectivo o transferencia.');
    else
      setConfirmation({
        amount,
        method,
        workDescription: description.trim(),
        settlement: initial,
        breakdown: detailing ? breakdown : undefined,
      });
  }

  const dueLabel =
    limit !== null && limit < 0n ? 'Saldo a favor' : 'Saldo a cobrar';
  const dueValue =
    limit === null ? (
      '—'
    ) : full && !covered ? (
      <output aria-label="Importe a cobrar">{pesos(limit)}</output>
    ) : (
      pesos(absolute(limit))
    );
  let rows: SumRow[];
  if (combined)
    rows = paid
      ? [
          ...discountRows,
          {
            label: 'Total',
            value: draftTotal === null ? '—' : pesos(draftTotal),
          },
          { label: 'Anticipos', value: '−' + pesos(paid) },
          { label: dueLabel, value: dueValue, due: true },
        ]
      : [...discountRows, { label: 'Total', value: dueValue, due: true }];
  else if (balance === null)
    rows = [
      ...(paid ? [{ label: 'Anticipos', value: pesos(paid) }] : []),
      { label: 'Total', value: 'Por definir', due: true },
    ];
  else {
    const saved = savedTotals(
      billing,
      detailing && !mismatch ? totals.discountAmount : 0n,
    );
    rows = [
      ...(saved.discount
        ? [
            { label: 'Subtotal', value: pesos(saved.total + saved.discount) },
            { label: 'Descuento', value: '−' + pesos(saved.discount) },
          ]
        : []),
      { label: 'Total', value: pesos(saved.total) },
      ...(paid ? [{ label: 'Ya cobrado', value: '−' + pesos(paid) }] : []),
      { label: dueLabel, value: dueValue, due: true },
    ];
  }

  const breakdownState =
    totals.error || difference < 0n
      ? 'error'
      : difference > 0n
        ? 'pending'
        : 'matched';

  const methodField = !covered && (
    <label className="field">
      <span>Medio de pago</span>
      <select
        value={method ?? ''}
        onChange={(event) => {
          setMethod(
            (event.target.value || undefined) as
              WorkOrderPaymentMethod | undefined,
          );
          setValidation('');
        }}
        disabled={pending}
      >
        <option value="">Seleccioná un medio de pago</option>
        {paymentMethods.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <div
        className="charge-grid"
        data-view="payment"
        data-settled={!!settlement || undefined}
      >
        <form
          className="charge-form"
          ref={form}
          onSubmit={submit}
          noValidate
          onChange={() => setValidation('')}
        >
          <div className="charge-main">
            {customerCard}
            {settlement && (
              <SettlementCard
                settlement={settlement}
                total={billing.total ?? settlement.total}
              />
            )}
            {ask && !full && (
              <section className="charge-card charge-pricing">
                <fieldset className="charge-question" disabled={pending}>
                  <legend>¿Conocés el importe total?</legend>
                  {([true, false] as const).map((value) => (
                    <label key={String(value)}>
                      <input
                        type="radio"
                        name="known"
                        checked={known === value}
                        onChange={() => setKnown(value)}
                      />
                      {value
                        ? 'Sí, ingresar el total'
                        : 'No, todavía no está definido'}
                    </label>
                  ))}
                  {!known && (
                    <p className="billing-note">
                      Se registra como anticipo y se descuenta al liquidar.
                    </p>
                  )}
                </fieldset>
              </section>
            )}
            {combined && (
              <section className="charge-card charge-pricing">
                <h2>{manual ? 'Total del trabajo' : 'Precios del trabajo'}</h2>
                <fieldset disabled={pending}>
                  {fields}
                  {methodField}
                  {discountFields}
                  <p className="billing-note">
                    Los precios quedan definitivos al confirmar. Los conceptos
                    que agregues acá no modifican la orden ni el stock.
                  </p>
                </fieldset>
              </section>
            )}
            {!settlement && !combined && items.length > 0 && (
              <section className="charge-card charge-pricing">
                <h2>Detalle del trabajo</h2>
                <ul className="charge-items">
                  {items.map((item) => (
                    <li key={item.id}>
                      <span>
                        <strong>{item.description}</strong>
                        <small>
                          {itemTypes[item.type]} · Cantidad{' '}
                          {item.quantity.replace('.', ',')}
                        </small>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {quick && (
              <section className="charge-card charge-breakdown">
                <h2>Desglose opcional</h2>
                <p className="charge-info">
                  Podés cobrar sin detallar. Si agregás conceptos, el total con
                  descuento tiene que ser de{' '}
                  <strong>{pesos(quick.total)}</strong>, sin restar pagos ni
                  sumar complementarias.
                </p>
                <fieldset disabled={pending}>
                  {fields}
                  {methodField}
                  {discountFields}
                </fieldset>
                {detailing && (
                  <div aria-live="polite">
                    {discountRows.length > 0 && (
                      <BillingSum
                        rows={[
                          ...discountRows,
                          { label: 'Total', value: pesos(totals.total) },
                        ]}
                      />
                    )}
                    <p
                      className="charge-breakdown-status"
                      data-state={breakdownState}
                    >
                      {totals.error ||
                        (difference > 0n
                          ? 'Falta detallar ' + pesos(difference)
                          : difference < 0n
                            ? 'Importe excedido en ' + pesos(-difference)
                            : 'El desglose coincide con la liquidación')}
                    </p>
                  </div>
                )}
              </section>
            )}
            {!combined && !quick && !covered && (
              <section className="charge-card charge-pricing">
                {methodField}
              </section>
            )}
            {!covered && (
              <section className="charge-card charge-description">
                <label className="field">
                  <span>
                    {desktop
                      ? 'Descripción del trabajo finalizado (opcional)'
                      : 'Descripción de trabajo realizado (opcional)'}
                  </span>
                  <textarea
                    name="workDescription"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    rows={3}
                    maxLength={4000}
                    disabled={pending}
                    placeholder="Tareas realizadas y verificaciones finales."
                  />
                  <span className="billing-note">
                    Se incluye al final del comprobante.
                  </span>
                </label>
                {hasChecklist && (
                  <ReceiptChecklistSwitch
                    checked={include}
                    onChange={setInclude}
                    disabled={pending}
                  />
                )}
              </section>
            )}
          </div>
          <section
            className="charge-card charge-summary"
            aria-labelledby="charge-summary-heading"
          >
            <h2 id="charge-summary-heading">Resumen del cobro</h2>
            <fieldset disabled={pending}>
              <Segments
                label="Tipo de cobro"
                options={[
                  {
                    value: 'full',
                    label: 'Cobro total',
                    disabled: balance === null && !canSettle,
                  },
                  { value: 'partial', label: 'Cobro parcial' },
                ]}
                value={full ? 'full' : 'partial'}
                onChange={(value) => {
                  setValidation('');
                  onMode(value);
                }}
              />
              <BillingSum live rows={rows} />
              {mismatch && (
                <p className="billing-note">
                  Revisá el desglose antes de registrar el cobro.
                </p>
              )}
              {covered ? (
                <p className="billing-note">
                  El saldo está cubierto. No se registra otro pago.
                </p>
              ) : (
                <>
                  {!full && (
                    <EstimatePriceField
                      label="Importe a cobrar (ARS)"
                      name="amount"
                      value={entered}
                      onChange={setEntered}
                    />
                  )}
                  {!full && remaining !== null && remaining >= 0n && (
                    <p className="charge-remaining" aria-live="polite">
                      Saldo después del cobro{' '}
                      <strong>{pesos(remaining)}</strong>
                    </p>
                  )}
                </>
              )}
              {validation && (
                <p role="alert" className="field-error">
                  {validation}
                </p>
              )}
              <WorkOrderMutationError error={error} />
              <div className="charge-buttons">
                <button
                  type="submit"
                  className="billing-strong"
                  disabled={mismatch}
                >
                  {pending
                    ? 'Guardando…'
                    : covered
                      ? 'Confirmar liquidación'
                      : !combined && balance === null
                        ? 'Registrar anticipo' +
                          (amount ? ' · ' + pesos(amount) : '')
                        : 'Cobrar' + (amount ? ' ' + pesos(amount) : '')}
                </button>
                {combined && !covered && (
                  <button
                    name="settle"
                    type="submit"
                    className="billing-button"
                  >
                    Solo liquidar, sin cobrar
                  </button>
                )}
                {listUrl && !pending ? (
                  <Link className="billing-button" to={listUrl}>
                    Cancelar
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="billing-button"
                    onClick={draftGuard.cancel}
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </fieldset>
          </section>
        </form>
        {history}
      </div>
      {confirmation && (
        <Modal
          title="Confirmar cobro"
          eyebrow="Cobros"
          description="Revisá los datos antes de registrarlo."
          busy={pending}
          onDismiss={() => setConfirmation(undefined)}
        >
          <BillingSum
            rows={[
              { label: 'Orden', value: reference },
              {
                label: 'Medio de pago',
                value:
                  confirmation.method === 'CASH' ? 'Efectivo' : 'Transferencia',
              },
              {
                label: 'Importe',
                value: pesos(confirmation.amount),
                due: true,
              },
            ]}
          />
          <div
            className={`workspace-modal-actions${listUrl ? '' : ' workspace-modal-actions-primary-first'}`}
          >
            {(listUrl ? ['cancel', 'confirm'] : ['confirm', 'cancel']).map(
              (action) =>
                action === 'confirm' ? (
                  <button
                    key="confirm"
                    type="button"
                    onClick={() => {
                      setConfirmation(undefined);
                      onSubmit(confirmation);
                    }}
                  >
                    {desktop ? 'Confirmar cobro' : 'Confirmar'}
                  </button>
                ) : (
                  <button
                    key="cancel"
                    type="button"
                    className="secondary"
                    onClick={() => setConfirmation(undefined)}
                  >
                    Cancelar
                  </button>
                ),
            )}
          </div>
        </Modal>
      )}
      {dialog}
      {draftGuard.dialog}
    </>
  );
}
