import { useEffect, useState } from 'react';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Link } from 'react-router';
import { ApiError, toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { dateOnly, pesos } from '../../estimates/lib/format';
import { listProducts, type Product } from '../../products/api/products';
import { ProductQueryError } from '../../products/components/StockBadge';
import {
  confirmPurchase,
  createPurchase,
  deletePurchase,
  updatePurchase,
  type Purchase,
} from '../api/purchases';
import {
  countOf,
  documentTypes,
  emptyDraft,
  entering,
  errorsOf,
  existingLine,
  lineName,
  newProductLine,
  productCount,
  readApiErrors,
  summarize,
  toDraft,
  toInput,
  type Draft,
  type DraftLine,
  type FieldErrors,
} from '../lib/draft';
import { formatMicros } from '../lib/numbers';
import { useDraftGuard } from '../lib/useDraftGuard';
import { DocumentDialog } from './DocumentDialog';
import { NewProductDialog } from './NewProductDialog';
import { ProductLines, quantityId } from './ProductLines';
import { ProductSearch } from './ProductSearch';
import { PurchaseHeading, SummaryRow } from './PurchaseHeading';
import { PurchaseIcon } from './PurchaseIcon';

type Panel =
  | { kind: 'confirm' | 'difference' | 'delete' | 'document' }
  | { kind: 'duplicated'; purchaseId: string }
  | { kind: 'product'; line: DraftLine; isEdit: boolean };

const MAX_LINES = 100;
const documentFields = [
  'supplierName',
  'supplierTaxId',
  'documentType',
  'documentNumber',
  'issuedOn',
  'vat',
  'perceptions',
  'total',
];

/** Carga de productos: primero qué entró y cuánto; la factura es un dato opcional. */
export function PurchaseEditor({
  purchase,
  onSaved,
  onReload,
  onExit,
}: Readonly<{
  purchase?: Purchase;
  /** El ingreso quedó confirmado en el servidor. */
  onSaved: (purchase: Purchase) => void;
  /** Otra persona lo cambió o confirmó: hay que volver a leerlo. */
  onReload: () => void;
  onExit: () => void;
}>) {
  const desktop = useMediaQuery('(min-width: 900px)');
  const notify = useSuccessNotice();
  const { result: products, retry } = useQuery(listProducts, '/products');
  const catalog = products.status === 'success' ? products.data : undefined;
  const [draft, setDraft] = useState<Draft>(() =>
    purchase ? toDraft(purchase) : emptyDraft(),
  );
  const [initial, setInitial] = useState(draft);
  const [saved, setSaved] = useState(purchase);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [focused, setFocused] = useState<{ key: string }>();

  const summary = summarize(draft);
  const { document } = draft;
  const count = summary.stocked.length;
  const unitsText = countOfUnits(summary.units);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const guard = useDraftGuard(dirty, busy);
  const close = () => setPanel(undefined);

  // Después de elegir un producto lo que sigue es escribir la cantidad.
  useEffect(() => {
    if (!focused) return;
    const input = window.document.getElementById(quantityId(focused.key));
    if (input instanceof HTMLInputElement) {
      input.focus();
      input.select();
    }
  }, [focused]);

  function setLines(update: (lines: DraftLine[]) => DraftLine[]) {
    setDraft((current) => ({ ...current, lines: update(current.lines) }));
  }
  function clearErrors(matches: (name: string) => boolean) {
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([name]) => !matches(name)),
      ),
    );
  }
  function changeLine(key: string, values: Partial<DraftLine>) {
    setLines((lines) =>
      lines.map((line) => (line.key === key ? { ...line, ...values } : line)),
    );
    clearErrors((name) => name.startsWith(`${key}.`));
  }
  function addProduct(product: Product) {
    const repeated = draft.lines.find(({ product: p }) => p?.id === product.id);
    const line = repeated ?? existingLine(product);
    if (!repeated) setLines((lines) => [...lines, line]);
    setFocused({ key: line.key });
  }
  function saveProduct(line: DraftLine, isEdit: boolean) {
    if (isEdit) changeLine(line.key, line);
    else setLines((lines) => [...lines, line]);
    close();
  }
  function setDocument(next: Draft['document']) {
    setDraft((current) => ({ ...current, document: next }));
    clearErrors((name) => documentFields.includes(name));
    close();
  }
  const codeTaken = (key: string) => (value: string) => {
    const code = value.trim().toUpperCase();
    return (
      Boolean(
        catalog?.some((product) => product.code.toUpperCase() === code),
      ) ||
      draft.lines.some(
        (line) =>
          line.key !== key &&
          line.resolution === 'NEW' &&
          line.newProduct.code.trim().toUpperCase() === code,
      )
    );
  };

  function showErrors(fields: FieldErrors, error: ApiError) {
    setErrors(fields);
    setFailure(error);
    setPanel(
      documentFields.some((name) => fields[name])
        ? { kind: 'document' }
        : undefined,
    );
  }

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
      setPanel({ kind: 'duplicated', purchaseId });
      return;
    }
    showErrors(readApiErrors(error.fields, draft), error);
  }

  /** Devuelve los datos listos para enviar o marca lo que falta corregir. */
  function check() {
    const converted = toInput(draft);
    if ('input' in converted) return converted.input;
    showErrors(
      converted.errors,
      new ApiError(400, 'Revisá los datos marcados.'),
    );
    return undefined;
  }

  /** Guarda el borrador si hace falta; `undefined` si hay datos por corregir. */
  async function store() {
    const input = check();
    if (!input) return undefined;
    if (saved && !dirty) return saved;
    const result = saved
      ? await updatePurchase(saved.id, saved.version, input)
      : await createPurchase(input);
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
      notify('Guardado para después. El stock todavía no cambió.');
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
      notify('Productos cargados. El stock ya está actualizado.');
      guard.leave(() => onSaved(result));
    });

  const remove = () =>
    run(async () => {
      if (saved) await deletePurchase(saved.id);
      notify('Carga borrada. El stock no cambió.');
      guard.leave(onExit);
    });

  function review() {
    setFailure(undefined);
    setErrors({});
    if (check())
      setPanel({ kind: summary.difference ? 'difference' : 'confirm' });
  }

  const actions = (
    <>
      <button
        type="button"
        className="purchase-button"
        disabled={busy || !(draft.lines.length || document)}
        onClick={saveForLater}
      >
        {desktop ? 'Seguir después' : 'Después'}
      </button>
      <button
        type="button"
        className="purchase-strong"
        aria-haspopup="dialog"
        disabled={busy || !count}
        onClick={review}
      >
        Cargar {count ? productCount(count) : 'productos'}
      </button>
    </>
  );

  return (
    <main className="purchase-page">
      <PurchaseHeading
        back={{ to: '/productos', label: 'Volver a productos' }}
        caption={
          purchase
            ? 'Quedó sin terminar. El stock se suma cuando confirmes.'
            : desktop && 'Sumá lo que entró al taller.'
        }
        title="Cargar"
        accent="productos"
      >
        {desktop && actions}
      </PurchaseHeading>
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
      <fieldset className="purchase-form purchase-columns" disabled={busy}>
        <div className="purchase-main">
          {products.status === 'error' ? (
            <ProductQueryError
              message={`No pudimos consultar tus productos. ${products.message}`}
              retry={retry}
            />
          ) : (
            <ProductSearch
              catalog={catalog}
              full={draft.lines.length >= MAX_LINES}
              onSelect={addProduct}
              onCreate={(name) =>
                setPanel({
                  kind: 'product',
                  line: newProductLine(name),
                  isEdit: false,
                })
              }
            />
          )}
          {draft.lines.length > 0 && (
            <>
              <h2 className="purchase-mobile">Vas a cargar · {count}</h2>
              <ProductLines
                lines={draft.lines}
                catalog={catalog ?? []}
                errors={errors}
                onChange={changeLine}
                onEdit={(line) =>
                  setPanel({ kind: 'product', line, isEdit: true })
                }
                onRemove={(key) => {
                  setLines((lines) => lines.filter((line) => line.key !== key));
                  clearErrors((name) => name.startsWith(`${key}.`));
                }}
              />
            </>
          )}
        </div>
        <div className="purchase-side">
          <section className="purchase-card purchase-summary">
            <h2>Vas a cargar</h2>
            <dl>
              <SummaryRow label="Productos">{count}</SummaryRow>
              <SummaryRow label="Unidades">
                {formatMicros(summary.units * 1000n)}
              </SummaryRow>
              <SummaryRow label="Costo cargado">
                {pesos(summary.subtotal)}
              </SummaryRow>
            </dl>
            <p className="purchase-muted">
              Si dejás un costo vacío, queda el último que tenía el producto.
            </p>
          </section>
          <DocumentCard
            draft={draft}
            compact={!desktop}
            onEdit={() => setPanel({ kind: 'document' })}
          />
          {saved && (
            <button
              type="button"
              className="link-button purchase-remove"
              aria-haspopup="dialog"
              onClick={() => setPanel({ kind: 'delete' })}
            >
              Borrar esta carga
            </button>
          )}
        </div>
      </fieldset>
      {!desktop && <div className="purchase-footer">{actions}</div>}

      {guard.dialog}
      {panel?.kind === 'product' && (
        <NewProductDialog
          line={panel.line}
          isEdit={panel.isEdit}
          errors={errorsOf(errors, panel.line.key)}
          codeTaken={codeTaken(panel.line.key)}
          onDismiss={close}
          onSave={(line) => saveProduct(line, panel.isEdit)}
        />
      )}
      {panel?.kind === 'document' && (
        <DocumentDialog
          document={document}
          errors={errors}
          onDismiss={close}
          onRemove={() => setDocument(null)}
          onSave={setDocument}
        />
      )}
      {panel?.kind === 'confirm' && (
        <Modal
          eyebrow={unitsText}
          title={`¿Cargar ${productCount(count)}?`}
          busy={busy}
          onDismiss={close}
        >
          <dl className="purchase-rows">
            {summary.stocked.map((line) => (
              <SummaryRow
                key={line.key}
                label={`${lineName(line)}${line.resolution === 'NEW' ? ' · nuevo' : ''}`}
              >
                +{formatMicros((entering(line) ?? 0n) * 1000n)}
              </SummaryRow>
            ))}
          </dl>
          <p className="purchase-muted">
            Después no se edita. Si hay un error, el Dueño anula el ingreso y se
            carga de nuevo.
          </p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={close}
            >
              Volver
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => confirm(false)}
            >
              {busy ? 'Cargando…' : 'Cargar al stock'}
            </button>
          </div>
        </Modal>
      )}
      {panel?.kind === 'difference' && (
        <Modal
          eyebrow="Datos de la factura"
          title="El total no coincide"
          busy={busy}
          onDismiss={close}
        >
          <dl className="purchase-rows">
            <SummaryRow label="Suma de los productos">
              {pesos(summary.expected)}
            </SummaryRow>
            {summary.total !== undefined && (
              <SummaryRow label="Total de la factura">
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
            Revisá cantidades y costos, o si falta un producto. Si aceptás la
            diferencia, {summary.units === 1000n ? 'entra' : 'entran'}{' '}
            {unitsText} al stock.
          </p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => confirm(true)}
            >
              Aceptar y cargar
            </button>
            <button type="button" disabled={busy} onClick={close}>
              Revisar productos
            </button>
          </div>
        </Modal>
      )}
      {panel?.kind === 'duplicated' && (
        <Modal
          eyebrow="Datos de la factura"
          title="Estos productos ya se cargaron"
          busy={busy}
          onDismiss={close}
        >
          <p>
            Ya hay un ingreso con esa factura de {document?.supplierName}. No
            sumamos nada de nuevo.
          </p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={remove}
            >
              Borrar esta carga
            </button>
            <Link
              className="purchase-strong"
              to={`/productos/ingresos/${encodeURIComponent(panel.purchaseId)}`}
            >
              Ver ese ingreso
            </Link>
          </div>
        </Modal>
      )}
      {panel?.kind === 'delete' && (
        <Modal
          title="¿Borrar esta carga?"
          confirm={{ tone: 'danger', subject: productCount(count) }}
          busy={busy}
          onDismiss={close}
        >
          <p>Se pierde lo que anotaste. El stock no cambia.</p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={close}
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

/** Milésimas con su unidad: «18 unidades». */
const countOfUnits = (milli: bigint) =>
  milli === 1000n
    ? countOf(1, 'unidad', 'unidades')
    : `${formatMicros(milli * 1000n)} unidades`;

function DocumentCard({
  draft,
  compact,
  onEdit,
}: Readonly<{ draft: Draft; compact: boolean; onEdit: () => void }>) {
  const { document } = draft;
  const { compared, difference, total } = summarize(draft);
  if (!document && compact)
    return (
      <button
        type="button"
        className="purchase-document-row"
        aria-haspopup="dialog"
        onClick={onEdit}
      >
        <PurchaseIcon name="document" />
        <span>
          <strong>¿Tenés la factura?</strong>
          <small>Opcional: proveedor, número y fecha</small>
        </span>
        <PurchaseIcon name="next" />
      </button>
    );
  if (!document)
    return (
      <section className="purchase-card purchase-document">
        <h2>¿Tenés la factura?</h2>
        <p className="purchase-muted">
          No hace falta. Si la agregás, guardamos proveedor y número, y te
          avisamos si ya la cargaste.
        </p>
        <button
          type="button"
          className="purchase-button"
          aria-haspopup="dialog"
          onClick={onEdit}
        >
          Agregar datos de la factura
        </button>
      </section>
    );
  return (
    <section className="purchase-card purchase-document">
      <div className="purchase-card-heading">
        <h2>Datos de la factura</h2>
        <button
          type="button"
          className="purchase-button"
          aria-haspopup="dialog"
          aria-label="Editar datos de la factura"
          onClick={onEdit}
        >
          Editar
        </button>
      </div>
      <dl>
        <SummaryRow label="Proveedor">
          {document.supplierName || 'Falta completar'}
        </SummaryRow>
        <SummaryRow label={documentTypes[document.documentType]}>
          {document.documentNumber || 'Sin número'}
        </SummaryRow>
        {document.issuedOn && (
          <SummaryRow label="Fecha">{dateOnly(document.issuedOn)}</SummaryRow>
        )}
        {document.total && (
          <SummaryRow label="Total">{pesos(total ?? 0n)}</SummaryRow>
        )}
      </dl>
      {!document.documentNumber.trim() && (
        <p className="purchase-muted">
          Sin el número no podemos avisarte si ya la cargaste.
        </p>
      )}
      {compared &&
        (difference === undefined ? (
          <p className="purchase-match">
            <PurchaseIcon name="check" /> Coincide con los productos
          </p>
        ) : (
          <p className="purchase-note" role="status">
            Hay una diferencia de {pesos(difference)} con los productos.
          </p>
        ))}
    </section>
  );
}
