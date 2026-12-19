import { ConceptList } from '../components/ConceptList';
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
import { EstimateContactFields } from '../components/EstimateContactFields';
import { EstimateItemDialog } from '../components/EstimateItemDialog';
import { UnsavedEstimateDialog } from '../components/UnsavedEstimateDialog';
import {
  EstimateError,
  EstimateLayout,
  EstimateLink,
  useEstimateList,
  EstimateTotals,
  estimateUrl,
} from '../components/EstimateLayout';
import {
  estimateHeaderBody,
  estimateTotals,
  initialHeader,
  initialItems,
  type DraftItem,
} from '../lib/editor';
import { localDate } from '../lib/format';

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

  function saveItem(input: EstimateItemInput) {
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
    setItemDialog(null);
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
      title={
        revision
          ? 'Nueva versión del presupuesto'
          : initial
            ? 'Editar presupuesto'
            : 'Nuevo presupuesto'
      }
      section="Cotizaciones / Editor"
      subtitle={
        revision
          ? initial?.number + ' · Versión vigente ' + revisionVersion
          : initial
            ? initial.number
            : 'Cotizá para un cliente o un contacto.'
      }
      desktopSubtitle={
        initial
          ? undefined
          : 'Cotizá para un contacto nuevo o asociá una ficha existente.'
      }
      back={
        saved && !fromList
          ? { to: back, label: 'Volver al presupuesto' }
          : undefined
      }
    >
      <form
        id={formId}
        className="estimate-editor"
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
        <fieldset className="estimate-grid" disabled={busy}>
          <div className="estimate-stack">
            <EstimateContactFields
              form={form}
              change={(patch) =>
                setForm((current) => ({ ...current, ...patch }))
              }
              fields={error?.fields ?? {}}
              hasSource={Boolean(initial?.sourceWorkOrder)}
              editing={Boolean(initial)}
            />
            <section className="estimate-panel">
              <h2>
                <span className="estimate-desktop">Detalle</span>
                <span className="estimate-mobile">Conceptos</span>
              </h2>
              <ConceptList
                rows={rows}
                onEdit={setItemDialog}
                onRemove={remove}
              />
              <DiscountFields
                form={form}
                setForm={(next) => setForm({ ...form, ...next })}
                error={
                  error?.fields['discount.value'] ??
                  (form.discountValue ? totals.error || undefined : undefined)
                }
              />
            </section>
          </div>
          <section className="estimate-panel estimate-editor-summary">
            <h2>Resumen</h2>
            {revision && (
              <p className="estimate-muted">
                Al emitir, esta cotización será la versión vigente. Las
                anteriores quedan disponibles en el historial.
              </p>
            )}
            <EstimateTotals
              subtotal={totals.subtotal}
              discount={totals.discountAmount}
              total={totals.total}
            />
            <div className="estimate-actions">
              <button type="submit">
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
                className="button-link"
                aria-disabled={busy}
                onClick={(event) => {
                  if (busy) event.preventDefault();
                }}
              >
                Cancelar
              </EstimateLink>
            </div>
          </section>
        </fieldset>
      </form>
      {itemDialog && (
        <EstimateItemDialog
          dockedForm
          initial={itemDialog === 'new' ? undefined : itemDialog.input}
          onSave={saveItem}
          onClose={() => setItemDialog(null)}
        />
      )}
      {blocker.state === 'blocked' && (
        <UnsavedEstimateDialog
          busy={busy}
          formId={formId}
          onKeepEditing={blocker.reset}
          onDiscard={blocker.proceed}
        />
      )}
    </EstimateLayout>
  );
}
