import InfoOutlined from '@mui/icons-material/InfoOutlined';
import { EstimateTotals } from '../../estimates/components/EstimateLayout';
import { DiscountFields } from '../../estimates/components/DiscountFields';
import { Modal } from '../../../shared/ui/Modal';
import '../../estimates/styles/estimates.css';
import { ConceptList } from '../../estimates/components/ConceptList';
import { EstimateItemDialog } from '../../estimates/components/EstimateItemDialog';
import {
  discountTotals,
  MAX_ESTIMATE_ITEMS,
  type DiscountDraft,
  itemAmount,
  type DraftItem,
} from '../../estimates/lib/editor';
import { estimateItemTypes } from '../../estimates/lib/format';
import type { EstimateItemInput } from '../../estimates/api/estimates';
import { Field } from '../../../shared/ui/Field';
import '../../billing/styles/billing.css';
import {
  type ReactNode,
  type RefObject,
  type SubmitEvent,
  useState,
} from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { Link } from 'react-router';
import { pesos, scaledDecimal } from '../../estimates/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  adjustWorkOrderPayment,
  createWorkOrderSettlement,
  createSupplement,
  getWorkOrderBilling,
  registerWorkOrderPayment,
  type SettlementPrice,
  type SettlementInput,
  type PaymentBreakdown,
  type WorkOrderBilling,
  type WorkOrderDetail,
  type WorkOrderItem,
  type WorkOrderPayment,
  type WorkOrderPaymentMethod,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { moneyInput } from '../lib/billing';
import { hasChecklist } from '../lib/inspection';
import {
  ReceiptChecklistSwitch,
  useReceiptChecklist,
} from './ReceiptChecklist';
import { FinancialStatus } from './FinancialStatus';
import { WorkOrderStatusBadge } from './WorkOrderHeader';
import { WorkOrderMutationError } from './WorkOrderMutationError';
import { type AdjustmentValues } from './WorkOrderPaymentAdjustment';
import { WorkOrderPaymentHistory } from './WorkOrderPaymentHistory';

const itemTypes = { SERVICE: 'Servicio / mano de obra', PART: 'Repuesto' };

type Props = Readonly<{
  order: WorkOrderDetail;
  canRegisterPayment: boolean;
  canAdjustPayment: boolean;
  paymentOperations: RefObject<Map<string, string>>;
  onPending?: (pending: boolean) => void;
  identity?: { customer?: string; vehicle?: string; orderLink: ReactNode };
  intent?: string;
  listUrl?: string;
}>;

export function WorkOrderBillingPanel(props: Props) {
  const { result, retry } = useQuery(getWorkOrderBilling, props.order.id);
  return (
    <div className="work-order-main">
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

function revealStep(node: HTMLElement | null) {
  node?.scrollIntoView?.({ block: 'nearest' });
}

function BillingDetails({
  order,
  initial,
  identity,
  canRegisterPayment,
  canAdjustPayment,
  paymentOperations,
  intent,
  listUrl,
  onPending,
}: Props & Readonly<{ initial: WorkOrderBilling }>) {
  const [billing, setBilling] = useState(initial);
  const [mode, setMode] = useState<'full' | 'partial' | 'supplement' | null>(
    () => {
      if (
        intent === '#complementaria' &&
        initial.settlement &&
        order.status !== 'CANCELLED'
      )
        return 'supplement';
      if (
        intent === '#parcial' ||
        intent === '#liquidar-parcial' ||
        (intent === '#registrar-cobro' &&
          !initial.settlement &&
          !initial.canSettle)
      )
        return 'partial';
      if (
        intent === '#liquidar' ||
        initial.settlement ||
        (identity &&
          initial.canSettle &&
          !['#historial', '#comprobante'].includes(intent ?? ''))
      )
        return 'full';
      return null;
    },
  );
  const [paymentSaved, setPaymentSaved] = useState(false);
  const historyFirst = intent === '#historial' || intent === '#comprobante';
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

  const supplements = settlement?.supplements ?? [];
  const currentTotal = billing.total ?? settlement?.total;
  function settle(prices: SettlementInput) {
    setNotice('');
    void run(async () => {
      let updated: WorkOrderBilling;
      if (settlement && 'description' in prices) {
        const signature = JSON.stringify([
          'supplement',
          supplements.length,
          prices.description,
          prices.total,
          prices.concepts,
          prices.discount,
        ]);
        const operations = paymentOperations.current;
        const operationId = operations.get(signature) ?? crypto.randomUUID();
        operations.set(signature, operationId);
        updated = await createSupplement(order.id, {
          ...prices,
          operationId,
          expectedCount: supplements.length,
        });
        operations.delete(signature);
      } else {
        updated = await createWorkOrderSettlement(order.id, prices);
      }
      setPaymentSaved(false);
      setBilling(updated);
      setMode('full');
      setNotice(
        settlement
          ? 'Liquidación complementaria registrada.'
          : updated.balance === '0.00'
            ? 'Liquidación saldada.'
            : 'Liquidación generada.',
      );
    });
  }

  function pay(
    amount: string,
    method: WorkOrderPaymentMethod,
    form: HTMLFormElement,
    initialSettlement?: SettlementInput,
    breakdown?: PaymentBreakdown,
  ) {
    const workDescription = String(
      new FormData(form).get('workDescription') ?? '',
    ).trim();
    const signature = JSON.stringify([
      'payment',
      mode,
      billing.balance,
      method,
      amount,
      workDescription,
      initialSettlement,
      breakdown,
    ]);
    setNotice('');
    void run(async () => {
      const operations = paymentOperations.current;
      const operationId = operations.get(signature) ?? crypto.randomUUID();
      operations.set(signature, operationId);
      const updated = await registerWorkOrderPayment(
        order.id,
        {
          operationId,
          mode:
            mode === 'full'
              ? 'full'
              : initialSettlement || settlement
                ? 'partial'
                : 'advance',
          amount,
          method,
          ...(breakdown ? { breakdown } : {}),
          ...(workDescription ? { workDescription } : {}),
        },
        initialSettlement,
      );
      operations.delete(signature);
      form.reset();
      setBilling(updated);
      setPaymentSaved(true);
      if (updated.balance === '0.00') {
        setNotice('Cobro completado. La liquidación quedó saldada.');
      } else
        setNotice(
          updated.balance
            ? 'Cobro registrado. Saldo pendiente: ' + pesos(updated.balance)
            : 'Movimiento registrado.',
        );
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
      setPaymentSaved(false);
      setNotice(
        values.type === 'REFUND'
          ? 'Devolución registrada.'
          : 'Corrección registrada.',
      );
    });
  }

  function choose(next: typeof mode) {
    setNotice('');
    clearError();
    setPaymentSaved(false);
    setMode(next);
  }
  const canPay =
    canRegisterPayment &&
    billing.canRegisterPayment &&
    order.status !== 'CANCELLED';
  const prices = (extra: boolean) => (
    <SettlementForm
      items={extra ? [] : activeItems}
      previousTotal={extra ? currentTotal : undefined}
      paid={billing.totalPaid}
      pending={billingLocked}
      onSubmit={settle}
      onCancel={() => choose(null)}
    />
  );
  const modes = (
    <div className="billing-modes" role="group" aria-label="Tipo de cobro">
      {(['full', 'partial'] as const).map((value) => (
        <button
          key={value}
          type="button"
          disabled={
            billingLocked ||
            (value === 'full' && isAdvance && !billing.canSettle)
          }
          className={(mode ?? 'full') === value ? 'primary' : 'secondary'}
          aria-pressed={mode === value}
          onClick={() => choose(value)}
        >
          {value === 'full' ? 'Cobro total' : 'Cobro parcial'}
        </button>
      ))}
    </div>
  );
  const [showDetails, setShowDetails] = useState(false);
  const collecting = mode !== 'supplement' && canPay;
  const detail = (
    <section className="work-order-panel" aria-labelledby="settlement-heading">
      <h2 id="settlement-heading">
        {settlement ? `Liquidación ${settlement.number}` : 'Liquidación'}
      </h2>
      {settlement ? (
        <>
          <p className="muted">
            {formatArgentinaDateTime(settlement.createdAt)}
          </p>
          <FrozenConcepts rows={settlement.concepts} />
          {settlement.discount && (
            <p>Descuento · −{pesos(settlement.discount.amount)}</p>
          )}
          {settlement.items.length > 3 && (
            <button
              type="button"
              className="secondary"
              aria-expanded={showDetails}
              onClick={() => setShowDetails(!showDetails)}
            >
              {showDetails ? 'Ocultar' : 'Ver'} detalle ·{' '}
              {settlement.items.length} conceptos
            </button>
          )}
          {(settlement.items.length <= 3 || showDetails) && (
            <ul className="work-order-records">
              {settlement.manualDescription && (
                <li>
                  <strong>
                    {settlement.quick
                      ? 'Sin desglose'
                      : settlement.manualDescription}
                  </strong>
                  <p>{pesos(settlement.total)}</p>
                </li>
              )}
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
          )}
          {supplements.length > 0 && (
            <>
              <p>Liquidación original · {pesos(settlement.total)}</p>
              <h3>Liquidaciones complementarias</h3>
              <ul className="work-order-records">
                {supplements.map((extra) => (
                  <li key={extra.id}>
                    <strong>
                      {extra.number} · {extra.description}
                    </strong>
                    <p>
                      {formatArgentinaDateTime(extra.createdAt)} ·{' '}
                      {pesos(extra.amount)}
                    </p>
                    <FrozenConcepts rows={extra.concepts} />
                    {extra.discount && (
                      <p>Descuento · −{pesos(extra.discount.amount)}</p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <p className="muted">Esta orden todavía no tiene liquidación.</p>
      )}
      <dl className="work-order-reception">
        {settlement && (
          <div>
            <dt>Total liquidado</dt>
            <dd>{pesos(currentTotal ?? settlement.total)}</dd>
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
      {order.status === 'CANCELLED' && (
        <p className="muted">
          La orden está cancelada. No admite nuevos cargos ni cobros.
        </p>
      )}
      {((settlement && order.status !== 'CANCELLED') ||
        (billing.canSettle && !canPay)) &&
        (mode === 'supplement' || (!canPay && mode === 'full' && isAdvance) ? (
          prices(!!settlement)
        ) : (
          <button
            className="work-order-next"
            type="button"
            disabled={billingLocked}
            onClick={() => choose(settlement ? 'supplement' : 'full')}
          >
            {settlement
              ? 'Agregar liquidación complementaria'
              : 'Generar liquidación'}
          </button>
        ))}
    </section>
  );
  const history = (
    <WorkOrderPaymentHistory
      billing={billing}
      historyFirst={historyFirst}
      openLatest={intent === '#comprobante'}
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
  );
  const contact = billing.contact;
  const vehicle = contact?.vehicle;
  const customerCard = (
    <section className="work-order-panel charge-identity">
      {identity && (
        <>
          <div className="charge-card-title">
            <h2>Cliente y vehículo</h2>
            {identity.orderLink}
          </div>
          <div className="charge-fields">
            <Field
              label="Cliente registrado"
              name="registeredCustomer"
              readOnly
              value={
                identity.customer ??
                contact?.customer.name ??
                contact?.customer.phone ??
                'Sin datos'
              }
            />
            <Field
              label="Vehículo"
              name="registeredVehicle"
              readOnly
              value={
                identity.vehicle ??
                ([vehicle?.brand, vehicle?.model, vehicle?.plate]
                  .filter(Boolean)
                  .join(' ') ||
                  'Sin datos')
              }
            />
          </div>
        </>
      )}
      <div className="billing-state-pair">
        <div>
          <h2 className="work-order-eyebrow">Estado operativo</h2>
          <WorkOrderStatusBadge status={order.status} />
        </div>
        <div>
          <h2 className="work-order-eyebrow">Estado de cobro</h2>
          <FinancialStatus item={billing} />
        </div>
      </div>
    </section>
  );
  const editingPayment = collecting && !!mode && !historyFirst;
  const showHistoryAbove =
    historyFirst ||
    paymentSaved ||
    (!editingPayment && mode !== 'supplement' && billing.payments.length > 0);
  return (
    <>
      {identity && (
        <header className="billing-heading charge-heading">
          <span className="work-order-eyebrow">
            Liquidaciones / {editingPayment ? 'Registro' : 'Detalle'}
          </span>
          <h1>
            {editingPayment
              ? 'Registrar cobro'
              : mode === 'supplement'
                ? 'Liquidación complementaria'
                : 'Detalle de liquidación'}
          </h1>
          <p>Orden de trabajo · {order.number}</p>
        </header>
      )}
      {!editingPayment && customerCard}
      {notice && (
        <div className="work-order-actions" ref={revealStep}>
          <Alert tone="success">{notice}</Alert>
        </div>
      )}
      {showHistoryAbove && history}
      {!adjustment && <WorkOrderMutationError error={error} />}

      {collecting && mode ? (
        <PaymentForm
          key={billing.payments.length + ':' + billing.balance}
          customerCard={editingPayment ? customerCard : null}
          showTitle={!identity}
          detail={settlement ? detail : null}
          modes={modes}
          billing={billing}
          full={mode === 'full'}
          items={activeItems}
          hasChecklist={hasChecklist(order.inspection)}
          pending={billingLocked}
          onSubmit={pay}
          onSettle={settle}
          onCancel={() => choose(null)}
          listUrl={listUrl}
        />
      ) : (
        <>
          {collecting && (
            <section className="work-order-panel">
              <h2>Registrar cobro</h2>
              {modes}
            </section>
          )}
          {detail}
        </>
      )}
      {!showHistoryAbove && history}
    </>
  );
}

function FrozenConcepts({ rows }: Readonly<{ rows?: EstimateItemInput[] }>) {
  if (!rows?.length) return null;
  return (
    <ul className="work-order-records">
      {rows.map((row, index) => (
        <li key={index}>
          <strong>{row.description}</strong>
          <p>
            {[
              estimateItemTypes[row.type],
              row.code,
              row.quantity.replace('.', ',') + ' × ' + pesos(row.unitPrice),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <strong>{pesos(itemAmount(row))}</strong>
        </li>
      ))}
    </ul>
  );
}

function PaymentMethods({
  method,
  onChange,
}: Readonly<{
  method?: WorkOrderPaymentMethod;
  onChange?: (value: WorkOrderPaymentMethod) => void;
}>) {
  return (
    <label className="field">
      <span>Medio de pago</span>
      <select
        name="method"
        defaultValue={method ?? ''}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (value === 'CASH' || value === 'TRANSFER') onChange?.(value);
        }}
      >
        <option value="" disabled>
          Elegí un medio de pago
        </option>
        <option value="CASH">Efectivo</option>
        <option value="TRANSFER">Transferencia</option>
      </select>
    </label>
  );
}

function useSettlementFields(
  items: WorkOrderItem[],
  paid: string,
  previousTotal?: string,
  preview = true,
  breakdownOnly = false,
) {
  const [values, setValues] = useState<Record<string, string>>({});
  const lines = items.map((item) => {
    const price = moneyInput(values[item.id] ?? '');
    // Cantidades en milésimas y precios en centavos. Redondear cada línea como la API.
    return price === null
      ? null
      : (scaledDecimal(item.quantity, 3) * scaledDecimal(price, 2) + 500n) /
          1000n;
  });
  const [rows, setRows] = useState<DraftItem[]>([]);
  const [editing, setEditing] = useState<DraftItem | 'new' | null>(null);
  const [quick, setQuick] = useState(false);
  const manual = !items.length && quick;
  const conceptTotal = rows.reduce(
    (sum, row) => sum + itemAmount(row.input),
    0n,
  );
  const concepts = rows.map((row) => row.input);

  const manualTotal = moneyInput(values.manualTotal ?? '');
  const additional = previousTotal !== undefined;
  const subtotal = manual
    ? manualTotal === null
      ? null
      : scaledDecimal(manualTotal, 2)
    : (!items.length && !rows.length) || lines.includes(null)
      ? null
      : lines.reduce<bigint>((sum, line) => sum + (line ?? 0n), conceptTotal);
  const [method, setMethod] = useState<WorkOrderPaymentMethod>();
  const [draft, setDraft] = useState<DiscountDraft>({
    discountType: '',
    discountValue: '',
  });
  const totals = discountTotals(subtotal ?? 0n, draft);
  const discount = totals.discount ? { discount: totals.discount } : {};
  const discountError =
    totals.error ||
    (totals.total === 0n && !!subtotal && (manual || additional)
      ? 'El total con descuento debe ser mayor que cero.'
      : '');
  const total =
    subtotal === null || discountError
      ? null
      : totals.total + scaledDecimal(previousTotal ?? '0.00', 2);
  const due = total === null ? null : total - scaledDecimal(paid, 2);
  const [invalidItem, setInvalidItem] = useState<string>();
  function read(values: FormData): SettlementInput | undefined {
    if (discountError && subtotal !== null) {
      setInvalidItem('discount');
      return;
    }
    if (manual) {
      const description = String(values.get('description') ?? '').trim();
      if (!description) {
        setInvalidItem('description');
        return;
      }
      if (!manualTotal || manualTotal === '0.00') {
        setInvalidItem('manualTotal');
        return;
      }
      setInvalidItem(undefined);
      return { description, total: manualTotal, ...discount };
    }
    if (!items.length && (!subtotal || !concepts.length)) {
      setInvalidItem('concepts');
      return;
    }
    if (subtotal !== null && subtotal > 99999999999999n) {
      setInvalidItem('limit');
      return;
    }
    if (additional && subtotal !== null) {
      setInvalidItem(undefined);
      return {
        description:
          concepts.length === 1
            ? Array.from(concepts[0].description).slice(0, 300).join('')
            : concepts.length + ' conceptos adicionales',
        total: subtotal / 100n + '.' + String(subtotal % 100n).padStart(2, '0'),
        concepts,
        ...discount,
      };
    }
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
    return {
      ...discount,
      items: prices,
      ...(concepts.length ? { concepts } : {}),
    };
  }

  const fields = (
    <fieldset className="work-order-main">
      {additional && <legend>Nueva liquidación complementaria</legend>}
      {items.length > 0 && <legend>Precios unitarios definitivos (ARS)</legend>}
      {manual && (
        <>
          <p className="muted">
            {additional
              ? 'Ingresá solo el importe adicional. Se suma al total anterior sin modificar los comprobantes emitidos.'
              : 'Ingresá el total del trabajo antes de descontar anticipos. El concepto figurará en el comprobante sin modificar la orden ni el stock.'}
          </p>
          <label className="field">
            <span>Concepto</span>
            <input
              name="description"
              value={values.description ?? ''}
              onChange={(e) =>
                setValues({ ...values, description: e.target.value })
              }
              maxLength={300}
              required
              placeholder="Ej. Diagnóstico y mano de obra"
              aria-invalid={invalidItem === 'description' || undefined}
            />
          </label>
          <label className="field">
            <span>
              {additional
                ? 'Importe adicional (ARS)'
                : 'Total del trabajo (ARS)'}
            </span>
            <input
              name="manualTotal"
              value={values.manualTotal ?? ''}
              inputMode="decimal"
              required
              placeholder="0,00"
              onChange={(e) =>
                setValues({ ...values, manualTotal: e.target.value })
              }
              aria-invalid={invalidItem === 'manualTotal' || undefined}
            />
          </label>
        </>
      )}
      {items.map((item, index) => (
        <label className="field billing-price" key={item.id}>
          <span>
            {item.description} · {itemTypes[item.type]} · Cantidad{' '}
            {item.quantity.replace('.', ',')}
          </span>
          <input
            name={item.id}
            value={values[item.id] ?? ''}
            onChange={(e) =>
              setValues({ ...values, [item.id]: e.target.value })
            }
            inputMode="decimal"
            placeholder="0,00"
            required
            aria-label={`Precio unitario de ${item.description}`}
            aria-invalid={invalidItem === item.id || undefined}
            aria-describedby={
              invalidItem === item.id ? 'invalid-settlement-price' : undefined
            }
          />
          <span className="field-hint">
            Subtotal: {lines[index] === null ? '—' : pesos(lines[index])}
          </span>
        </label>
      ))}
      {!manual && (
        <div className="estimate-page charge-concepts">
          <ConceptList
            rows={rows}
            onEdit={setEditing}
            onRemove={(row) => {
              setRows(rows.filter((r) => r.key !== row.key));
              if (breakdownOnly && rows.length === 1)
                setDraft({ discountType: '', discountValue: '' });
            }}
            showQuantity
          />
          <p className="muted">
            Los conceptos agregados acá solo se incluyen en la liquidación. No
            modifican la OT ni el stock.
          </p>
        </div>
      )}
      {!breakdownOnly && !items.length && !rows.length && (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setQuick(!quick);
            setInvalidItem(undefined);
          }}
        >
          {manual ? 'Volver a conceptos' : 'Ingresar un total sin desglose'}
        </button>
      )}
      {(!breakdownOnly || rows.length > 0) && (
        <DiscountFields
          form={draft}
          setForm={(next) => {
            setDraft(next);
            setInvalidItem(undefined);
          }}
          error={
            subtotal !== null &&
            (draft.discountValue || invalidItem === 'discount')
              ? discountError || undefined
              : undefined
          }
        />
      )}
      {preview && subtotal !== null && totals.discount && (
        <dl className="billing-preview">
          <div>
            <dt>Subtotal</dt>
            <dd>{pesos(subtotal)}</dd>
          </div>
          <div>
            <dt>Descuento</dt>
            <dd>−{pesos(totals.discountAmount)}</dd>
          </div>
        </dl>
      )}
      {preview && (
        <dl className="billing-preview" aria-live="polite">
          {additional && (
            <div>
              <dt>Total anterior</dt>
              <dd>{pesos(previousTotal)}</dd>
            </div>
          )}
          <div>
            <dt>{additional ? 'Nuevo total' : 'Total a liquidar'}</dt>
            <dd>{total === null ? '—' : pesos(total)}</dd>
          </div>
          <div>
            <dt>{additional ? 'Ya cobrado' : 'Anticipos'}</dt>
            <dd>{pesos(paid)}</dd>
          </div>
          <div>
            <dt>
              {due !== null && due < 0n ? 'Saldo a favor' : 'Saldo a cobrar'}
            </dt>
            <dd>{due === null ? '—' : pesos(due < 0n ? -due : due)}</dd>
          </div>
        </dl>
      )}
      {invalidItem && invalidItem !== 'discount' && (
        <p className="field-error" role="alert" id="invalid-settlement-price">
          {invalidItem === 'concepts'
            ? 'Agregá un concepto con importe mayor que cero.'
            : invalidItem === 'limit'
              ? 'El total supera el máximo permitido.'
              : invalidItem === 'description'
                ? 'Ingresá el concepto del trabajo.'
                : manual
                  ? 'Ingresá un total mayor que cero, con hasta dos decimales.'
                  : 'Ingresá un precio no negativo, con hasta dos decimales.'}
        </p>
      )}
    </fieldset>
  );
  const dialog = editing && (
    <EstimateItemDialog
      dockedForm
      initial={editing === 'new' ? undefined : editing.input}
      showCancel={editing !== 'new'}
      canAddAnother={editing === 'new' && rows.length + 1 < MAX_ESTIMATE_ITEMS}
      onClose={() => setEditing(null)}
      onSave={(input, data, keepOpen) => {
        const selected = data.get('method');
        if (selected === 'CASH' || selected === 'TRANSFER') setMethod(selected);
        if (editing === 'new')
          setRows([...rows, { key: crypto.randomUUID(), dirty: true, input }]);
        else
          setRows(
            rows.map((row) =>
              row.key === editing.key ? { ...row, input } : row,
            ),
          );
        if (!keepOpen) setEditing(null);
        setInvalidItem(undefined);
      }}
    >
      {!preview && <PaymentMethods method={method} />}
    </EstimateItemDialog>
  );
  const hasDraft =
    rows.length > 0 ||
    (manual
      ? !!(values.description || values.manualTotal)
      : items.some((item) => !!values[item.id]));
  return {
    fields,
    read,
    due,
    additional,
    total,
    dialog,
    hasDraft,
    method,
    setMethod,
    totals,
    breakdown: { concepts, ...discount },
    hasConcepts: !!rows.length,
    manual,
  };
}

function SettlementForm({
  items,
  previousTotal,
  paid,
  pending,
  onSubmit,
  onCancel,
}: Readonly<{
  items: WorkOrderItem[];
  previousTotal?: string;
  paid: string;
  pending: boolean;
  onSubmit: (input: SettlementInput) => void;
  onCancel: () => void;
}>) {
  const { fields, read, additional, dialog } = useSettlementFields(
    items,
    paid,
    previousTotal,
  );
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const input = read(new FormData(event.currentTarget));
    if (input) onSubmit(input);
  }
  return (
    <>
      <form
        className="work-order-rule"
        ref={additional ? revealStep : undefined}
        onSubmit={submit}
        noValidate
      >
        <fieldset className="work-order-main" disabled={pending}>
          {fields}
          <p className="muted">
            Al confirmar, los precios quedan definitivos. El cobro se registra
            por separado.
          </p>
          <div className="intake-actions">
            <button type="submit">
              {pending
                ? 'Guardando…'
                : additional
                  ? 'Confirmar complementaria'
                  : 'Confirmar liquidación'}
            </button>
            <button type="button" className="secondary" onClick={onCancel}>
              Cancelar
            </button>
          </div>
        </fieldset>
      </form>
      {dialog}
    </>
  );
}

function savedTotals(billing: WorkOrderBilling, draftDiscount = 0n) {
  const settlement = billing.settlement;
  const extras = settlement?.supplements ?? [];
  const total =
    billing.total != null
      ? scaledDecimal(billing.total, 2)
      : extras.reduce(
          (sum, extra) => sum + scaledDecimal(extra.amount, 2),
          scaledDecimal(settlement?.total ?? '0', 2),
        );
  const discountAmount = extras.reduce(
    (sum, extra) => sum + scaledDecimal(extra.discount?.amount ?? '0', 2),
    scaledDecimal(settlement?.discount?.amount ?? '0', 2) + draftDiscount,
  );
  return { subtotal: total + discountAmount, discountAmount, total };
}

function PaymentForm({
  billing,
  full,
  items,
  hasChecklist,
  pending,
  onSubmit,
  onSettle,
  onCancel,
  listUrl,
  detail,
  customerCard,
  showTitle,
  modes,
}: Readonly<{
  billing: WorkOrderBilling;
  full: boolean;
  items: WorkOrderItem[];
  hasChecklist: boolean;
  pending: boolean;
  onSubmit: (
    amount: string,
    method: WorkOrderPaymentMethod,
    form: HTMLFormElement,
    initial?: SettlementInput,
    breakdown?: PaymentBreakdown,
  ) => void;
  onSettle: (initial: SettlementInput) => void;
  onCancel: () => void;
  listUrl?: string;
  detail: ReactNode;
  customerCard: ReactNode;
  showTitle: boolean;
  modes: ReactNode;
}>) {
  const { balance, totalPaid: paid, canSettle } = billing;
  const { include, setInclude } = useReceiptChecklist();
  const [entered, setEntered] = useState('');
  const [description, setDescription] = useState('');
  const [totalChoice, setKnown] = useState<boolean>();
  const quick =
    billing.settlement?.quick && !billing.settlement.concepts?.length
      ? billing.settlement
      : null;
  const ask = balance === null && canSettle;
  const [changeMethod, setChangeMethod] = useState(false);
  const {
    fields,
    read,
    due,
    dialog,
    hasDraft,
    method,
    setMethod,
    hasConcepts,
    totals,
    manual,
    breakdown,
  } = useSettlementFields(quick ? [] : items, paid, undefined, false, !!quick);
  const detailing = !!quick && hasConcepts;
  const difference = quick ? scaledDecimal(quick.total, 2) - totals.total : 0n;
  const mismatch = detailing && (difference !== 0n || !!totals.error);
  const known = totalChoice ?? hasDraft;
  const combined = ask && (full || known);
  const summary = combined
    ? totals
    : savedTotals(billing, detailing && !mismatch ? totals.discountAmount : 0n);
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
  const [confirmation, setConfirmation] = useState<{
    amount: string;
    method: WorkOrderPaymentMethod;
    confirm: () => void;
  }>();
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || mismatch || confirmation) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = combined ? read(data) : undefined;
    if (combined && !input) {
      requestAnimationFrame(() =>
        form.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus(),
      );
      return;
    }
    if (
      input &&
      (covered ||
        (event.nativeEvent as globalThis.SubmitEvent).submitter?.getAttribute(
          'name',
        ) === 'settle')
    ) {
      onSettle(input);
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
    else if (!method) {
      if ((combined || quick) && hasConcepts) setChangeMethod(true);
      else setValidation('Elegí efectivo o transferencia.');
    } else {
      setConfirmation({
        amount,
        method,
        confirm: () =>
          onSubmit(
            amount,
            method,
            form,
            input,
            detailing ? breakdown : undefined,
          ),
      });
    }
  }
  const action = covered
    ? 'Confirmar liquidación'
    : full
      ? 'Confirmar cobro total'
      : 'Confirmar cobro parcial';
  return (
    <>
      <form
        className="charge-grid"
        onSubmit={submit}
        noValidate
        onChange={() => setValidation('')}
      >
        <div className="charge-detail">
          {customerCard}
          {detail ?? (
            <section className="work-order-panel">
              <h2>Detalle del trabajo</h2>
              <fieldset disabled={pending} className="work-order-main">
                {ask && !full && (
                  <fieldset className="work-order-main billing-question">
                    <legend>¿Conocés el importe total del trabajo?</legend>
                    {([false, true] as const).map((value) => (
                      <label key={String(value)}>
                        <input
                          type="radio"
                          name="known"
                          checked={known === value}
                          onChange={() => {
                            setKnown(value);
                            setValidation('');
                          }}
                        />
                        {value
                          ? 'Sí, ingresar el total'
                          : 'No, todavía no está definido'}
                      </label>
                    ))}
                    {!known && (
                      <p className="muted">
                        El importe se registra como anticipo y se descontará al
                        liquidar.
                      </p>
                    )}
                  </fieldset>
                )}

                {combined ? (
                  <>
                    {fields}
                    <p className="muted">
                      Los precios quedarán definitivos al confirmar.
                    </p>
                  </>
                ) : (
                  <>
                    {items.length > 0 && (
                      <details>
                        <summary>Ver conceptos ({items.length})</summary>
                        {items.map((i) => (
                          <p key={i.id}>
                            {i.description} · {itemTypes[i.type]} ×{' '}
                            {i.quantity.replace('.', ',')}
                          </p>
                        ))}
                      </details>
                    )}
                    <p className="muted">Total por definir</p>
                  </>
                )}
              </fieldset>
            </section>
          )}
          {quick && (
            <section className="work-order-panel charge-breakdown">
              <h2>Desglose opcional</h2>
              <Alert tone="info">
                <div className="billing-dialog-info">
                  <InfoOutlined fontSize="small" aria-hidden="true" />
                  <p>
                    Podés cobrar sin detallar. Si agregás conceptos, el total
                    con descuento debe ser de{' '}
                    <strong>{pesos(quick.total)}</strong>, sin restar pagos ni
                    sumar adicionales. El desglose se guarda al confirmar el
                    cobro.
                  </p>
                </div>
              </Alert>
              <fieldset disabled={pending} className="work-order-main">
                {fields}
              </fieldset>
              {detailing && (
                <div aria-live="polite">
                  <EstimateTotals
                    subtotal={totals.subtotal}
                    discount={totals.discountAmount}
                    total={totals.total}
                  />
                  <p
                    className="breakdown-status"
                    data-state={
                      totals.error || difference < 0n
                        ? 'error'
                        : difference > 0n
                          ? 'pending'
                          : 'matched'
                    }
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
          {!covered && (
            <label className="field work-order-panel">
              <span>Descripción del trabajo finalizado</span>
              <textarea
                name="workDescription"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={3}
                maxLength={4000}
                disabled={pending}
                placeholder="Detallá las tareas realizadas y las verificaciones finales."
              />
              <span className="field-hint">
                Opcional. Se incluye al final del comprobante de este cobro.
              </span>
            </label>
          )}
          {!covered && hasChecklist && (
            <div className="work-order-panel">
              <ReceiptChecklistSwitch
                checked={include}
                onChange={setInclude}
                disabled={pending}
              />
            </div>
          )}
          {!covered &&
            ((combined || quick) && hasConcepts ? (
              <button
                className="secondary"
                type="button"
                disabled={pending}
                onClick={() => setChangeMethod(true)}
              >
                {method
                  ? (method === 'CASH' ? 'Efectivo' : 'Transferencia') +
                    ' · Cambiar medio de pago'
                  : 'Elegir medio de pago'}
              </button>
            ) : (
              (!combined || manual || items.length > 0) && (
                <div className="work-order-panel">
                  <PaymentMethods method={method} onChange={setMethod} />
                </div>
              )
            ))}
        </div>
        <section
          className="work-order-panel charge-summary"
          aria-label="Registrar cobro"
        >
          <h2>{showTitle ? 'Registrar cobro' : 'Resumen del cobro'}</h2>
          {modes}
          <div aria-live="polite">
            <EstimateTotals
              subtotal={summary.subtotal}
              discount={summary.discountAmount}
              total={summary.total}
            />
          </div>
          {mismatch && (
            <p className="muted">
              Revisá el desglose antes de confirmar el cobro.
            </p>
          )}
          {scaledDecimal(paid, 2) > 0n && (
            <dl className="billing-preview">
              <div>
                <dt>{balance === null ? 'Anticipos' : 'Ya cobrado'}</dt>
                <dd>{pesos(paid)}</dd>
              </div>
              {limit !== null && (
                <div>
                  <dt>{limit < 0n ? 'Saldo a favor' : 'Saldo a cobrar'}</dt>
                  <dd>
                    {full && !covered ? (
                      <output aria-label="Importe a cobrar">
                        {pesos(limit)}
                      </output>
                    ) : (
                      pesos(limit < 0n ? -limit : limit)
                    )}
                  </dd>
                </div>
              )}
            </dl>
          )}
          <fieldset className="work-order-main" disabled={pending}>
            {!covered && !full && (
              <label className="field">
                <span>Importe (ARS)</span>
                <input
                  value={entered}
                  name="amount"
                  inputMode="decimal"
                  placeholder="0,00"
                  onChange={(e) => setEntered(e.target.value)}
                  required
                />
              </label>
            )}
            <div className="charge-confirm">
              {validation && (
                <p role="alert" className="field-error">
                  {validation}
                </p>
              )}
              {!full && remaining !== null && remaining >= 0n && !covered && (
                <p aria-live="polite">
                  Saldo después del cobro <strong>{pesos(remaining)}</strong>
                </p>
              )}
              {covered && (
                <p>El saldo está cubierto. No se registrará otro pago.</p>
              )}
              <button
                type="submit"
                className="work-order-next"
                disabled={mismatch}
                aria-label={pending ? 'Guardando…' : action}
              >
                {pending
                  ? 'Guardando…'
                  : covered
                    ? action
                    : !combined && balance === null
                      ? 'Registrar anticipo'
                      : action}
                {!pending && !covered && amount && ' · ' + pesos(amount)}
              </button>
            </div>
            {combined && !covered && (
              <button
                name="settle"
                type="submit"
                className="secondary"
                aria-label="Solo liquidar, sin cobrar"
              >
                Solo liquidar, sin cobrar
              </button>
            )}
            {listUrl && !pending ? (
              <Link className="button-link" to={listUrl}>
                Cancelar
              </Link>
            ) : (
              <button type="button" className="secondary" onClick={onCancel}>
                Cancelar
              </button>
            )}
          </fieldset>
        </section>
      </form>
      {confirmation && (
        <Modal
          title="Confirmar cobro"
          busy={pending}
          hideCloseButton
          onDismiss={() => setConfirmation(undefined)}
        >
          <p>¿Confirmás que querés registrar este cobro?</p>
          <dl className="billing-preview">
            <div>
              <dt>Importe</dt>
              <dd>{pesos(confirmation.amount)}</dd>
            </div>
            <div>
              <dt>Medio de pago</dt>
              <dd>
                {confirmation.method === 'CASH' ? 'Efectivo' : 'Transferencia'}
              </dd>
            </div>
          </dl>
          <div className="workspace-modal-actions">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setConfirmation(undefined);
                confirmation.confirm();
              }}
            >
              Confirmar cobro
            </button>
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => setConfirmation(undefined)}
            >
              Cancelar
            </button>
          </div>
        </Modal>
      )}
      {changeMethod && (
        <Modal
          title="Elegí el medio de pago"
          size="form"
          busy={false}
          onDismiss={() => setChangeMethod(false)}
        >
          <PaymentMethods
            method={method}
            onChange={(value) => {
              setMethod(value);
              setValidation('');
              setChangeMethod(false);
            }}
          />
          <button
            type="button"
            className="secondary"
            onClick={() => setChangeMethod(false)}
          >
            Cerrar
          </button>
        </Modal>
      )}
      {dialog}
    </>
  );
}
