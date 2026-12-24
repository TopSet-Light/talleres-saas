import { useId, useState, type FormEvent } from 'react';
import ArrowForward from '@mui/icons-material/ArrowForward';
import { Alert } from '../../../shared/ui/Alert';
import { DraftFormModal } from '../../../shared/ui/DraftFormModal';
import { toApiError } from '../../../shared/api/http';
import {
  type AppointmentDetail,
  type Change,
  changeAppointment,
} from '../api/appointments';
import { SlotFields, useSlot } from './SlotFields';
import { clock, minutes, shortDay } from '../lib/calendar';
import {
  appointmentName,
  appointmentPlate,
  appointmentVehicle,
} from '../lib/format';
import { vehiclePlate } from '../../vehicles/lib/format';

type Props = Readonly<{
  item: AppointmentDetail;
  action: Change['action'];
  /** Cierra sin cambios. */
  onClose: () => void;
  /** El cambio se guardó. */
  onSaved: () => void;
  /** El turno cambió en otra pantalla: hay que volver a leerlo. */
  onStale: () => void;
}>;

/**
 * Popups de cambios del turno (tableros «Reprogramar y Editar motivo» y
 * «Cancelar turno y No asistió»). Ante un error quedan abiertos con lo escrito.
 */
export function ChangeDialog({
  item,
  action,
  onClose,
  onSaved,
  onStale,
}: Props) {
  const reasonId = useId();
  const formId = useId();
  const [reason, setReason] = useState(action === 'reason' ? item.reason : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const initialDuration = minutes(item.end) - minutes(item.start);
  const slot = useSlot(
    action === 'reschedule' ? item.date : '',
    initialDuration,
    item.id,
  );
  const name = appointmentName(item);
  const when = shortDay(item.date) + ', ' + item.start;
  const hasDraft =
    action === 'reschedule'
      ? Boolean(slot.start) ||
        slot.date !== item.date ||
        slot.duration !== initialDuration
      : reason !== (action === 'reason' ? item.reason : '');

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
      onSaved();
    } catch (err) {
      const failure = toApiError(err);
      setError(Object.values(failure.fields)[0] || failure.message);
      if (failure.code === 'SLOT_UNAVAILABLE') slot.refresh();
      if (failure.code === 'APPOINTMENT_CLOSED') setClosed(true);
      setBusy(false);
    }
  }

  const reasonField = (label: string) => (
    <div className="field">
      <label htmlFor={reasonId}>{label}</label>
      <textarea
        id={reasonId}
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
  );

  const confirm = {
    reschedule: 'Confirmar cambio',
    reason: 'Guardar motivo',
    cancel: 'Cancelar turno',
    'no-show': 'Confirmar ausencia',
  }[action];

  const body = (requestDismiss: () => void) => (
    <form
      id={formId}
      onSubmit={submit}
      noValidate
      className="agenda-dialog-form"
    >
      {action === 'cancel' && (
        <p className="workspace-modal-message" data-tone="danger">
          El horario quedará disponible para otra reserva. El turno sigue en el
          historial como cancelado.
        </p>
      )}
      {action === 'no-show' && (
        <p className="workspace-modal-message" data-tone="warning">
          El turno quedará como «No asistió» y no se podrá reprogramar ni
          registrar el ingreso.
        </p>
      )}
      <fieldset disabled={busy} className="agenda-form">
        {action === 'reschedule' && (
          <>
            <div className="agenda-current">
              <div>
                <b>{name}</b>
                <span>
                  {appointmentVehicle(item)}
                  {appointmentPlate(item) &&
                    ' · ' + vehiclePlate(appointmentPlate(item))}
                </span>
              </div>
              <div>
                <span>Turno actual</span>
                <b>
                  {shortDay(item.date)} · {item.start} a {item.end}
                </b>
              </div>
            </div>
            <SlotFields
              slot={slot}
              strip
              current={item.date}
              onChange={() => setError('')}
            />
            {slot.valid && (
              <p className="agenda-slot-summary">
                <ArrowForward fontSize="small" aria-hidden="true" />
                <span>
                  Pasa a{' '}
                  <b>
                    {shortDay(slot.date)} · {slot.start} a{' '}
                    {clock(minutes(slot.start) + slot.duration)}
                  </b>
                </span>
              </p>
            )}
          </>
        )}
        {action === 'reason' && reasonField('Motivo de la visita')}
        {action === 'cancel' && reasonField('Motivo de cancelación')}
        {error && <Alert tone="error">{error}</Alert>}
      </fieldset>
      <div className="workspace-modal-actions workspace-modal-actions-primary-first">
        <button
          type="submit"
          disabled={busy || closed}
          className={action === 'cancel' ? 'danger-solid' : 'agenda-strong'}
        >
          {busy ? 'Guardando…' : confirm}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={closed ? onStale : requestDismiss}
        >
          Cancelar
        </button>
      </div>
    </form>
  );

  if (action === 'cancel' || action === 'no-show')
    return (
      <DraftFormModal
        formId={formId}
        title={
          action === 'cancel'
            ? '¿Cancelar este turno?'
            : '¿Registrar la ausencia?'
        }
        hideCloseButton
        saveLabel={action === 'cancel' ? 'Cancelar turno' : undefined}
        confirm={{
          tone: action === 'cancel' ? 'danger' : 'warning',
          subject: name + ' · ' + when,
        }}
        busy={busy}
        hasDraft={!closed && hasDraft}
        onDismiss={closed ? onStale : onClose}
      >
        {body}
      </DraftFormModal>
    );
  return (
    <DraftFormModal
      formId={formId}
      title={action === 'reschedule' ? 'Reprogramar turno' : 'Editar motivo'}
      eyebrow="Turnos"
      description={
        action === 'reschedule'
          ? 'Elegí una nueva fecha y hora.'
          : name + ' · ' + when
      }
      size="form"
      busy={busy}
      hasDraft={!closed && hasDraft}
      onDismiss={closed ? onStale : onClose}
    >
      {body}
    </DraftFormModal>
  );
}
