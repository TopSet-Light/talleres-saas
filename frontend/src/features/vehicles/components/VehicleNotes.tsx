import { type SubmitEvent, useState } from 'react';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { getVehicleNotes, updateVehicleNotes } from '../api/vehicles';
import { VehicleQueryError } from './VehicleQueryError';

export function VehicleNotes({
  vehicleId,
  canWrite,
}: Readonly<{ vehicleId: string; canWrite: boolean }>) {
  const { result, retry } = useQuery(getVehicleNotes, vehicleId);
  const notes = result.status === 'success' ? result.data.notes : null;
  return (
    <div className="vehicle-evidence">
      {result.status === 'loading' && <output>Cargando observaciones…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar las observaciones."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' &&
        (canWrite ? (
          <details className="vehicle-notes-disclosure">
            <summary>Editar observaciones</summary>
            <NotesEditor vehicleId={vehicleId} initialNotes={notes ?? ''} />
          </details>
        ) : (
          <p className="vehicle-note-text">
            {notes ?? 'Sin observaciones registradas.'}
          </p>
        ))}
    </div>
  );
}

function NotesEditor({
  vehicleId,
  initialNotes,
}: Readonly<{ vehicleId: string; initialNotes: string }>) {
  const [notes, setNotes] = useState(initialNotes);
  const [saved, setSaved] = useState(initialNotes);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || notes === saved) return;
    const value = notes.trim();
    if ([...value].length > 2000) {
      setError('Las observaciones admiten hasta 2000 caracteres.');
      return;
    }
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const result = await updateVehicleNotes(vehicleId, value || null);
      setNotes(result.notes ?? '');
      setSaved(result.notes ?? '');
      setNotice('Observaciones guardadas.');
    } catch (failure) {
      const api = toApiError(failure);
      setError(api.fields.notes ?? api.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="vehicle-detail-form" onSubmit={save}>
      <div className="field">
        <label className="visually-hidden" htmlFor="vehicle-notes">
          Observaciones del vehículo
        </label>
        <textarea
          id="vehicle-notes"
          rows={4}
          value={notes}
          disabled={saving}
          placeholder="Agregá una observación del vehículo"
          aria-describedby="vehicle-notes-hint"
          onChange={(event) => {
            setNotes(event.target.value);
            setNotice('');
            setError('');
          }}
        />
        <p className="field-hint" id="vehicle-notes-hint">
          Hasta 2000 caracteres.
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      <button type="submit" disabled={saving || notes === saved}>
        {saving ? 'Guardando…' : 'Guardar observaciones'}
      </button>
    </form>
  );
}
