import { useUnsavedEstimate } from '../lib/useUnsavedEstimate';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, toApiError } from '../../../shared/api/http';
import { useSuccessNotice } from '../../../shared/ui/Alert';
import { DiscountFields } from '../components/DiscountFields';
import {
  addEstimateItem,
  createEstimate,
  removeEstimateItem,
  reviseEstimate,
  updateEstimate,
  updateEstimateItem,
  type Estimate,
  type EstimateItemInput,
} from '../api/estimates';
import {
  EstimateContactFields,
  EstimateTermsFields,
} from '../components/EstimateContactFields';
import { EstimateItemDialog } from '../components/EstimateItemDialog';
import { EstimateItemsEditor } from '../components/EstimateItemsEditor';
import { DiscardChangesDialog } from '../../../shared/ui/DiscardChangesDialog';
import {
  EstimateError,
  EstimateLayout,
  EstimateLink,
  useDesktop,
  useEstimateList,
  EstimateTotals,
  estimateUrl,
} from '../components/EstimateLayout';
import {
  estimateHeaderBody,
  estimateTotals,
  initialHeader,
  initialItems,
  MAX_ESTIMATE_ITEMS,
  type DraftHeader,
  type DraftItem,
} from '../lib/editor';
import { discountLabel, localDate } from '../lib/format';

export function EstimateEditorPage({
  initial,
  fromList = false,
}: Readonly<{ initial?: Estimate; fromList?: boolean }>) {
  const navigate = useNavigate();
  const formId = useId();
  const [form, setForm] = useState(() => initialHeader(initial));
  const [rows, setRows] = useState(() => initialItems(initial));
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [saved, setSaved] = useState(initial);
  const [itemDialog, setItemDialog] = useState<DraftItem | 'new' | null>(null);
  const [error, setError] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const active = useRef(false);
  const itemCounter = useRef(0);
  const totals = estimateTotals(rows, form);
  const desktop = useDesktop();
  const list = useEstimateList();
  const notify = useSuccessNotice();
  const back = saved && !fromList ? estimateUrl(saved.id) : list.to;
  const { blocker, markSaved } = useUnsavedEstimate(
    removedIds.length > 0 ||
      rows.some((row) => row.dirty) ||
      JSON.stringify(form) !== JSON.stringify(initialHeader(saved)),
    busy,
  );
  const revisionVersion = initial?.status === 'SENT' ? initial.version : null;
  const revision = revisionVersion !== null;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const changeForm = (patch: Partial<DraftHeader>) =>
    setForm((current) => ({ ...current, ...patch }));

  function saveItem(
    input: EstimateItemInput,
    _data: FormData,
    keepOpen: boolean,
  ) {
    if (!itemDialog) return;
    if (itemDialog === 'new') {
      const key = 'new-' + itemCounter.current++;
      setRows((current) => [...current, { key, input, dirty: true }]);
    } else {
      const key = itemDialog.key;
      setRows((current) =>
        current.map((row) =>
          row.key === key ? { ...row, input, dirty: true } : row,
        ),
      );
    }
    if (!keepOpen) setItemDialog(null);
  }

  function remove(row: DraftItem) {
    setRows((current) => current.filter(({ key }) => key !== row.key));
    const id = row.id;
    if (id) setRemovedIds((current) => [...current, id]);
  }

  async function saveDraft(header: ReturnType<typeof estimateHeaderBody>) {
    let current = saved;
    if (!current) {
      current = await createEstimate(header);
      setSaved(current);
    }
    const id = current.id;
    for (const itemId of removedIds) {
      if (current.items.some((item) => item.id === itemId)) {
        current = await removeEstimateItem(id, itemId);
        setSaved(current);
      }
      setRemovedIds((pending) =>
        pending.filter((removedId) => removedId !== itemId),
      );
    }
    for (const row of rows) {
      if (!row.dirty) continue;
      let itemId = row.id;
      if (itemId) {
        current = await updateEstimateItem(id, itemId, row.input);
      } else {
        const existingIds = new Set(current.items.map((item) => item.id));
        current = await addEstimateItem(id, row.input);
        itemId = current.items.find((item) => !existingIds.has(item.id))?.id;
      }
      setSaved(current);
      setRows((pending) =>
        pending.map((item) =>
          item.key === row.key ? { ...item, id: itemId, dirty: false } : item,
        ),
      );
    }

    return updateEstimate(id, {
      ...header,
      terms: header.terms === undefined ? current.terms : header.terms,
      validUntil: header.validUntil ?? current.validUntil,
      discount: totals.discount,
    });
  }

  function validate() {
    if (form.recipient === 'customer' && !form.customer) {
      return new ApiError(
        400,
        'Seleccioná un cliente para continuar.',
        undefined,
        {
          customerId: 'Buscá y seleccioná al cliente.',
        },
      );
    }
    if (
      form.vehicleMode === 'text' &&
      form.vehicleYear &&
      (!/^\d{4}$/.test(form.vehicleYear) || Number(form.vehicleYear) < 1886)
    ) {
      const message = 'Ingresá un año entre 1886 y 9999.';
      return new ApiError(400, message, undefined, { vehicleYear: message });
    }
    if (revision && (!form.validUntil || form.validUntil < localDate())) {
      return new ApiError(
        400,
        'Actualizá el vencimiento para emitir la versión.',
        undefined,
        {
          validUntil: 'Ingresá una fecha de hoy o posterior.',
        },
      );
    }
    if (revision && rows.length === 0) {
      return new ApiError(
        400,
        'Agregá al menos un concepto para emitir la versión.',
      );
    }
    if (totals.error || totals.subtotalError) {
      return new ApiError(400, totals.subtotalError || totals.error);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const validation = validate();
    if (validation) {
      setError(validation);
      blocker.reset?.();
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError(undefined);
    const header = estimateHeaderBody(form);
    try {
      const updated =
        revisionVersion !== null && initial
          ? await reviseEstimate(initial.id, {
              ...header,
              validUntil: form.validUntil,
              discount: totals.discount,
              version: revisionVersion,
              items: rows.map(({ input }) => input),
            })
          : await saveDraft(header);
      if (active.current) {
        if (markSaved()) {
          notify(revision ? 'Nueva versión emitida.' : 'Presupuesto guardado.');
          return;
        }
        if (fromList) {
          notify('Presupuesto guardado.');
          navigate(list.to, { replace: true });
          return;
        }
        navigate(estimateUrl(updated.id), {
          replace: true,
          state: {
            ...list.state,
            ...(revision
              ? {
                  revisedEstimateId: updated.id,
                  revisedVersion: updated.version,
                }
              : { savedEstimateId: updated.id }),
          },
        });
      }
    } catch (reason) {
      setError(toApiError(reason));
      blocker.reset?.();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <EstimateLayout
      title={revision ? 'Nueva ' : initial ? 'Editar ' : 'Nuevo '}
      accent={revision ? 'versión' : 'presupuesto'}
      long
      eyebrow={
        revision
          ? initial?.number + ' · Versión vigente ' + revisionVersion
          : (initial?.number ??
            (desktop && 'Cotizá para un cliente o un contacto'))
      }
      back={
        saved && !fromList
          ? { to: back, label: 'Volver al presupuesto' }
          : undefined
      }
    >
      <form
        id={formId}
        className="quote-form"
        onSubmit={(event) => void submit(event)}
        onInvalid={() => {
          if (blocker.state !== 'blocked') return;
          setError(new ApiError(400, 'Revisá los campos del presupuesto.'));
          blocker.reset();
        }}
        aria-busy={busy}
      >
        {error && (
          <EstimateError
            title={
              revision
                ? 'No pudimos emitir la versión.'
                : 'No pudimos guardar el presupuesto.'
            }
            message={
              error.code === 'ESTIMATE_VERSION_MISMATCH'
                ? 'La versión vigente cambió. Volvé a la ficha para consultar la última emisión antes de editarla.'
                : error.message
            }
          />
        )}
        <fieldset className="quote-grid" disabled={busy}>
          <div className="quote-column">
            <EstimateContactFields
              form={form}
              change={changeForm}
              fields={error?.fields ?? {}}
              hasSource={Boolean(initial?.sourceWorkOrder)}
            />
            <EstimateItemsEditor
              rows={rows}
              onEdit={setItemDialog}
              onRemove={remove}
            >
              <DiscountFields
                typeLabel="Descuento"
                form={form}
                setForm={changeForm}
                error={
                  error?.fields['discount.value'] ??
                  (form.discountValue ? totals.error || undefined : undefined)
                }
              />
            </EstimateItemsEditor>
            <EstimateTermsFields
              form={form}
              change={changeForm}
              fields={error?.fields ?? {}}
              editing={Boolean(initial)}
            />
          </div>
          <section className="quote-card quote-summary">
            <h2>Resumen</h2>
            <EstimateTotals
              className="quote-totals"
              subtotal={totals.subtotal}
              discount={totals.discountAmount}
              discountLabel={discountLabel(totals.discount)}
              total={totals.total}
            />
            <div className="quote-stack">
              <button type="submit" className="quote-strong">
                {busy
                  ? revision
                    ? 'Emitiendo…'
                    : 'Guardando…'
                  : revision
                    ? 'Emitir nueva versión'
                    : 'Guardar presupuesto'}
              </button>
              <EstimateLink
                to={back}
                className="quote-button"
                aria-disabled={busy}
                onClick={(event) => {
                  if (busy) event.preventDefault();
                }}
              >
                Cancelar
              </EstimateLink>
            </div>
            {(revision || !initial) && (
              <p className="quote-muted">
                {revision
                  ? 'Al emitir, esta cotización será la versión vigente. Las anteriores quedan disponibles en el historial.'
                  : 'Se guarda como borrador. Después lo marcás como enviado.'}
              </p>
            )}
          </section>
        </fieldset>
      </form>
      {itemDialog && (
        <EstimateItemDialog
          dockedForm
          forEstimate
          showCancel={false}
          canAddAnother={
            itemDialog === 'new' && rows.length + 1 < MAX_ESTIMATE_ITEMS
          }
          initial={itemDialog === 'new' ? undefined : itemDialog.input}
          onSave={saveItem}
          onClose={() => setItemDialog(null)}
        />
      )}
      {blocker.state === 'blocked' && (
        <DiscardChangesDialog
          busy={busy}
          formId={formId}
          onKeepEditing={blocker.reset}
          onDiscard={blocker.proceed}
        />
      )}
    </EstimateLayout>
  );
}
