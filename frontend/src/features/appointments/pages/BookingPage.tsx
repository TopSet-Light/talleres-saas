import { useState, type FormEvent } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { toApiError } from '../../../shared/api/http';
import { RecordFields, useRecords } from '../components/RecordFields';
import { customerName } from '../../customers/lib/format';
import { vehicleName } from '../../vehicles/lib/format';
import { SlotFields, useSlot } from '../components/SlotFields';
import { book } from '../api/appointments';
import { AgendaLayout } from '../components/AgendaLayout';
import {
  selectedDay,
  minutes,
  clock,
  dayLabel,
  durationHours,
} from '../lib/calendar';

export function BookingPage() {
  const notify = useSuccessNotice();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const slot = useSlot(selectedDay(params.get('fecha')));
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
  const back = '/agenda?fecha=' + date;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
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
      navigate('/agenda?fecha=' + saved.date, { replace: true });
    } catch (err) {
      const failure = toApiError(err);
      setError(Object.values(failure.fields)[0] || failure.message);
      if (failure.code === 'SLOT_UNAVAILABLE') {
        slot.refresh();
      }
      setBusy(false);
    }
  }
  return (
    <AgendaLayout
      title="Nuevo turno"
      subtitle="Podés vincular las fichas ahora o después de reservar."
      back={back}
    >
      <div className="agenda-columns">
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="agenda-card">
            <RecordFields
              records={records}
              draft={{
                name: contactName,
                setName,
                vehicle: vehicleText,
                setVehicle: setVehicleText,
              }}
            />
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
              pattern=".*\S.*"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <SlotFields slot={slot} onChange={() => setError('')} />
            {error && <Alert tone="error">{error}</Alert>}
            <div className="agenda-row">
              <Link className="button-link" to={back}>
                Volver
              </Link>
              <button disabled={busy}>
                {busy ? 'Guardando…' : 'Reservar turno'}
              </button>
            </div>
          </fieldset>
        </form>
        <aside className="agenda-card agenda-desktop">
          <h2>Resumen de la reserva</h2>
          {date && (
            <strong>
              {dayLabel(date, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </strong>
          )}
          {valid && (
            <b>
              {start} a {clock(minutes(start) + duration)} ·{' '}
              {durationHours(duration)} h
            </b>
          )}
          <span>
            {customer
              ? customerName(customer)
              : vehicle
                ? 'Titular del vehículo'
                : contactName || contactPhone || 'Sin cliente vinculado'}
          </span>
          <span>
            {vehicle
              ? vehicleName(vehicle)
              : [brand, model, plate].filter(Boolean).join(' ') ||
                'Sin vehículo vinculado'}
          </span>
          <p>{reason}</p>
        </aside>
      </div>
    </AgendaLayout>
  );
}
