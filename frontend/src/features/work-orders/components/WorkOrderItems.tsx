import { useState, type RefObject } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import type { Product } from '../../products/api/products';
import type { StockMovement } from '../../products/api/movements';
import { ProductPicker } from '../../products/components/ProductPicker';
import { StockMovementDialog } from '../../products/components/StockMovementDialog';
import {
  quantity as formatQuantity,
  remainingQuantity,
  stockAfter,
  stockOperation,
  stockQuantity,
  units,
} from '../../products/lib/stock';
import {
  addWorkOrderItem,
  returnWorkOrderItem,
  type WorkOrderItem,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderMutationError } from './WorkOrderMutationError';

const labels = { SERVICE: 'Servicio', PART: 'Repuesto' };

function readFormText(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export function WorkOrderItems({
  id,
  items,
  canAdd,
  canUseCatalog,
  canReturn,
  canAllowNegative,
  operations,
  onAdded,
  onReturned,
  onPending,
  onDraftChange,
}: Readonly<{
  id: string;
  items: WorkOrderItem[];
  canAdd: boolean;
  canUseCatalog: boolean;
  canReturn: boolean;
  canAllowNegative: boolean;
  operations: RefObject<Map<string, string>>;
  onAdded: (item: WorkOrderItem) => Promise<void>;
  onReturned: () => Promise<void>;
  onPending: (pending: boolean) => void;
  onDraftChange: (formId: string | undefined) => void;
}>) {
  const { run, pending, error, clearError } = useWorkOrderMutation(onPending);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState(false);
  const [type, setType] = useState<'SERVICE' | 'PART'>('SERVICE');
  const [source, setSource] = useState('catalog');
  const [selected, setSelected] = useState<Product>();
  const [catalogError, setCatalogError] = useState('');
  const [allowNegative, setAllowNegative] = useState(false);
  const [returning, setReturning] = useState<WorkOrderItem>();
  const [confirmed, setConfirmed] = useState<StockMovement>();
  const [quantityText, setQuantityText] = useState('1');
  const fromCatalog = type === 'PART' && canUseCatalog && source === 'catalog';

  function closeForm() {
    setDraft(false);
    onDraftChange(undefined);
    setShowForm(false);
  }

  function markDirty() {
    setDraft(true);
    onDraftChange('order-item');
  }

  function openForm() {
    setType('SERVICE');
    setSource('catalog');
    setSelected(undefined);
    setCatalogError('');
    setAllowNegative(false);
    setQuantityText('1');
    clearError();
    setShowForm(true);
  }

  return (
    <section className="work-order-panel work-order-edit-panel ot-card ot-items">
      <h2>Repuestos y servicios</h2>
      {confirmed && (
        <Alert tone="success">
          Devolución registrada para{' '}
          {items.find((item) => item.id === confirmed.workOrderItemId)
            ?.description ?? 'el consumo seleccionado'}
          . Se repusieron {units(confirmed.quantity)}. Existencia confirmada:{' '}
          {units(confirmed.balanceAfter)}.
        </Alert>
      )}
      {items.length === 0 && (
        <p className="muted">
          Todavía no hay repuestos ni servicios registrados.
        </p>
      )}
      <ul className="work-order-records ot-item-list">
        {items.map((item) => {
          const remaining = item.productId
            ? remainingQuantity(item.quantity, item.returnedQuantity)
            : null;
          return (
            <li key={item.id}>
              <div className="ot-item-text">
                <strong>{item.description}</strong>
                <p>
                  {[
                    labels[item.type],
                    item.code,
                    `Cantidad ${item.quantity.replace('.', ',')}`,
                    item.loadedBy?.name,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {item.type === 'PART' && (
                  <p
                    className={`ot-item-origin${item.productId ? '' : ' ot-item-free'}`}
                  >
                    {item.productId
                      ? `Del catálogo · −${formatQuantity(item.quantity)} stock`
                      : 'Fuera de catálogo · no mueve stock'}
                  </p>
                )}
                {item.voidedAt && <p>Anulado · {item.voidReason}</p>}
                {item.productId && (
                  <p>
                    Devuelto al stock: {units(item.returnedQuantity ?? '0')}.
                    {canUseCatalog && (
                      <>
                        {' '}
                        <Link
                          to={`/productos/${encodeURIComponent(item.productId)}`}
                        >
                          Ver producto
                        </Link>
                      </>
                    )}
                  </p>
                )}
              </div>
              {item.productId && canReturn && remaining !== '0.000' && (
                <button
                  type="button"
                  className="secondary"
                  aria-haspopup="dialog"
                  disabled={pending}
                  aria-label={`Registrar devolución de ${item.description}`}
                  onClick={() => setReturning(item)}
                >
                  Devolver
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {items.some((item) => item.productId) && (
        <p className="muted ot-items-note">
          Los repuestos del catálogo descuentan stock al guardarse. Si sobra
          algo, registrá la devolución: el historial no se borra.
        </p>
      )}
      {canReturn && returning && (
        <StockMovementDialog
          kind="return"
          scope={`${id}:return:${returning.id}`}
          operations={operations}
          onPending={onPending}
          onDismiss={() => setReturning(undefined)}
          submit={(body) => returnWorkOrderItem(id, returning.id, body)}
          onSaved={async (movement) => {
            setConfirmed(movement);
            setReturning(undefined);
            await onReturned();
          }}
        >
          <div>
            <strong>{returning.description}</strong>
            <p>Consumo original: {units(returning.quantity)}.</p>
            <p>
              Pendiente de devolución:{' '}
              {units(
                remainingQuantity(
                  returning.quantity,
                  returning.returnedQuantity,
                ),
              )}
              .
            </p>
          </div>
        </StockMovementDialog>
      )}
      {canAdd && !showForm && (
        <button
          type="button"
          className="work-order-next"
          disabled={pending}
          onClick={openForm}
        >
          Agregar servicio o repuesto
        </button>
      )}
      {canAdd && showForm && (
        <Modal
          title="Agregar servicio o repuesto"
          eyebrow="Orden de trabajo"
          dockedForm
          busy={pending}
          hasDraft={draft}
          onDismiss={closeForm}
        >
          {(requestDismiss) => (
            <form
              id="order-item"
              className="work-order-item-form"
              onChange={markDirty}
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const quantity = readFormText(data, 'quantity').replace(
                  ',',
                  '.',
                );
                if (fromCatalog && !selected) {
                  setCatalogError('Elegí un repuesto del catálogo.');
                  return;
                }
                const negativeStockReason = readFormText(
                  data,
                  'negativeStockReason',
                );
                if (fromCatalog && allowNegative && !negativeStockReason) {
                  setCatalogError('Ingresá el motivo del stock negativo.');
                  return;
                }
                const payload =
                  fromCatalog && selected
                    ? {
                        type: 'PART' as const,
                        productId: selected.id,
                        quantity,
                        negativeStockReason: negativeStockReason || undefined,
                      }
                    : {
                        type,
                        description: readFormText(data, 'description'),
                        code: readFormText(data, 'code') || null,
                        quantity,
                      };
                setCatalogError('');
                void run(async () => {
                  const item = await stockOperation(
                    operations.current,
                    `${id}:item`,
                    payload,
                    (body) => addWorkOrderItem(id, body),
                  );
                  closeForm();
                  await onAdded(item);
                });
              }}
            >
              <fieldset className="work-order-main" disabled={pending}>
                <ItemChoice
                  legend="Tipo"
                  name="type"
                  value={type}
                  options={[
                    ['SERVICE', 'Servicio'],
                    ['PART', 'Repuesto'],
                  ]}
                  onChange={(next) => {
                    setType(next === 'PART' ? 'PART' : 'SERVICE');
                    setAllowNegative(false);
                    setCatalogError('');
                    clearError();
                  }}
                />
                {type === 'PART' && canUseCatalog && (
                  <ItemChoice
                    legend="Origen del repuesto"
                    name="source"
                    value={source}
                    options={[
                      ['catalog', 'Del catálogo'],
                      ['manual', 'Carga libre'],
                    ]}
                    onChange={(next) => {
                      setSource(next);
                      setAllowNegative(false);
                      setCatalogError('');
                      clearError();
                    }}
                  />
                )}
                {fromCatalog ? (
                  <>
                    <ProductPicker
                      selected={selected}
                      disabled={pending}
                      onSelect={(product) => {
                        markDirty();
                        setSelected(product);
                        setCatalogError('');
                        setAllowNegative(false);
                        clearError();
                      }}
                      error={catalogError}
                    />
                    <button
                      type="button"
                      className="link-button ot-free-text"
                      onClick={() => {
                        markDirty();
                        setSource('manual');
                        setAllowNegative(false);
                        setCatalogError('');
                        clearError();
                      }}
                    >
                      ¿No está en el catálogo? Cargar como texto libre
                    </button>
                  </>
                ) : (
                  <>
                    <Field
                      name="description"
                      label="Descripción"
                      required
                      maxLength={300}
                    />
                    <Field
                      name="code"
                      label="Código (opcional)"
                      maxLength={60}
                    />
                  </>
                )}
                <QuantityStepper
                  value={quantityText}
                  onChange={(next) => {
                    markDirty();
                    setQuantityText(next);
                    setAllowNegative(false);
                  }}
                />
                {fromCatalog && selected && (
                  <StockForecast
                    product={selected}
                    requested={stockQuantity(quantityText)}
                    canAllowNegative={canAllowNegative}
                  />
                )}
                <WorkOrderMutationError error={error} />
                {fromCatalog &&
                  selected &&
                  canAllowNegative &&
                  !allowNegative &&
                  (error?.code === 'INSUFFICIENT_STOCK' ||
                    exceedsStock(selected, quantityText)) && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setAllowNegative(true)}
                    >
                      Autorizar consumo sin stock
                    </button>
                  )}
                {fromCatalog && allowNegative && (
                  <>
                    <Field
                      name="negativeStockReason"
                      label="Motivo de la excepción"
                      hint="Queda registrado en el historial del producto."
                      required
                      maxLength={500}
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
              <div className="workspace-modal-actions workspace-modal-actions-primary-first">
                <button type="submit" disabled={pending}>
                  {pending
                    ? 'Agregando…'
                    : fromCatalog && allowNegative
                      ? 'Autorizar y descontar'
                      : 'Confirmar carga'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={pending}
                  onClick={requestDismiss}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </section>
  );
}

/* Dos opciones como botones, según el tablero «Orden · Agregar servicio o
   repuesto» del artifact. Son radios para que funcionen con teclado. */
function ItemChoice({
  legend,
  name,
  value,
  options,
  onChange,
}: Readonly<{
  legend: string;
  name: string;
  value: string;
  options: ReadonlyArray<readonly [string, string]>;
  onChange: (value: string) => void;
}>) {
  return (
    <fieldset className="ot-choice">
      <legend>{legend}</legend>
      <div>
        {options.map(([optionValue, label]) => (
          <label key={optionValue}>
            <input
              type="radio"
              name={name}
              value={optionValue}
              checked={value === optionValue}
              onChange={() => onChange(optionValue)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function exceedsStock(product: Product, text: string) {
  const requested = stockQuantity(text);
  return (
    requested !== undefined && stockAfter(product, requested).startsWith('-')
  );
}

/** Disponibilidad antes de guardar. La API vuelve a comprobarla al descontar. */
function StockForecast({
  product,
  requested,
  canAllowNegative,
}: Readonly<{
  product: Product;
  requested?: string;
  canAllowNegative: boolean;
}>) {
  if (!requested) return null;
  const after = stockAfter(product, requested);
  if (!after.startsWith('-'))
    return (
      <p className="ot-stock-forecast">
        Quedan {units(after)} en stock después de guardar.
      </p>
    );
  return (
    <div className="ot-stock-forecast ot-stock-short" role="status">
      <strong>
        Hay {units(product.currentStock)} y pediste {formatQuantity(requested)}.
      </strong>
      <p>
        {canAllowNegative
          ? 'Registrá una entrada de stock o autorizá el consumo sin stock: la excepción queda registrada.'
          : 'Registrá una entrada de stock o pedile al Dueño que autorice el consumo sin stock.'}
      </p>
    </div>
  );
}

/** Cantidad con botones de a una unidad; admite decimales escritos a mano. */
function QuantityStepper({
  value,
  onChange,
}: Readonly<{ value: string; onChange: (value: string) => void }>) {
  const current = Number(value.replace(',', '.'));
  const valid = value.trim() !== '' && Number.isFinite(current);
  const step = (delta: number) =>
    onChange(String(Math.max(1, Math.floor((valid ? current : 1) + delta))));
  return (
    <div className="ot-quantity">
      <Field
        name="quantity"
        label="Cantidad"
        inputMode="decimal"
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={13}
      />
      <div className="ot-quantity-buttons">
        <button
          type="button"
          className="secondary"
          aria-label="Restar uno"
          disabled={!valid || current <= 1}
          onClick={() => step(-1)}
        >
          −
        </button>
        <button
          type="button"
          className="secondary"
          aria-label="Sumar uno"
          onClick={() => step(1)}
        >
          +
        </button>
      </div>
    </div>
  );
}
