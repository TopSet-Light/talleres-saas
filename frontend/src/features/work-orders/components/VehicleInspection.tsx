import { useState } from 'react';
import { formatDateTime } from '../../../shared/lib/format';
import { saveInspection, type WorkOrderDetail } from '../api/work-orders';
import { checks, emptyChecks, outcomes, type Check } from '../lib/inspection';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderMutationError } from './WorkOrderMutationError';
import '../styles/inspection.css';

export function VehicleInspection({
  order,
  editable,
  busy,
  onPending,
  onSaved,
  onDirty,
  reload,
}: Readonly<{
  order: WorkOrderDetail;
  editable: boolean;
  busy: boolean;
  onPending: (busy: boolean) => void;
  onSaved: (order: WorkOrderDetail) => void;
  onDirty: (dirty: boolean) => void;
  reload: () => void;
}>) {
  const record = order.inspection;
  const [items, setItems] = useState(
    () => record?.checks ?? emptyChecks(order.inspectionPoints),
  );
  const [notes, setNotes] = useState(record?.notes ?? '');
  const { run, pending, error } = useWorkOrderMutation(onPending);
  const count = (result: Check['result']) =>
    items.filter((item) => item.result === result).length;
  const reviewed = items.length - count('pending');
  function dirty(values: Check[], text: string) {
    const original = record?.checks ?? emptyChecks(order.inspectionPoints);
    return (
      text !== (record?.notes ?? '') ||
      values.some(
        (value, index) =>
          value.result !== original[index].result ||
          value.note !== original[index].note,
      )
    );
  }
  function change(key: Check['key'], patch: Partial<Check>) {
    const next = items.map((item) =>
      item.key === key ? { ...item, ...patch } : item,
    );
    setItems(next);
    onDirty(dirty(next, notes));
  }
  if (!items.length) return null;
  return (
    <form
      id="order-inspection"
      className="work-order-panel ot-card ot-inspection"
      aria-label="Control general del vehículo"
      onSubmit={(e) => {
        e.preventDefault();
        if (editable && !busy)
          void run(async () =>
            onSaved(
              await saveInspection(order.id, {
                version: record?.version ?? 0,
                checks: items.map(({ key, result, note }) => ({
                  key,
                  result,
                  note,
                })),
                notes,
              }),
            ),
          );
      }}
    >
      <div className="ot-inspection-head">
        <h2>Control general del vehículo</h2>
        <strong>
          {reviewed}/{items.length} revisados
        </strong>
      </div>
      <progress
        max={items.length}
        value={reviewed}
        aria-label="Puntos revisados"
      />
      <p>
        {Object.entries(outcomes)
          .filter(([key]) => count(key as Check['result']))
          .map(([key, label]) => label + ' ' + count(key as Check['result']))
          .join(' · ')}
      </p>
      <div className="ot-checks">
        {items.map(({ key, label, result, note }, index) => (
          <div key={key}>
            <label>
              <span>
                {label ??
                  order.inspectionPoints?.[index]?.label ??
                  checks[key as keyof typeof checks]}
              </span>
              <select
                disabled={!editable || busy}
                data-result={result}
                value={result}
                onChange={(e) =>
                  change(key, { result: e.target.value as Check['result'] })
                }
              >
                {Object.entries(outcomes).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {(note ||
              (editable &&
                (result === 'observed' || result === 'critical'))) && (
              <label className="field">
                <textarea
                  aria-label={
                    'Nota de ' +
                    (label ??
                      order.inspectionPoints?.[index]?.label ??
                      checks[key as keyof typeof checks])
                  }
                  rows={2}
                  maxLength={300}
                  placeholder="Detalle de la revisión"
                  disabled={busy}
                  readOnly={!editable}
                  value={note}
                  onChange={(e) => change(key, { note: e.target.value })}
                />
              </label>
            )}
          </div>
        ))}
      </div>
      {(editable || notes) && (
        <label className="field">
          Observaciones generales
          <textarea
            rows={2}
            maxLength={1000}
            readOnly={!editable}
            disabled={busy}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              onDirty(dirty(items, e.target.value));
            }}
          />
        </label>
      )}
      {record && (
        <p>
          Último control · {record.author.name} ·{' '}
          {formatDateTime(record.createdAt)} · Versión {record.version}
        </p>
      )}
      <WorkOrderMutationError error={error} />
      {editable && dirty(items, notes) && (
        <div className="work-order-actions">
          <small>Cambios sin guardar</small>
          <button
            type="button"
            className="link-button"
            disabled={busy}
            onClick={() => {
              setItems(record?.checks ?? emptyChecks(order.inspectionPoints));
              setNotes(record?.notes ?? '');
              onDirty(false);
            }}
          >
            Descartar cambios
          </button>
        </div>
      )}
      {error?.code === 'INSPECTION_CHANGED' ? (
        <button type="button" onClick={reload}>
          Recargar orden
        </button>
      ) : (
        editable && (
          <button
            className="secondary"
            type="submit"
            disabled={busy || !dirty(items, notes)}
          >
            {pending ? 'Guardando…' : 'Guardar control'}
          </button>
        )
      )}
    </form>
  );
}
