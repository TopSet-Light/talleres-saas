import { type ReactNode, type SubmitEvent, useState } from 'react';
import type { ApiError } from '../../../shared/api/http';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Modal } from '../../../shared/ui/Modal';
import { useBillingDraft } from '../../billing/components/useBillingDraft';
import { BillingSum } from '../../billing/components/BillingSum';
import type { EstimateItemInput } from '../../estimates/api/estimates';
import { ConceptList } from '../../estimates/components/ConceptList';
import { DiscountFields } from '../../estimates/components/DiscountFields';
import { EstimateItemDialog } from '../../estimates/components/EstimateItemDialog';
import { EstimatePriceField } from '../../estimates/components/EstimatePriceField';
import {
  discountTotals,
  type DiscountDraft,
  type DraftItem,
  itemAmount,
  MAX_ESTIMATE_ITEMS,
} from '../../estimates/lib/editor';
import {
  estimateItemTypes,
  pesos,
  scaledDecimal,
} from '../../estimates/lib/format';
import type {
  SettlementInput,
  SettlementPrice,
  WorkOrderBilling,
  WorkOrderItem,
} from '../api/work-orders';
import { moneyInput } from '../lib/billing';
import { WorkOrderMutationError } from './WorkOrderMutationError';

export const itemTypes = { SERVICE: 'Mano de obra', PART: 'Repuesto' };

export const absolute = (value: bigint) => (value < 0n ? -value : value);

function Item({
  title,
  details = [],
  amount,
}: Readonly<{
  title: string;
  details?: (string | null)[];
  amount: string | bigint;
}>) {
  return (
    <li>
      <span>
        <strong>{title}</strong>
        {details.filter(Boolean).map((detail) => (
          <small key={detail}>{detail}</small>
        ))}
      </span>
      <strong>{pesos(amount)}</strong>
    </li>
  );
}

const quantity = (value: string) => value.replace('.', ',');

function concepts(rows: EstimateItemInput[] = []) {
  return rows.map((row, index) => (
    <Item
      key={index}
      title={row.description}
      details={[
        [estimateItemTypes[row.type], row.code].filter(Boolean).join(' · '),
        quantity(row.quantity) + ' × ' + pesos(row.unitPrice),
      ]}
      amount={itemAmount(row)}
    />
  ));
}

const visibleItems = 6;

/** Lo que quedó fijado al liquidar, con sus complementarias. */
export function SettlementCard({
  settlement,
  total,
}: Readonly<{
  settlement: NonNullable<WorkOrderBilling['settlement']>;
  total: string;
}>) {
  const [expanded, setExpanded] = useState(false);
  const supplements = settlement.supplements ?? [];
  const rows = [
    ...concepts(settlement.concepts),
    ...(settlement.manualDescription
      ? [
          <Item
            key="manual"
            title={
              settlement.quick ? 'Sin desglose' : settlement.manualDescription
            }
            amount={settlement.total}
          />,
        ]
      : []),
    ...settlement.items.map((item) => (
      <Item
        key={item.workOrderItemId}
        title={item.description}
        details={[
          [itemTypes[item.type], item.code].filter(Boolean).join(' · '),
          quantity(item.quantity) + ' × ' + pesos(item.unitPrice),
        ]}
        amount={item.amount}
      />
    )),
  ];
  const long = rows.length > visibleItems;
  return (
    <section
      className="charge-card charge-settlement"
      aria-labelledby="settlement-heading"
    >
      <div className="charge-card-heading">
        <h2 id="settlement-heading">Liquidación {settlement.number}</h2>
        <span className="billing-note">
          {formatArgentinaDateTime(settlement.createdAt)}
        </span>
      </div>
      <ul className="charge-items">
        {long && !expanded ? rows.slice(0, visibleItems) : rows}
      </ul>
      {long && (
        <button
          type="button"
          className="billing-button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Mostrar menos' : 'Ver los ' + rows.length + ' conceptos'}
        </button>
      )}
      {settlement.discount && (
        <BillingSum
          rows={[
            {
              label: 'Descuento',
              value: '−' + pesos(settlement.discount.amount),
            },
          ]}
        />
      )}
      {supplements.length > 0 && (
        <>
          <BillingSum
            rows={[
              { label: 'Liquidación original', value: pesos(settlement.total) },
            ]}
          />
          <h3>Liquidaciones complementarias</h3>
          <ul className="charge-items">
            {supplements.map((extra) => (
              <li key={extra.id} className="charge-supplement">
                <span>
                  <strong>
                    {extra.number} · {extra.description}
                  </strong>
                  <small>{formatArgentinaDateTime(extra.createdAt)}</small>
                </span>
                <strong>{pesos(extra.amount)}</strong>
                {!!extra.concepts?.length && (
                  <ul className="charge-items">{concepts(extra.concepts)}</ul>
                )}
                {extra.discount && (
                  <small>Descuento · −{pesos(extra.discount.amount)}</small>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="charge-total">
        <span>Total liquidado</span> <strong>{pesos(total)}</strong>
      </p>
    </section>
  );
}

const priceErrors = {
  description: 'Ingresá el concepto del trabajo.',
  manualTotal: 'Ingresá un total mayor que cero, con hasta dos decimales.',
  item: 'Ingresá un precio no negativo, con hasta dos decimales.',
  concepts: 'Agregá un concepto con importe mayor que cero.',
  limit: 'El total supera el máximo permitido.',
};

export function useSettlementFields(
  items: WorkOrderItem[],
  paid: string,
  previousTotal?: string,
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
  const inputs = rows.map((row) => row.input);

  const manualTotal = moneyInput(values.manualTotal ?? '');
  const additional = previousTotal !== undefined;
  const subtotal = manual
    ? manualTotal === null
      ? null
      : scaledDecimal(manualTotal, 2)
    : (!items.length && !rows.length) || lines.includes(null)
      ? null
      : lines.reduce<bigint>((sum, line) => sum + (line ?? 0n), conceptTotal);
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
  const [invalid, setInvalid] = useState<string>();

  function change(field: string, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    if (invalid === field) setInvalid(undefined);
  }

  function read(): SettlementInput | undefined {
    if (discountError && subtotal !== null) {
      setInvalid('discount');
      return;
    }
    if (manual) {
      const description = (values.description ?? '').trim();
      if (!description) {
        setInvalid('description');
        return;
      }
      if (!manualTotal || manualTotal === '0.00') {
        setInvalid('manualTotal');
        return;
      }
      setInvalid(undefined);
      return { description, total: manualTotal, ...discount };
    }
    if (!items.length && (!subtotal || !inputs.length)) {
      setInvalid('concepts');
      return;
    }
    if (subtotal !== null && subtotal > 99999999999999n) {
      setInvalid('limit');
      return;
    }
    if (additional && subtotal !== null) {
      setInvalid(undefined);
      return {
        description:
          inputs.length === 1
            ? Array.from(inputs[0].description).slice(0, 300).join('')
            : inputs.length + ' conceptos adicionales',
        total: subtotal / 100n + '.' + String(subtotal % 100n).padStart(2, '0'),
        concepts: inputs,
        ...discount,
      };
    }
    const prices: SettlementPrice[] = [];
    for (const item of items) {
      const unitPrice = moneyInput(values[item.id] ?? '');
      if (unitPrice === null) {
        setInvalid(item.id);
        return;
      }
      prices.push({ workOrderItemId: item.id, unitPrice });
    }
    setInvalid(undefined);
    return {
      ...discount,
      items: prices,
      ...(inputs.length ? { concepts: inputs } : {}),
    };
  }

  const fields = (
    <div className="charge-prices">
      {manual ? (
        <>
          <p className="billing-note">
            {additional
              ? 'Ingresá solo el importe adicional. Se suma al total anterior.'
              : 'Ingresá el total del trabajo antes de descontar anticipos. El concepto figura en el comprobante.'}
          </p>
          <label className="field">
            <span>Concepto</span>
            <input
              value={values.description ?? ''}
              onChange={(event) => change('description', event.target.value)}
              maxLength={300}
              required
              placeholder="Ej. Diagnóstico y mano de obra"
              aria-invalid={invalid === 'description' || undefined}
            />
          </label>
          {invalid === 'description' && (
            <p className="field-error" role="alert">
              {priceErrors.description}
            </p>
          )}
          <EstimatePriceField
            label={
              additional ? 'Importe adicional (ARS)' : 'Total del trabajo (ARS)'
            }
            name="manualTotal"
            value={values.manualTotal ?? ''}
            error={
              invalid === 'manualTotal' ? priceErrors.manualTotal : undefined
            }
            onChange={(value) => change('manualTotal', value)}
          />
        </>
      ) : (
        <>
          {items.map((item, index) => (
            <div
              className="charge-price"
              role="group"
              aria-label={item.description}
              key={item.id}
            >
              <span>
                <strong>{item.description}</strong>
                <small>
                  {itemTypes[item.type]} · Cantidad {quantity(item.quantity)}
                </small>
              </span>
              <EstimatePriceField
                label="Precio unitario"
                name={item.id}
                value={values[item.id] ?? ''}
                error={invalid === item.id ? priceErrors.item : undefined}
                onChange={(value) => change(item.id, value)}
              />
              <strong>
                {lines[index] === null ? '—' : pesos(lines[index])}
              </strong>
            </div>
          ))}
          <div
            className="estimate-page charge-concepts"
            data-items={items.length > 0 || undefined}
          >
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
          </div>
        </>
      )}
      {!breakdownOnly && !items.length && !rows.length && (
        <button
          type="button"
          className="charge-link"
          onClick={() => {
            setQuick(!quick);
            setInvalid(undefined);
          }}
        >
          {manual ? 'Volver a conceptos' : 'Ingresar un total sin desglose'}
        </button>
      )}
      {(invalid === 'concepts' || invalid === 'limit') && (
        <p className="field-error" role="alert">
          {priceErrors[invalid]}
        </p>
      )}
    </div>
  );
  const discountFields = (!breakdownOnly || rows.length > 0) && (
    <DiscountFields
      form={draft}
      setForm={(next) => {
        setDraft(next);
        setInvalid(undefined);
      }}
      error={
        subtotal !== null && (draft.discountValue || invalid === 'discount')
          ? discountError || undefined
          : undefined
      }
    />
  );
  const discountRows = subtotal !== null &&
    totals.discount && [
      { label: 'Subtotal', value: pesos(subtotal) },
      {
        label:
          totals.discount.type === 'PERCENT'
            ? 'Descuento (' + totals.discount.value.replace('.', ',') + ' %)'
            : 'Descuento',
        value: '−' + pesos(totals.discountAmount),
      },
    ];
  const dialog = editing && (
    <EstimateItemDialog
      dockedForm
      initial={editing === 'new' ? undefined : editing.input}
      showCancel={editing !== 'new'}
      canAddAnother={editing === 'new' && rows.length + 1 < MAX_ESTIMATE_ITEMS}
      onClose={() => setEditing(null)}
      onSave={(input, _data, keepOpen) => {
        if (editing === 'new')
          setRows([...rows, { key: crypto.randomUUID(), dirty: true, input }]);
        else
          setRows(
            rows.map((row) =>
              row.key === editing.key ? { ...row, input } : row,
            ),
          );
        if (!keepOpen) setEditing(null);
        setInvalid(undefined);
      }}
    />
  );
  const hasDraft =
    editing !== null ||
    rows.length > 0 ||
    !!(draft.discountType || draft.discountValue) ||
    Object.values(values).some(Boolean);
  return {
    fields,
    discountFields,
    discountRows: discountRows || [],
    read,
    due,
    total,
    dialog,
    hasDraft,
    totals,
    breakdown: { concepts: inputs, ...discount },
    hasConcepts: !!rows.length,
    manual,
  };
}

const dueRow = (due: bigint | null) => ({
  label: due !== null && due < 0n ? 'Saldo a favor' : 'Saldo a cobrar',
  value: due === null ? '—' : pesos(absolute(due)),
  due: true,
});

type FormProps = Readonly<{
  paid: string;
  pending: boolean;
  error?: ApiError;
  onSubmit: (input: SettlementInput) => void;
  onCancel: () => void;
  onDraftChange?: (dirty: boolean) => void;
}>;

/** Fija los precios cuando el usuario puede liquidar pero no cobrar. */
export function SettlementForm({
  items,
  paid,
  pending,
  error,
  onSubmit,
  onCancel,
  onDraftChange,
}: FormProps & Readonly<{ items: WorkOrderItem[] }>) {
  const {
    fields,
    discountFields,
    discountRows,
    read,
    total,
    due,
    dialog,
    manual,
    hasDraft,
  } = useSettlementFields(items, paid);
  const draftGuard = useBillingDraft(
    hasDraft,
    pending,
    onCancel,
    onDraftChange,
  );
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = pending ? undefined : read();
    if (input) onSubmit(input);
  }
  return (
    <section className="charge-card charge-pricing">
      <h2>{manual ? 'Total del trabajo' : 'Precios del trabajo'}</h2>
      <form className="charge-stack" onSubmit={submit} noValidate>
        <fieldset disabled={pending}>
          {fields}
          {discountFields}
          <BillingSum
            live
            rows={[
              ...discountRows,
              {
                label: 'Total a liquidar',
                value: total === null ? '—' : pesos(total),
              },
              { label: 'Anticipos', value: '−' + pesos(paid) },
              dueRow(due),
            ]}
          />
          <p className="billing-note">
            Los precios quedan definitivos al confirmar. El cobro se registra
            por separado.
          </p>
          <WorkOrderMutationError error={error} />
          <button type="submit" className="billing-strong">
            {pending ? 'Guardando…' : 'Confirmar liquidación'}
          </button>
          <button
            type="button"
            className="billing-button"
            onClick={draftGuard.cancel}
          >
            Cancelar
          </button>
        </fieldset>
      </form>
      {dialog}
      {draftGuard.dialog}
    </section>
  );
}

export function SupplementDialog({
  number,
  previousTotal,
  paid,
  pending,
  error,
  onSubmit,
  onCancel,
}: FormProps & Readonly<{ number: string; previousTotal: string }>) {
  const {
    fields,
    discountFields,
    discountRows,
    read,
    total,
    due,
    dialog,
    hasDraft,
  } = useSettlementFields([], paid, previousTotal);
  const draftGuard = useBillingDraft(hasDraft, pending, onCancel);
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = pending ? undefined : read();
    if (input) onSubmit(input);
  }
  return (
    <>
      <Modal
        title="Liquidación complementaria"
        eyebrow="Cobros"
        description={
          number + ' · Se suma sin modificar los comprobantes emitidos.'
        }
        busy={pending}
        hasDraft={hasDraft}
        onDismiss={onCancel}
      >
        {(dismiss): ReactNode => (
          <form className="charge-stack" onSubmit={submit} noValidate>
            <fieldset disabled={pending}>
              {fields}
              {discountFields}
              <BillingSum
                live
                rows={[
                  ...discountRows,
                  { label: 'Total anterior', value: pesos(previousTotal) },
                  {
                    label: 'Nuevo total',
                    value: total === null ? '—' : pesos(total),
                  },
                  { label: 'Ya cobrado', value: '−' + pesos(paid) },
                  dueRow(due),
                ]}
              />
              <WorkOrderMutationError error={error} />
            </fieldset>
            <div className="workspace-modal-actions billing-confirm-actions">
              <button type="submit" disabled={pending}>
                {pending ? 'Guardando…' : 'Confirmar'}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={dismiss}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </Modal>
      {dialog}
      {draftGuard.dialog}
    </>
  );
}
