import { useAnimatedSelection } from '../../../shared/ui/useAnimatedSelection';
import { useId, useState, type FormEvent } from 'react';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { DraftFormModal } from '../../../shared/ui/DraftFormModal';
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
  const selection = useAnimatedSelection<HTMLDivElement>();
  const notify = useSuccessNotice();
  const formId = useId();
  const slot = useSlot(initialDate);
  const { date, start, duration, valid } = slot;
  const [reason, setReason] = useState('');
  const [registered, setRegistered] = useState(false);
  const [selectionRequired, setSelectionRequired] = useState(false);
  const records = useRecords();
  const { customer, vehicle } = records;
  const [contactName, setName] = useState('');
  const [contactPhone, setPhone] = useState('');
  const [contactVehicle, setContactVehicle] = useState('');
  const [registeredVehicle, setRegisteredVehicle] = useState('');
  const vehicleText = registered ? registeredVehicle : contactVehicle;
  const [first, ...rest] = vehicleText.trim().split(/\s+/);
  const brand = rest.length && first.length <= 80 ? first : '';
  const model = brand ? rest.join(' ') : vehicleText.trim();
  const [contactPlate, setContactPlate] = useState('');
  const [registeredPlate, setRegisteredPlate] = useState('');
  const plate = registered ? registeredPlate : contactPlate;
  const setPlate = registered ? setRegisteredPlate : setContactPlate;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasDraft = Boolean(
    reason ||
    customer ||
    vehicle ||
    contactName ||
    contactPhone ||
    contactVehicle ||
    registeredVehicle ||
    contactPlate ||
    registeredPlate ||
    start ||
    duration !== 60 ||
    date !== initialDate,
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (registered && !customer && !vehicle) {
      setError('');
      setSelectionRequired(true);
      return;
    }
    setSelectionRequired(false);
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
    <DraftFormModal
      formId={formId}
      title="Nuevo turno"
      eyebrow="Agenda"
      description="Podés vincular las fichas ahora o después de reservar."
      size="form"
      busy={busy}
      hasDraft={hasDraft}
      onDismiss={onClose}
    >
      {(requestDismiss) => (
        <form
          id={formId}
          onSubmit={submit}
          noValidate
          className="agenda-dialog-form"
        >
          <fieldset disabled={busy} className="agenda-form">
            <div
              role="group"
              aria-label="Tipo de contacto"
              ref={selection}
              className="agenda-contact-mode animated-selection"
            >
              {['Contacto sin ficha', 'Cliente registrado'].map(
                (label, index) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={registered === (index === 1)}
                    onClick={() => {
                      if (registered === (index === 1)) return;
                      setRegistered(index === 1);
                      setSelectionRequired(false);
                      records.setSelected(undefined);
                      records.setVehicle(undefined);
                      setError('');
                    }}
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
            {registered ? (
              <div className="agenda-pair agenda-records">
                <RecordFields
                  records={records}
                  draft={{
                    vehicle: registeredVehicle,
                    setVehicle: setRegisteredVehicle,
                  }}
                />
              </div>
            ) : (
              <div className="agenda-pair">
                <Field
                  label="Nombre"
                  name="contactName"
                  value={contactName}
                  maxLength={160}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Opcional"
                />
                <Field
                  label="Teléfono"
                  name="contactPhone"
                  type="tel"
                  maxLength={40}
                  value={contactPhone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Opcional"
                />
              </div>
            )}
            {!vehicle && (
              <div className={registered ? undefined : 'agenda-pair'}>
                {!registered && (
                  <Field
                    label="Vehículo"
                    name="vehicle"
                    maxLength={100}
                    value={contactVehicle}
                    onChange={(e) => setContactVehicle(e.target.value)}
                    placeholder="Ej. Ford Ka"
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
            {selectionRequired && !customer && !vehicle && (
              <Alert tone="error">
                Seleccioná un cliente registrado o su vehículo.
              </Alert>
            )}
            {error && <Alert tone="error">{error}</Alert>}
          </fieldset>
          <div className="workspace-modal-actions workspace-modal-actions-primary-first">
            <button type="submit" disabled={busy} className="agenda-strong">
              {busy ? 'Guardando…' : 'Reservar turno'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </DraftFormModal>
  );
}
