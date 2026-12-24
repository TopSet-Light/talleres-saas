import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { type SubmitEvent, useId, useState } from 'react';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { useSuccessNotice } from '../../../shared/ui/Alert';
import { DraftFormModal } from '../../../shared/ui/DraftFormModal';
import { getVehicleNotes, updateVehicleNotes } from '../api/vehicles';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';

const maxNotes = 2000;

export function VehicleNotes({
  vehicleId,
  vehicleLabel,
  canWrite,
}: Readonly<{ vehicleId: string; vehicleLabel: string; canWrite: boolean }>) {
  const { result, retry } = useQuery(getVehicleNotes, vehicleId);
  const notify = useSuccessNotice();
  const [saved, setSaved] = useState<{ notes: string | null }>();
  const [editing, setEditing] = useState(false);
  const loaded = result.status === 'success' ? result.data : undefined;
  const current = saved ?? loaded;
  const notes = current?.notes ?? '';

  return (
    <>
      <section
        className="record-card vehicle-notes"
        aria-labelledby="vehicle-notes-title"
      >
        <h2 id="vehicle-notes-title">Observaciones</h2>
        {!current && result.status === 'loading' && (
          <RecordSkeleton label="Cargando observaciones…" variant="compact" />
        )}
        {!current && result.status === 'error' && (
          <RecordLoadError
            title="No pudimos cargar las observaciones."
            message={result.message}
            retry={retry}
          />
        )}
        {current && (
          <>
            {notes ? (
              <p className="vehicle-note-text">{notes}</p>
            ) : (
              <p className="record-caption">
                {canWrite
                  ? 'Anotá lo que el equipo tiene que saber antes de trabajar en este vehículo.'
                  : 'Sin observaciones registradas.'}
              </p>
            )}
            {canWrite && (
              <button
                type="button"
                className="secondary"
                aria-haspopup="dialog"
                data-empty={notes ? undefined : true}
                onClick={() => setEditing(true)}
              >
                {notes ? 'Editar observaciones' : 'Agregar observaciones'}
              </button>
            )}
          </>
        )}
      </section>
      {editing && (
        <NotesDialog
          vehicleId={vehicleId}
          vehicleLabel={vehicleLabel}
          initialNotes={notes}
          onDismiss={() => setEditing(false)}
          onSaved={(value) => {
            setSaved(value);
            setEditing(false);
            notify('Observaciones guardadas.');
          }}
        />
      )}
    </>
  );
}

function NotesDialog({
  vehicleId,
  vehicleLabel,
  initialNotes,
  onDismiss,
  onSaved,
}: Readonly<{
  vehicleId: string;
  vehicleLabel: string;
  initialNotes: string;
  onDismiss: () => void;
  onSaved: (value: { notes: string | null }) => void;
}>) {
  const formId = useId();
  const [notes, setNotes] = useState(initialNotes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const changed = notes !== initialNotes;

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !changed) return;
    const value = notes.trim();
    if ([...value].length > maxNotes) {
      setError('Las observaciones admiten hasta 2000 caracteres.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      onSaved(await updateVehicleNotes(vehicleId, value || null));
    } catch (failure) {
      const api = toApiError(failure);
      setError(api.fields.notes ?? api.message);
      setSaving(false);
    }
  }

  return (
    <DraftFormModal
      formId={formId}
      title={initialNotes ? 'Editar observaciones' : 'Agregar observaciones'}
      eyebrow="Vehículos"
      description={vehicleLabel}
      busy={saving}
      hasDraft={changed}
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form
          id={formId}
          className="vehicle-dialog-form"
          onSubmit={save}
          noValidate
        >
          <div className="field">
            <label htmlFor="vehicle-notes">Observaciones del vehículo</label>
            <textarea
              id="vehicle-notes"
              rows={7}
              value={notes}
              disabled={saving}
              aria-describedby="vehicle-notes-hint"
              onChange={(event) => {
                setNotes(event.target.value);
                setError('');
              }}
            />
            <p className="field-hint" id="vehicle-notes-hint">
              <span>Hasta 2000 caracteres.</span>
              <span>
                {[...notes].length} / {maxNotes}
              </span>
            </p>
          </div>
          {error && (
            <p role="alert" className="alert alert-error">
              {error}
            </p>
          )}
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={saving}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving || !changed}>
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </DraftFormModal>
  );
}
