import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { toApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { readSchedule, saveSchedule, type Schedule } from '../api/appointments';
import { SettingsLayout } from '../../workshop-settings/components/SettingsLayout';
import { SettingsUnsavedChanges } from '../../workshop-settings/components/SettingsUnsavedChanges';
import '../styles/schedule.css';
import { weekdays } from '../lib/calendar';

export function SchedulePage() {
  const { result, retry } = useQuery(readSchedule, 'schedule');
  return (
    <SettingsLayout
      section="Horarios y cupos"
      description="Configurá la atención semanal del taller."
      className="settings-schedule"
    >
      {/* Los estilos de Agenda se limitan al contenido: el encabezado queda igual que en las demás pestañas. */}
      <div className="agenda-schedule">
        {result.status === 'success' ? (
          <Hours initial={result.data} />
        ) : result.status === 'loading' ? (
          <RecordSkeleton label="Cargando horarios…" variant="form" />
        ) : (
          <Alert tone="error">
            {result.message} <button onClick={retry}>Reintentar</button>
          </Alert>
        )}
      </div>
    </SettingsLayout>
  );
}
function orderedWindows(windows: Schedule['windows']) {
  return [...windows].sort(
    (a, b) =>
      a.weekday - b.weekday ||
      a.start.localeCompare(b.start) ||
      a.end.localeCompare(b.end),
  );
}

function Hours({ initial }: Readonly<{ initial: Schedule }>) {
  const [lastSaved, setLastSaved] = useState(initial);
  const [capacity, setCapacity] = useState(initial.capacity);
  const [windows, setWindows] = useState(initial.windows);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty =
    capacity !== lastSaved.capacity ||
    JSON.stringify(orderedWindows(windows)) !==
      JSON.stringify(orderedWindows(lastSaved.windows));
  function update(next: Schedule['windows']) {
    setWindows(next);
    setSaved(false);
    setError('');
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setSaved(false);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 2147483647) {
      setError('Ingresá un cupo entero mayor que cero.');
      return;
    }
    const ordered = orderedWindows(windows);
    for (const [index, w] of ordered.entries()) {
      const previous = ordered[index - 1];
      const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
      if (!time.test(w.start) || (!time.test(w.end) && w.end !== '24:00')) {
        setError(weekdays[w.weekday - 1] + ': usá el formato HH:mm.');
        return;
      }
      if (w.start >= w.end) {
        setError(
          weekdays[w.weekday - 1] + ': el inicio debe ser anterior al cierre.',
        );
        return;
      }
      if (previous?.weekday === w.weekday && previous.end > w.start) {
        setError(weekdays[w.weekday - 1] + ': las franjas se superponen.');
        return;
      }
    }
    setBusy(true);
    try {
      const response = await saveSchedule({ capacity, windows: ordered });
      setLastSaved(response);
      setCapacity(response.capacity);
      update(response.windows);
      setSaved(true);
    } catch (err) {
      const failure = toApiError(err);
      setError(Object.values(failure.fields)[0] || failure.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <SettingsUnsavedChanges dirty={dirty} busy={busy} />
      <form
        onSubmit={submit}
        noValidate
        className="schedule-grid"
        aria-busy={busy}
      >
        <fieldset
          disabled={busy}
          className="agenda-card settings-card schedule-capacity"
        >
          <legend className="form-section-title">Capacidad de atención</legend>
          <p>Cantidad de vehículos que pueden recibirse en paralelo.</p>
          <Field
            label="Turnos simultáneos"
            name="capacity"
            type="number"
            min={1}
            value={capacity || ''}
            onChange={(e) => {
              setCapacity(Number(e.target.value));
              setSaved(false);
              setError('');
            }}
          />
        </fieldset>
        <fieldset
          disabled={busy}
          className="agenda-card settings-card schedule-hours"
        >
          <legend className="form-section-title">Horario semanal</legend>
          <p>Sumá franjas de atención o dejá un día cerrado.</p>
          <div className="agenda-week">
            {weekdays.map((day, i) => {
              const weekday = i + 1;
              const ranges = windows.filter((w) => w.weekday === weekday);
              return (
                <div className="agenda-hours" key={day}>
                  <strong>{day}</strong>
                  <div className="schedule-ranges">
                    {!ranges.length && <span className="muted">Cerrado</span>}
                    {ranges.map((range, index) => (
                      <div className="agenda-window" key={index}>
                        {(['start', 'end'] as const).map((field) => (
                          <span className="schedule-time" key={field}>
                            {field === 'end' && (
                              <span aria-hidden="true">–</span>
                            )}
                            <input
                              aria-label={
                                (field === 'start' ? 'Inicio' : 'Fin') +
                                ' ' +
                                day +
                                ' ' +
                                (index + 1)
                              }
                              type="text"
                              inputMode="numeric"
                              maxLength={5}
                              placeholder="HH:mm"
                              value={range[field]}
                              onChange={(e) => {
                                const input = e.currentTarget;
                                const digits = input.value
                                  .replace(/\D/g, '')
                                  .slice(0, 4);
                                const value =
                                  digits.length > 2
                                    ? digits.slice(0, 2) + ':' + digits.slice(2)
                                    : digits;
                                if (input.value !== value) {
                                  const cursor =
                                    input.selectionStart ?? input.value.length;
                                  const digitsBefore = input.value
                                    .slice(0, cursor)
                                    .replace(/\D/g, '').length;
                                  const position = Math.min(
                                    value.length,
                                    digitsBefore + (digitsBefore > 2 ? 1 : 0),
                                  );
                                  input.value = value;
                                  input.setSelectionRange(position, position);
                                }
                                update(
                                  windows.map((w) =>
                                    w === range ? { ...w, [field]: value } : w,
                                  ),
                                );
                              }}
                            />
                          </span>
                        ))}
                        <button
                          type="button"
                          aria-label={
                            'Quitar franja ' + day + ' ' + (index + 1)
                          }
                          onClick={() =>
                            update(windows.filter((w) => w !== range))
                          }
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    aria-label={'Agregar franja ' + day}
                    onClick={() =>
                      update([
                        ...windows,
                        { weekday, start: '08:00', end: '17:00' },
                      ])
                    }
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                </div>
              );
            })}
          </div>
        </fieldset>
        <aside className="agenda-card settings-card schedule-availability">
          <h2>Disponibilidad</h2>
          <b>Hora de Argentina (UTC−3)</b>
          <p>
            Los cambios se aplican a nuevas reservas y reprogramaciones. Los
            turnos ya agendados conservan su horario.
          </p>
        </aside>
        <div className="settings-save schedule-actions">
          {error && <Alert tone="error">{error}</Alert>}
          {saved && <Alert tone="success">Horarios guardados.</Alert>}
          <div className="agenda-row settings-schedule-actions">
            <button disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar horarios'}
            </button>
            <Link className="button-link" to="/agenda">
              Ver agenda
            </Link>
          </div>
        </div>
      </form>
    </>
  );
}
