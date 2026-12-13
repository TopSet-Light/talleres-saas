import { useState, type ReactNode, type FormEvent } from 'react';
import { Alert } from '../../../shared/ui/Alert';
import { toApiError } from '../../../shared/api/http';
import {
  type AppointmentDetail,
  type Change,
  changeAppointment,
} from '../api/appointments';
import { AgendaLayout } from './AgendaLayout';
import { SlotFields, useSlot } from './SlotFields';
import { minutes } from '../lib/calendar';

const descriptions = {
  reason: [
    'Editar motivo',
    'Actualizá el motivo de la visita.',
    'Guardar motivo',
  ],
  cancel: [
    'Cancelar turno',
    'El horario quedará disponible para otra reserva.',
    'Confirmar cancelación',
  ],
  'no-show': [
    'Registrar ausencia',
    '¿Confirmás que el cliente no asistió al turno?',
    'Confirmar ausencia',
  ],
  reschedule: [
    'Reprogramar turno',
    'Elegí una nueva fecha y hora.',
    'Confirmar cambio',
  ],
};
type Props = Readonly<{
  item: AppointmentDetail;
  action: Change['action'];
  summary: ReactNode;
  back: string;
  close: () => void;
  refresh: () => void;
}>;

export function ChangeForm({
  item,
  action,
  summary,
  back,
  close,
  refresh,
}: Props) {
  const [title, subtitle, confirm] = descriptions[action];
  const [reason, setReason] = useState(action === 'reason' ? item.reason : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const slot = useSlot(
    action === 'reschedule' ? item.date : '',
    minutes(item.end) - minutes(item.start),
    item.id,
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || closed) return;
    let change: Change;
    if (action === 'reschedule') {
      if (!slot.valid) {
        setError('Elegí un horario disponible.');
        return;
      }
      change = {
        action,
        body: { date: slot.date, duration: slot.duration, start: slot.start },
      };
    } else if (action === 'no-show') {
      change = { action };
    } else {
      if (!reason.trim()) {
        setError('Ingresá un motivo.');
        return;
      }
      change = { action, body: { reason: reason.trim() } };
    }
    setBusy(true);
    try {
      await changeAppointment(item.id, change);
      refresh();
    } catch (err) {
      const failure = toApiError(err);
      setError(Object.values(failure.fields)[0] || failure.message);
      if (failure.code === 'SLOT_UNAVAILABLE') slot.refresh();
      if (failure.code === 'APPOINTMENT_CLOSED') setClosed(true);
      setBusy(false);
    }
  }
  return (
    <AgendaLayout title={title} subtitle={subtitle} back={back}>
      <div className="agenda-columns">
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="agenda-card">
            <div className="agenda-mobile">{summary}</div>
            <h2 className="agenda-desktop">
              {action === 'reschedule' ? 'Nuevo horario' : title}
            </h2>
            {action === 'reschedule' && (
              <SlotFields slot={slot} onChange={() => setError('')} />
            )}
            {(action === 'reason' || action === 'cancel') && (
              <div className="field">
                <label htmlFor="appointment-reason">
                  {action === 'cancel'
                    ? 'Motivo de cancelación'
                    : 'Motivo de la visita'}
                </label>
                <textarea
                  id="appointment-reason"
                  value={reason}
                  maxLength={500}
                  rows={4}
                  required
                  onChange={(e) => {
                    setReason(e.target.value);
                    setError('');
                  }}
                />
              </div>
            )}
            {error && <Alert tone="error">{error}</Alert>}
            <div className="agenda-row">
              <button
                type="button"
                className="secondary"
                onClick={closed ? refresh : close}
              >
                Volver
              </button>
              <button
                disabled={closed}
                className={
                  action === 'cancel' || action === 'no-show'
                    ? 'appointment-danger'
                    : ''
                }
              >
                {busy ? 'Guardando…' : confirm}
              </button>
            </div>
          </fieldset>
        </form>
        <aside className="agenda-desktop agenda-card">
          <h2>Turno actual</h2>
          {summary}
        </aside>
      </div>
    </AgendaLayout>
  );
}
