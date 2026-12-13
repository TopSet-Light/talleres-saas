import { useState, type FormEvent } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router';
import { RecordLookup } from '../../../shared/ui/RecordLookup';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import {
  listCustomers,
  listCustomerVehicles,
  type CustomerSummary,
} from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { availability, book } from '../api/appointments';
import { AgendaLayout } from '../components/AgendaLayout';
import { selectedDay, minutes, clock, dayLabel } from '../lib/calendar';

async function searchCustomers(query: string) {
  return (await listCustomers(query)).filter((c) => c.active);
}

export function BookingPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [date, setDate] = useState(() => selectedDay(params.get('fecha')));
  const [duration, setDuration] = useState(60);
  const [start, setStart] = useState('');
  const [reason, setReason] = useState('');
  const [customer, setCustomer] = useState<CustomerSummary>();
  const [vehicleId, setVehicleId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const vehicles = useQuery(listCustomerVehicles, customer?.id ?? null);
  const active =
    vehicles.result.status === 'success'
      ? vehicles.result.data.filter((v) => v.active)
      : [];
  const vehicle = active.find((v) => v.id === vehicleId);
  const slots = useQuery(
    availability,
    date && duration > 0 && duration <= 1440 && Number.isInteger(duration)
      ? 'date=' + date + '&duration=' + duration
      : null,
  );
  const ranges = slots.result.status === 'success' ? slots.result.data : [];
  const suggestions: string[] = [];
  for (const range of ranges) {
    for (
      let t = minutes(range.start);
      t + duration <= minutes(range.end);
      t += Math.max(30, duration)
    )
      suggestions.push(clock(t));
  }
  const valid =
    start &&
    ranges.some(
      (r) => start >= r.start && minutes(start) + duration <= minutes(r.end),
    );
  const back = '/agenda?fecha=' + date;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!customer || !vehicle || !valid) {
      setError('Elegí un cliente, su vehículo y un horario disponible.');
      return;
    }
    setBusy(true);
    try {
      const saved = await book({
        customerId: customer.id,
        vehicleId,
        date,
        duration,
        start,
        reason: reason.trim(),
      });
      navigate('/agenda?fecha=' + saved.date, { replace: true });
    } catch (err) {
      const failure = toApiError(err);
      setError(Object.values(failure.fields)[0] || failure.message);
      if (failure.code === 'SLOT_UNAVAILABLE') {
        setStart('');
        slots.retry();
      }
      setBusy(false);
    }
  }
  return (
    <AgendaLayout
      title="Nuevo turno"
      subtitle="Elegí el vehículo y un horario disponible."
      back={back}
    >
      <div className="agenda-columns">
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="agenda-card">
            <RecordLookup
              label="Cliente"
              placeholder="Nombre, teléfono o DNI/CUIT"
              search={searchCustomers}
              selected={customer}
              display={(c) => customerName(c) + ' · ' + c.phone}
              onSelect={(c) => {
                setCustomer(c);
                setVehicleId('');
              }}
            />
            <label>
              Vehículo
              <select
                required
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                disabled={!active.length}
              >
                <option value="">
                  {!customer
                    ? 'Elegí un cliente'
                    : vehicles.result.status === 'loading'
                      ? 'Cargando…'
                      : active.length
                        ? 'Elegí un vehículo'
                        : 'Sin vehículos activos'}
                </option>
                {active.map((v) => (
                  <option key={v.id} value={v.id}>
                    {vehicleName(v)} · {vehiclePlate(v.plate)}
                  </option>
                ))}
              </select>
            </label>
            {vehicles.result.status === 'error' && (
              <Alert tone="error">
                {vehicles.result.message}{' '}
                <button type="button" onClick={vehicles.retry}>
                  Reintentar
                </button>
              </Alert>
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
            <div className="agenda-pair">
              <Field
                label="Fecha"
                name="date"
                type="date"
                required
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setError('');
                  setStart('');
                }}
              />
              <Field
                label="Duración (min)"
                name="duration"
                type="number"
                required
                min={1}
                max={1440}
                value={duration || ''}
                onChange={(e) => {
                  setDuration(Number(e.target.value));
                  setError('');
                  setStart('');
                }}
              />
            </div>
            <div>
              <strong>Horarios disponibles</strong>
              {slots.result.status === 'error' && (
                <Alert tone="error">
                  {slots.result.message}{' '}
                  <button type="button" onClick={slots.retry}>
                    Reintentar
                  </button>
                </Alert>
              )}
              {slots.result.status === 'loading' &&
                date &&
                duration > 0 &&
                duration <= 1440 && <p>Consultando horarios…</p>}
              {slots.result.status === 'success' && !ranges.length && (
                <p>Sin horarios disponibles para esta fecha y duración.</p>
              )}
              {ranges.length > 0 && (
                <>
                  <div className="agenda-slots">
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="secondary"
                        aria-pressed={start === s}
                        onClick={() => {
                          setStart(s);
                          setError('');
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <details open={!!start && !suggestions.includes(start)}>
                    <summary>Otro horario</summary>
                    <Field
                      label="Hora de inicio"
                      name="start"
                      type="time"
                      value={start}
                      hint={ranges
                        .map((r) => r.start + ' – ' + r.end)
                        .join(' · ')}
                      onChange={(e) => {
                        setStart(e.target.value);
                        setError('');
                      }}
                    />
                  </details>
                  {start && !valid && (
                    <Alert tone="error">
                      La duración excede la franja disponible.
                    </Alert>
                  )}
                </>
              )}
            </div>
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
              {start} a {clock(minutes(start) + duration)} · {duration} min
            </b>
          )}
          {customer && (
            <span>
              {customerName(customer)} {vehicle && ' · ' + vehicleName(vehicle)}
            </span>
          )}
          <p>{reason}</p>
        </aside>
      </div>
    </AgendaLayout>
  );
}
