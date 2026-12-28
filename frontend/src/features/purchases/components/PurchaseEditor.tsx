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
  type ProductRef,
  type Purchase,
} from '../api/purchases';
import { photoUrl } from '../api/readings';
import {
  addsVat,
  awaitsPrice,
  countOf,
  documentTypes,
  emptyDraft,
  entering,
  errorsOf,
  existingLine,
  lineName,
  newProductLine,
  priceWithMarkup,
  productCount,
  productFrom,
  proposal,
  readApiErrors,
  repeatsOf,
  reviewOf,
  sellsAtLoss,
  summarize,
  toDraft,
  toInput,
  unitCostCents,
  type Draft,
  type DraftLine,
  type FieldErrors,
} from '../lib/draft';
import { formatMicros, formatNumber } from '../lib/numbers';
import { useDraftGuard } from '../lib/useDraftGuard';
import { useInvoicePhoto } from '../lib/useInvoicePhoto';
import { DocumentDialog } from './DocumentDialog';
import { NewProductDialog } from './NewProductDialog';
import { BulkReview } from './BulkReview';
import { PhotoButton } from './PhotoButton';
import { PhotoError } from './PhotoError';
import { ProductChoiceDialog } from './ProductChoiceDialog';
import { ProductLines, quantityId } from './ProductLines';
import { ProductSearch } from './ProductSearch';
import { PurchaseHeading, SummaryRow } from './PurchaseHeading';
import { PurchaseIcon } from './PurchaseIcon';
import { ReadLines } from './ReadLines';

type Panel =
  | { kind: 'confirm' | 'difference' | 'delete' | 'document' }
  | { kind: 'duplicated'; purchaseId: string }
  | { kind: 'product'; line: DraftLine; isEdit: boolean }
  | { kind: 'choose'; line: DraftLine };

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

const views = { all: 'Todos', review: 'Para revisar', ready: 'Listos' };
type View = keyof typeof views;

/**
 * Carga de productos: primero qué entró y cuánto; la factura es un dato opcional. Si vino de una
 * foto, muestra lo que se leyó y qué falta revisar antes de sumar el stock.
 */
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
  const [panel, setPanel] = useState<Panel | undefined>(() =>
    purchase?.duplicateOf
      ? { kind: 'duplicated', purchaseId: purchase.duplicateOf }
      : undefined,
  );
  const reading = purchase?.reading;
  const [view, setView] = useState<View>('all');
  const [searching, setSearching] = useState(!reading);
  const [focused, setFocused] = useState<{ key: string }>();

  const summary = summarize(draft);
  const { document } = draft;
  const count = summary.stocked.length;
  const unitsText = countOfUnits(summary.units);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const guard = useDraftGuard(dirty, busy);
  const close = () => setPanel(undefined);
  const newPhoto = useInvoicePhoto({
    replaces: saved?.id,
    onStarted: guard.leave,
  });
  const toReview = reading ? draft.lines.filter(reviewOf) : [];
  const ready = draft.lines.filter((line) => !toReview.includes(line));
  const sure =
    reading && catalog
      ? toReview.flatMap((line) => {
          if (reviewOf(line) !== 'product') return [];
          const found = proposal(line, catalog);
          return found?.isSure ? [{ line, ...found }] : [];
        })
      : [];
  const toPrice =
    reading && catalog
      ? draft.lines.filter((line) => awaitsPrice(line, catalog))
      : [];
  const losses = catalog
    ? draft.lines.filter((line) => sellsAtLoss(line, catalog))
    : [];
  const repeats = repeatsOf(draft.lines);
  const notes = new Map<string, string[]>();
  const addNote = (line: DraftLine, note: string) =>
    notes.set(line.key, [...(notes.get(line.key) ?? []), note]);
  for (const line of losses) {
    // Hasta saber cuánto trae la caja no se conoce el costo de una unidad.
    if (reading && reviewOf(line) === 'package') continue;
    const product = catalog?.find(({ id }) => id === line.product?.id);
    if (product?.salePrice)
      addNote(
        line,
        `Lo vendés a ${pesos(product.salePrice)} y ahora cuesta ${pesos(unitCostCents(line) ?? 0n)}. El precio se cambia desde la ficha del producto.`,
      );
    // La revisión de una foto ya lo pregunta en el renglón.
    else if (!reading) addNote(line, 'Con ese precio no queda ganancia.');
  }
  for (const group of repeats)
    for (const line of group)
      addNote(
        line,
        line.resolution === 'NEW'
          ? `Hay ${group.length} renglones nuevos con este nombre. Se crearía un producto por cada uno.`
          : `${group.length} renglones van a este producto. Se suman las cantidades${draft.updateCosts ? ' y queda el costo del último' : ''}.`,
      );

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
  function removeLine(key: string) {
    setLines((lines) => lines.filter((line) => line.key !== key));
    clearErrors((name) => name.startsWith(`${key}.`));
  }
  /** Vincula un renglón leído y vuelve a preguntar cuántas trae la caja. */
  function chooseProduct(line: DraftLine, product: ProductRef) {
    changeLine(line.key, {
      resolution: 'EXISTING',
      product,
      packageChecked: line.unitsPerPackage !== '1',
    });
    close();
  }
  const createFrom = (line: DraftLine) =>
    setPanel({
      kind: 'product',
      line: {
        ...line,
        resolution: 'NEW',
        newProduct: productFrom(line, codeTaken(line.key)),
      },
      isEdit: true,
    });
  function saveProduct(changed: DraftLine, isEdit: boolean) {
    const before = draft.lines.find(({ key }) => key === changed.key);
    const samePrice =
      before?.newProduct.salePrice === changed.newProduct.salePrice;
    const line = {
      ...changed,
      priceChecked: samePrice && changed.priceChecked,
      hasMarkup: samePrice && changed.hasMarkup,
    };
    if (isEdit) changeLine(line.key, line);
    else setLines((lines) => [...lines, line]);
    close();
  }
  function setPrice(line: DraftLine, salePrice: string) {
    changeLine(line.key, {
      resolution: 'NEW',
      newProduct: { ...productFrom(line, codeTaken(line.key)), salePrice },
      priceChecked: false,
      hasMarkup: false,
    });
  }
  /** Pone precio a todos los productos nuevos, salvo a los que la persona ya le puso uno. */
  function applyMarkup(percent: string) {
    const codes = new Set<string>();
    const changed = new Map<string, Partial<DraftLine>>();
    for (const line of toPrice) {
      const isTaken = codeTaken(line.key);
      const newProduct = productFrom(
        line,
        (code) => codes.has(code) || isTaken(code),
      );
      codes.add(newProduct.code.trim().toUpperCase());
      const salePrice = priceWithMarkup(unitCostCents(line) ?? 0n, percent);
      changed.set(line.key, {
        resolution: 'NEW',
        newProduct: { ...newProduct, salePrice },
        priceChecked: false,
        hasMarkup: true,
      });
    }
    setLines((lines) =>
      lines.map((line) => ({ ...line, ...changed.get(line.key) })),
    );
    setErrors({});
  }
  function acceptSure() {
    const accepted = new Map(sure.map((item) => [item.line.key, item]));
    setLines((lines) =>
      lines.map((line) => {
        const found = accepted.get(line.key);
        return found
          ? {
              ...line,
              resolution: 'EXISTING',
              product: found.product,
              unitsPerPackage: formatNumber(found.unitsPerPackage),
              packageChecked: found.unitsPerPackage !== '1',
            }
          : line;
      }),
    );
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
  function check(isFinal = true) {
    const converted = toInput(draft, isFinal);
    if ('input' in converted) return converted.input;
    showErrors(
      converted.errors,
      new ApiError(400, 'Revisá los datos marcados.'),
    );
    return undefined;
  }

  /** Guarda el borrador si hace falta; `undefined` si hay datos por corregir. */
  async function store(isFinal = true) {
    const input = check(isFinal);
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
      if (!(await store(false))) return;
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
        disabled={busy || !count || toReview.length > 0}
        onClick={review}
      >
        {toReview.length
          ? `Revisá ${productCount(toReview.length)}`
          : `Cargar ${count ? productCount(count) : 'productos'}`}
      </button>
    </>
  );

  return (
    <main className="purchase-page">
      <PurchaseHeading
        back={{ to: '/productos', label: 'Volver a productos' }}
        caption={
          reading
            ? desktop
              ? 'Los leímos de la foto. Podés corregir cualquier dato.'
              : 'Los leímos de la foto'
            : purchase
              ? 'Quedó sin terminar. El stock se suma cuando confirmes.'
              : desktop && 'Sumá lo que entró al taller.'
        }
        title={reading ? 'Revisar' : 'Cargar'}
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
      {newPhoto.error && (
        <Alert tone="error">
          <PhotoError error={newPhoto.error} current={saved?.id} />
        </Alert>
      )}
      <fieldset
        className={`purchase-form ${reading ? 'purchase-review' : 'purchase-columns'}`}
        disabled={busy || newPhoto.busy}
      >
        <div className="purchase-main">
          {(sure.length > 1 || toPrice.length > 1) && (
            <BulkReview
              sureCount={sure.length}
              priceCount={toPrice.length}
              withoutVat={Boolean(document && addsVat(document.documentType))}
              onAccept={acceptSure}
              onMarkup={applyMarkup}
            />
          )}
          {reading && (
            <div className="purchase-review-tools">
              {desktop && (
                <div
                  className="purchase-segments"
                  role="group"
                  aria-label="Filtrar productos"
                >
                  {(Object.keys(views) as View[]).map((value) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={view === value}
                      onClick={() => setView(value)}
                    >
                      {views[value]} ·{' '}
                      {
                        {
                          all: draft.lines.length,
                          review: toReview.length,
                          ready: ready.length,
                        }[value]
                      }
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                className="purchase-button"
                aria-expanded={searching}
                onClick={() => setSearching(!searching)}
              >
                <PurchaseIcon name="plus" /> Agregar producto
              </button>
            </div>
          )}
          {products.status === 'error' ? (
            <ProductQueryError
              message={`No pudimos consultar tus productos. ${products.message}`}
              retry={retry}
            />
          ) : !searching ? null : (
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
          {/* Sin el catálogo, un producto que ya existe parecería nuevo. */}
          {reading && !catalog && products.status === 'loading' && (
            <output>Buscando los productos en tu stock…</output>
          )}
          {reading &&
            catalog &&
            (desktop
              ? [
                  {
                    title: undefined,
                    lines: { all: draft.lines, review: toReview, ready }[view],
                  },
                ]
              : [
                  { title: 'Para revisar', lines: toReview },
                  { title: 'Listos', lines: ready },
                ]
            ).map(({ title, lines }) => (
              <ReadLines
                key={title ?? 'todos'}
                title={title}
                lines={lines}
                catalog={catalog}
                errors={errors}
                notes={notes}
                onChange={changeLine}
                onChoose={(line) => setPanel({ kind: 'choose', line })}
                onCreate={createFrom}
                onPrice={setPrice}
              />
            ))}
          {!reading && draft.lines.length > 0 && (
            <>
              <h2 className="purchase-mobile">Vas a cargar · {count}</h2>
              <ProductLines
                lines={draft.lines}
                catalog={catalog ?? []}
                errors={errors}
                notes={notes}
                onChange={changeLine}
                onEdit={(line) =>
                  setPanel({ kind: 'product', line, isEdit: true })
                }
                onRemove={removeLine}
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
              {reading
                ? 'El precio de venta de los productos que ya tenés no cambia.'
                : 'Si dejás un costo vacío, queda el último que tenía el producto.'}
            </p>
            {reading && (
              <label className="purchase-check">
                <input
                  type="checkbox"
                  checked={draft.updateCosts}
                  onChange={(event) => {
                    const updateCosts = event.target.checked;
                    setDraft((current) => ({ ...current, updateCosts }));
                  }}
                />
                Actualizar el último costo
                {document && addsVat(document.documentType) && ', sin IVA'}
              </label>
            )}
          </section>
          <DocumentCard
            draft={draft}
            compact={!desktop}
            onEdit={() => setPanel({ kind: 'document' })}
          />
          {reading?.hasPhoto && (
            <section className="purchase-card purchase-photo">
              <h2>Foto</h2>
              <img src={photoUrl(reading.id)} alt="Foto de la factura" />
              <div className="purchase-answers">
                <a
                  className="purchase-button"
                  href={photoUrl(reading.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ver grande
                </a>
                <PhotoButton
                  label="Cambiar foto"
                  className="purchase-button"
                  busy={newPhoto.busy}
                  onChoose={newPhoto.choose}
                />
              </div>
            </section>
          )}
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
      {panel?.kind === 'choose' && (
        <ProductChoiceDialog
          line={panel.line}
          catalog={catalog ?? []}
          onSelect={(product) => chooseProduct(panel.line, product)}
          onCreate={() => createFrom(panel.line)}
          onIgnore={() => {
            changeLine(panel.line.key, { resolution: 'IGNORED' });
            close();
          }}
          onRemove={() => {
            removeLine(panel.line.key);
            close();
          }}
          onDismiss={close}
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
          {losses.length > 0 && (
            <p className="purchase-note">
              Sin ganancia, porque se venden a lo que cuestan o menos:{' '}
              {[...new Set(losses.map(lineName))].join(', ')}.
            </p>
          )}
          {repeats.length > 0 && (
            <p className="purchase-note">
              En más de un renglón:{' '}
              {repeats.map(([line]) => lineName(line)).join(', ')}.
            </p>
          )}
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
            Ya hay un ingreso de {document?.supplierName} con esa factura. No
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
