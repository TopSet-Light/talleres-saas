import { useId, useState } from 'react';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Link } from 'react-router';
import { ApiError, toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { dateOnly, pesos } from '../../estimates/lib/format';
import {
  confirmPurchase,
  createPurchase,
  deletePurchase,
  listSuppliers,
  updatePurchase,
  type DocumentType,
  type Purchase,
} from '../api/purchases';
import {
  addsVat,
  documentLabel,
  documentTypes,
  emptyDraft,
  isBlank,
  needsReview,
  newLine,
  readApiErrors,
  summarize,
  toDraft,
  toInput,
  type Draft,
  type DraftLine,
  type FieldErrors,
} from '../lib/draft';
import { formatMicros, formatNumber, parseNumber } from '../lib/numbers';
import { useDraftGuard } from '../lib/useDraftGuard';
import { AddLineCard } from './AddLineCard';
import { LineDialog } from './LineDialog';
import { PurchaseHeading, PurchaseSteps, SummaryRow } from './PurchaseHeading';
import { PurchaseIcon } from './PurchaseIcon';
import {
  PurchaseCards,
  PurchaseTable,
  type LineActions,
} from './PurchaseLines';

type Panel =
  | { kind: 'confirm' | 'difference' | 'delete' }
  | { kind: 'duplicated'; message: string; purchaseId: string }
  | {
      kind: 'line';
      line: DraftLine;
      mode: 'EXISTING' | 'NEW' | 'IGNORED';
      isNew: boolean;
    };

const MAX_LINES = 100;
const centsText = (cents: bigint) =>
  formatNumber(`${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`, 2);

/** Formulario único de la compra: a mano hoy, y el mismo para revisar una factura leída. */
export function PurchaseEditor({
  purchase,
  onSaved,
  onReload,
  onExit,
}: Readonly<{
  purchase?: Purchase;
  /** La compra quedó guardada o confirmada en el servidor. */
  onSaved: (purchase: Purchase) => void;
  /** Otra persona la cambió o confirmó: hay que volver a leerla. */
  onReload: () => void;
  onExit: () => void;
}>) {
  const suppliersId = useId();
  const typeId = useId();
  const desktop = useMediaQuery('(min-width: 1200px)');
  const notify = useSuccessNotice();
  const [draft, setDraft] = useState<Draft>(() =>
    purchase ? toDraft(purchase) : emptyDraft(),
  );
  const [initial, setInitial] = useState(draft);
  const [saved, setSaved] = useState(purchase);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [filter, setFilter] = useState<'' | 'review' | 'linked'>('');
  const [headerOpen, setHeaderOpen] = useState(!purchase?.supplierName);
  const [added, setAdded] = useState(0);
  const supplierQuery = draft.supplierName.trim();
  const { result: suppliers } = useQuery(
    listSuppliers,
    supplierQuery.length > 1 ? supplierQuery : null,
    250,
  );
  const known = suppliers.status === 'success' ? suppliers.data : [];

  const summary = summarize(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const guard = useDraftGuard(dirty, busy);
  const withVat = addsVat(draft.documentType);

  function clearErrors(matches: (name: string) => boolean) {
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([name]) => !matches(name)),
      ),
    );
  }
  function change(values: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...values }));
    clearErrors((name) => name in values);
  }
  function setLines(update: (lines: DraftLine[]) => DraftLine[]) {
    setDraft((current) => ({ ...current, lines: update(current.lines) }));
    clearErrors((name) => name === 'lines');
  }
  const actions: LineActions = {
    change(key, values) {
      setLines((lines) =>
        lines.map((line) => (line.key === key ? { ...line, ...values } : line)),
      );
      clearErrors((name) => name.startsWith(`${key}.`));
    },
    open(key, mode) {
      const line = draft.lines.find((item) => item.key === key);
      if (line) setPanel({ kind: 'line', line, mode, isNew: false });
    },
    remove(key) {
      setLines((lines) => lines.filter((line) => line.key !== key));
      clearErrors((name) => name.startsWith(`${key}.`));
    },
  };
  const lineErrorsOf = (key: string) =>
    Object.fromEntries(
      Object.entries(errors).flatMap(([name, message]) =>
        name.startsWith(`${key}.`)
          ? [[name.slice(key.length + 1), message]]
          : [],
      ),
    );

  const money = (name: 'net' | 'vat' | 'perceptions' | 'total') => ({
    name,
    inputMode: 'decimal' as const,
    maxLength: 20,
    autoComplete: 'off',
    value: draft[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) =>
      change({ [name]: event.target.value }),
    onBlur: () => {
      const parsed = parseNumber(draft[name], 2);
      if (parsed !== undefined) change({ [name]: formatNumber(parsed, 2) });
    },
  });

  function showFailure(cause: unknown) {
    const error = toApiError(cause);
    if (
      error.code === 'PURCHASE_NOT_DRAFT' ||
      error.code === 'PURCHASE_NOT_FOUND'
    ) {
      guard.leave(onReload);
      return;
    }
    if (error.code === 'PURCHASE_TOTALS_MISMATCH') {
      setPanel({ kind: 'difference' });
      return;
    }
    const { purchaseId } = error.details;
    if (
      error.code === 'PURCHASE_DUPLICATED' &&
      typeof purchaseId === 'string'
    ) {
      setPanel({ kind: 'duplicated', message: error.message, purchaseId });
      return;
    }
    setErrors(readApiErrors(error.fields, draft));
    setFailure(error);
    setPanel(undefined);
  }

  /** Guarda el borrador si hace falta; devuelve `undefined` si hay datos por corregir. */
  async function store() {
    const converted = toInput(draft);
    if ('errors' in converted) {
      setErrors(converted.errors);
      setPanel(undefined);
      setFailure(
        new ApiError(400, 'Revisá los datos marcados antes de guardar.'),
      );
      return undefined;
    }
    if (saved && !dirty) return saved;
    const result = saved
      ? await updatePurchase(saved.id, saved.version, converted.input)
      : await createPurchase(converted.input);
    setSaved(result);
    setInitial(draft);
    return result;
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    setErrors({});
    try {
      await action();
    } catch (cause) {
      showFailure(cause);
    } finally {
      setBusy(false);
    }
  }

  const saveForLater = () =>
    run(async () => {
      if (!(await store())) return;
      notify('Guardada para revisar. El stock todavía no cambió.');
      guard.leave(onExit);
    });

  const confirm = (acceptDifference: boolean) =>
    run(async () => {
      const current = await store();
      if (!current) return;
      const result = await confirmPurchase(
        current.id,
        current.version,
        acceptDifference,
      );
      notify('Ingreso confirmado. El stock ya está actualizado.');
      guard.leave(() => onSaved(result));
    });

  const remove = () =>
    run(async () => {
      if (saved) await deletePurchase(saved.id);
      notify('Borrador eliminado.');
      guard.leave(onExit);
    });

  const incomplete = !draft.supplierName.trim() || !summary.stocked.length;
  let primary = 'Confirmar ingreso';
  if (summary.review.length)
    primary = `Revisá ${summary.review.length} ${summary.review.length === 1 ? 'renglón' : 'renglones'}`;
  else if (incomplete) primary = 'Completá los datos';
  const actionsBar = (
    <>
      <button
        type="button"
        className="purchase-button"
        disabled={busy || (!summary.lines.length && !draft.supplierName.trim())}
        onClick={saveForLater}
      >
        {desktop ? 'Seguir después' : 'Después'}
      </button>
      <button
        type="button"
        className="purchase-strong"
        aria-haspopup="dialog"
        disabled={busy || incomplete || summary.review.length > 0}
        onClick={() => {
          setFailure(undefined);
          setPanel({ kind: summary.difference ? 'difference' : 'confirm' });
        }}
      >
        {primary}
      </button>
    </>
  );
  const linked = draft.lines.filter(
    (line) => line.resolution === 'EXISTING' && !needsReview(line),
  );
  let visible = desktop ? draft.lines : summary.lines;
  if (filter) visible = filter === 'review' ? summary.review : linked;
  const segments = [
    ['', `Todos · ${summary.lines.length}`],
    ['review', `Para revisar · ${summary.review.length}`],
    ['linked', `Vinculados · ${linked.length}`],
  ] as const;
  const headerFields = [
    'supplierName',
    'supplierTaxId',
    'documentNumber',
    'issuedOn',
    'total',
  ];
  // En el celular la revisión arranca por los renglones, no por el formulario.
  const collapsed =
    !desktop && !headerOpen && !headerFields.some((name) => errors[name]);
  const full = draft.lines.length >= MAX_LINES;

  const addButton = (
    <button
      type="button"
      className="purchase-button purchase-add"
      disabled={full}
      onClick={() => {
        if (desktop) {
          setFilter('');
          setLines((lines) => [...lines, newLine()]);
        } else
          setPanel({
            kind: 'line',
            line: newLine(),
            mode: 'EXISTING',
            isNew: true,
          });
      }}
    >
      <PurchaseIcon name="plus" /> Agregar renglón
    </button>
  );

  return (
    <main className="purchase-page">
      <PurchaseHeading
        back={{ to: '/productos/facturas', label: 'Volver a facturas' }}
        caption={
          purchase
            ? 'El stock se suma recién cuando confirmás.'
            : 'Sirve para facturas, remitos y compras sin comprobante.'
        }
        title={purchase ? 'Revisar' : 'Cargar'}
        accent={purchase ? 'factura' : 'a mano'}
      >
        {desktop && actionsBar}
      </PurchaseHeading>
      {desktop && <PurchaseSteps current={1} />}
      {failure && (
        <Alert tone="error">
          {failure.message}
          {failure.code === 'PURCHASE_CHANGED' && (
            <button
              type="button"
              className="secondary"
              onClick={() => guard.leave(onReload)}
            >
              Actualizar
            </button>
          )}
        </Alert>
      )}
      <fieldset className="purchase-form" disabled={busy}>
        {collapsed && (
          <section className="purchase-card" aria-label="Comprobante">
            <div className="purchase-card-heading">
              <h2>{draft.supplierName || 'Sin proveedor'}</h2>
              <button
                type="button"
                className="purchase-button"
                onClick={() => setHeaderOpen(true)}
              >
                Editar
              </button>
            </div>
            <p className="purchase-muted">
              {[
                documentLabel(draft),
                draft.issuedOn && dateOnly(draft.issuedOn),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <strong className="purchase-amount">
              {pesos(summary.total ?? summary.expected)}
            </strong>
          </section>
        )}
        {!collapsed && (
          <section
            className="purchase-card purchase-header"
            aria-label="Comprobante"
          >
            {!desktop && <h2>Comprobante</h2>}
            <Field
              label="Proveedor"
              name="supplierName"
              maxLength={160}
              autoComplete="off"
              list={suppliersId}
              value={draft.supplierName}
              error={errors.supplierName}
              onChange={(event) => {
                const supplierName = event.target.value;
                const match = known.find(({ name }) => name === supplierName);
                change({
                  supplierName,
                  ...(match?.taxId ? { supplierTaxId: match.taxId } : {}),
                });
              }}
            />
            <datalist id={suppliersId}>
              {known.map(({ id, name, taxId }) => (
                <option key={id} value={name}>
                  {taxId}
                </option>
              ))}
            </datalist>
            <Field
              label="CUIT (opcional)"
              name="supplierTaxId"
              inputMode="numeric"
              maxLength={13}
              autoComplete="off"
              value={draft.supplierTaxId}
              error={errors.supplierTaxId}
              onChange={(event) =>
                change({ supplierTaxId: event.target.value })
              }
            />
            <div className="field">
              <label htmlFor={typeId}>Tipo</label>
              <select
                id={typeId}
                value={draft.documentType}
                onChange={(event) =>
                  change({ documentType: event.target.value as DocumentType })
                }
              >
                {Object.entries(documentTypes).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label="Número"
              name="documentNumber"
              maxLength={30}
              autoComplete="off"
              placeholder="00003-00012345"
              value={draft.documentNumber}
              error={errors.documentNumber}
              onChange={(event) =>
                change({ documentNumber: event.target.value })
              }
            />
            <Field
              label="Fecha"
              name="issuedOn"
              type="date"
              value={draft.issuedOn}
              error={errors.issuedOn}
              onChange={(event) => change({ issuedOn: event.target.value })}
            />
            <Field label="Total (opcional)" {...money('total')} />
            {draft.documentType === 'DELIVERY_NOTE' && (
              <p className="purchase-note">
                Si después llega la factura de esta mercadería, no la cargues de
                nuevo: el stock se sumaría dos veces.
              </p>
            )}
            {draft.documentType !== 'DELIVERY_NOTE' &&
              !draft.documentNumber.trim() && (
                <p className="purchase-muted">
                  Con el número podemos avisarte si la factura ya se cargó.
                </p>
              )}
          </section>
        )}

        {desktop && purchase && (
          <div className="purchase-toolbar">
            <div
              className="purchase-segments"
              role="group"
              aria-label="Filtrar renglones"
            >
              {segments.map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {addButton}
          </div>
        )}
        {desktop ? (
          <PurchaseTable lines={visible} errors={errors} actions={actions} />
        ) : (
          <>
            <PurchaseCards
              title="Para revisar"
              lines={visible.filter(needsReview)}
              errors={errors}
              actions={actions}
            />
            <PurchaseCards
              title={purchase ? 'Listos' : 'Renglones'}
              lines={visible.filter((line) => !needsReview(line))}
              errors={errors}
              actions={actions}
            />
          </>
        )}
        {errors.lines && <p className="field-error">{errors.lines}</p>}
        {!desktop && !purchase && !full && (
          <AddLineCard
            key={added}
            onAdd={(line) => {
              setLines((lines) => [...lines, line]);
              setAdded((count) => count + 1);
            }}
            onCreate={(line) =>
              setPanel({ kind: 'line', line, mode: 'NEW', isNew: true })
            }
          />
        )}
        {(desktop ? !purchase : Boolean(purchase)) && <div>{addButton}</div>}
        {full && (
          <p className="purchase-muted">
            Una compra admite hasta {MAX_LINES} renglones.
          </p>
        )}

        <div className="purchase-summaries">
          <section className="purchase-card">
            <h2>Control de importes</h2>
            <dl>
              <SummaryRow label="Suma de renglones">
                {pesos(summary.subtotal)}
              </SummaryRow>
            </dl>
            <div className="purchase-pair">
              {withVat && (
                <div>
                  <Field label="IVA" {...money('vat')} />
                  <button
                    type="button"
                    className="link-button"
                    onClick={() =>
                      change({
                        vat: centsText((summary.subtotal * 21n + 50n) / 100n),
                      })
                    }
                  >
                    Calcular 21 %
                  </button>
                </div>
              )}
              <Field
                label="Percepciones (opcional)"
                {...money('perceptions')}
              />
            </div>
            <dl>
              <SummaryRow label="Total calculado">
                {pesos(summary.expected)}
              </SummaryRow>
              {summary.total !== undefined && (
                <SummaryRow label="Total del comprobante">
                  {pesos(summary.total)}
                </SummaryRow>
              )}
            </dl>
            {summary.total === undefined && (
              <p className="purchase-muted">
                Si completás el total, lo comparamos con los renglones.
              </p>
            )}
            {summary.total !== undefined &&
              (summary.difference === undefined ? (
                <p className="purchase-match">
                  <PurchaseIcon name="check" /> Los importes coinciden
                </p>
              ) : (
                <p className="purchase-note" role="status">
                  Hay una diferencia de {pesos(summary.difference)}.
                </p>
              ))}
          </section>
          <section className="purchase-card">
            <h2>Al confirmar</h2>
            <dl>
              <SummaryRow label="Entran al stock">
                {formatMicros(summary.units)}{' '}
                {summary.units === 1_000_000n ? 'unidad' : 'unidades'}
              </SummaryRow>
              <SummaryRow label="Productos que suman">
                {summary.existing}
              </SummaryRow>
              <SummaryRow label="Productos nuevos">
                {summary.created}
              </SummaryRow>
            </dl>
            <label className="purchase-check">
              <input
                type="checkbox"
                checked={draft.updateCosts}
                onChange={(event) =>
                  change({ updateCosts: event.target.checked })
                }
              />
              Actualizar el último costo{withVat && ', sin IVA'}
            </label>
            <p className="purchase-muted">
              El precio de venta de los productos existentes no cambia.
            </p>
          </section>
        </div>
        {saved && (
          <button
            type="button"
            className="link-button purchase-remove"
            aria-haspopup="dialog"
            onClick={() => setPanel({ kind: 'delete' })}
          >
            Borrar este borrador
          </button>
        )}
      </fieldset>
      {!desktop && <div className="purchase-footer">{actionsBar}</div>}

      {guard.dialog}
      {panel?.kind === 'line' && (
        <LineDialog
          line={panel.line}
          mode={panel.mode}
          isNew={panel.isNew}
          supplierName={draft.supplierName}
          errors={lineErrorsOf(panel.line.key)}
          onDismiss={() => setPanel(undefined)}
          onRemove={() => {
            actions.remove(panel.line.key);
            setPanel(undefined);
          }}
          onSave={(line) => {
            if (panel.isNew) {
              setLines((lines) => [...lines, line]);
              setAdded((count) => count + 1);
            } else actions.change(line.key, line);
            setPanel(undefined);
          }}
        />
      )}
      {panel?.kind === 'confirm' && (
        <Modal
          eyebrow="Factura"
          title="¿Confirmar el ingreso?"
          busy={busy}
          onDismiss={() => setPanel(undefined)}
        >
          <dl className="purchase-rows">
            <SummaryRow label={draft.supplierName}>
              {draft.documentNumber || documentTypes[draft.documentType]}
            </SummaryRow>
            <SummaryRow label="Entran al stock">
              {formatMicros(summary.units)}{' '}
              {summary.units === 1_000_000n ? 'unidad' : 'unidades'}
            </SummaryRow>
            <SummaryRow label="Productos nuevos">{summary.created}</SummaryRow>
            <SummaryRow label="Costos que se actualizan">
              {draft.updateCosts ? summary.existing : 0}
            </SummaryRow>
          </dl>
          <p className="purchase-muted">
            Después no se edita. Si hay un error, el Dueño la anula y se carga
            de nuevo.
          </p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setPanel(undefined)}
            >
              Volver a revisar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => confirm(false)}
            >
              {busy ? 'Confirmando…' : 'Confirmar ingreso'}
            </button>
          </div>
        </Modal>
      )}
      {panel?.kind === 'difference' && (
        <Modal
          eyebrow="Factura"
          title="Los importes no coinciden"
          busy={busy}
          onDismiss={() => setPanel(undefined)}
        >
          <dl className="purchase-rows">
            <SummaryRow label="Total calculado">
              {pesos(summary.expected)}
            </SummaryRow>
            {summary.total !== undefined && (
              <SummaryRow label="Total del comprobante">
                {pesos(summary.total)}
              </SummaryRow>
            )}
            {summary.difference !== undefined && (
              <SummaryRow label="Diferencia">
                {pesos(summary.difference)}
              </SummaryRow>
            )}
          </dl>
          <p className="purchase-muted">
            Revisá cantidades y costos, o si falta un renglón. Si aceptás la
            diferencia, entran {formatMicros(summary.units)} unidades al stock.
          </p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => confirm(true)}
            >
              Aceptar y confirmar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setPanel(undefined)}
            >
              Revisar renglones
            </button>
          </div>
        </Modal>
      )}
      {panel?.kind === 'duplicated' && (
        <Modal
          eyebrow="Factura"
          title="Esta factura ya se cargó"
          busy={busy}
          onDismiss={() => setPanel(undefined)}
        >
          <p>{panel.message} No sumamos nada de nuevo.</p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={remove}
            >
              Borrar este borrador
            </button>
            <Link
              className="purchase-strong"
              to={`/productos/facturas/${encodeURIComponent(panel.purchaseId)}`}
            >
              Ver la que está cargada
            </Link>
          </div>
        </Modal>
      )}
      {panel?.kind === 'delete' && (
        <Modal
          title="¿Borrar el borrador?"
          confirm={{ tone: 'danger', subject: draft.supplierName || undefined }}
          busy={busy}
          onDismiss={() => setPanel(undefined)}
        >
          <p>Se pierden los renglones cargados. El stock no cambia.</p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setPanel(undefined)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="danger-solid"
              disabled={busy}
              onClick={remove}
            >
              Borrar
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
