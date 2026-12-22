import { useState, type FormEvent } from 'react';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { toApiError } from '../../../shared/api/http';
import { book, type Appointment } from '../api/appointments';
import { RecordFields, useRecords } from './RecordFields';
import { SlotFields, slotSummary, useSlot } from './SlotFields';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';

/**
 * Popup «Nuevo turno» (tableros «Nuevo turno · popup» y «Nuevo turno ·
 * celular»). Ante un error queda abierto con todo lo cargado.
 */
export function BookingDialog({
  date: initialDate,
  onClose,
  onBooked,
}: Readonly<{
  date: string;
  onClose: () => void;
  onBooked: (saved: Appointment) => void;
}>) {
  const notify = useSuccessNotice();
  const slot = useSlot(initialDate);
  const { date, start, duration, valid } = slot;
  const [reason, setReason] = useState('');
  const records = useRecords();
  const { customer, vehicle } = records;
  const [contactName, setName] = useState('');
  const [contactPhone, setPhone] = useState('');
  const [vehicleText, setVehicleText] = useState('');
  const [first, ...rest] = vehicleText.trim().split(/\s+/);
  const brand = rest.length && first.length <= 80 ? first : '';
  const model = brand ? rest.join(' ') : vehicleText.trim();
  const [plate, setPlate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasDraft = Boolean(
    reason ||
    customer ||
    vehicle ||
    contactName ||
    contactPhone ||
    vehicleText ||
    plate ||
    start ||
    date !== initialDate,
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!reason.trim()) {
      setError('Ingresá el motivo de la visita.');
      return;
    }
    if (!valid) {
      setError('Elegí un horario disponible.');
      return;
    }
    setBusy(true);
    try {
      const saved = await book({
        customerId: customer?.id,
        vehicleId: vehicle?.id,
        contactName:
          customer || vehicle ? undefined : contactName.trim() || undefined,
        contactPhone:
          customer || vehicle ? undefined : contactPhone.trim() || undefined,
        vehicleBrand: vehicle ? undefined : brand.trim() || undefined,
        vehicleModel: vehicle ? undefined : model.trim() || undefined,
        vehiclePlate: vehicle ? undefined : plate.trim() || undefined,
        date,
        duration,
        start,
        reason: reason.trim(),
      });
      notify('Turno agendado.');
      onBooked(saved);
    } catch (err) {
      const failure = toApiError(err);
      setError(Object.values(failure.fields)[0] || failure.message);
      if (failure.code === 'SLOT_UNAVAILABLE') slot.refresh();
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Nuevo turno"
      eyebrow="Agenda"
      description="Podés vincular las fichas ahora o después de reservar."
      size="form"
      busy={busy}
      hasDraft={hasDraft}
      onDismiss={onClose}
    >
      {(requestDismiss) => (
        <form onSubmit={submit} noValidate className="agenda-dialog-form">
          <fieldset disabled={busy} className="agenda-form">
            <div className="agenda-pair agenda-records">
              <RecordFields
                records={records}
                draft={{
                  name: contactName,
                  setName,
                  vehicle: vehicleText,
                  setVehicle: setVehicleText,
                }}
              />
            </div>
            {!vehicle && (
              <div className={customer ? undefined : 'agenda-pair'}>
                {!customer && (
                  <Field
                    label="Teléfono"
                    name="contactPhone"
                    type="tel"
                    maxLength={40}
                    value={contactPhone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Opcional"
                  />
                )}
                <Field
                  label="Patente"
                  name="vehiclePlate"
                  maxLength={20}
                  value={plate}
                  autoCapitalize="characters"
                  onChange={(e) => setPlate(e.target.value.toUpperCase())}
                  placeholder="Opcional"
                />
              </div>
            )}
            <Field
              label="Motivo de la visita"
              name="reason"
              required
              maxLength={500}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError('');
              }}
            />
            <SlotFields slot={slot} onChange={() => setError('')} />
            {date && (
              <p className="agenda-slot-summary">
                <CalendarMonthOutlined fontSize="small" aria-hidden="true" />
                <span>{slotSummary(slot)}</span>
              </p>
            )}
            {error && <Alert tone="error">{error}</Alert>}
          </fieldset>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            <button type="submit" disabled={busy} className="agenda-strong">
              {busy ? 'Guardando…' : 'Reservar turno'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
