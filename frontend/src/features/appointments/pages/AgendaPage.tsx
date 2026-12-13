import { Link, useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { useMe } from '../../auth/providers/session';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import {
  listAppointments,
  readSchedule,
  type Appointment,
} from '../api/appointments';
import {
  labels,
  addDays,
  clock,
  dayLabel,
  selectedDay,
  today,
  weekdays,
  durationHours,
  minutes,
} from '../lib/calendar';
import { AgendaLayout } from '../components/AgendaLayout';

function Entry({ item }: Readonly<{ item: Appointment }>) {
  return (
    <Link
      to={'/agenda/' + encodeURIComponent(item.id)}
      className={'agenda-entry ' + item.status}
    >
      <div>
        <b>{item.start}</b>
        <small className="agenda-mobile">
          {durationHours(minutes(item.end) - minutes(item.start))} h
        </small>
      </div>
      <div>
        <strong>
          {item.customer?.name ||
            item.customer?.phone ||
            item.contactName ||
            item.contactPhone ||
            'Sin cliente'}
        </strong>
        <span>
          {item.vehicle
            ? vehicleName(item.vehicle) +
              ' · ' +
              vehiclePlate(item.vehicle.plate)
            : item.vehicleDescription || 'Sin vehículo'}
        </span>
        <span className="agenda-mobile">{item.reason}</span>
      </div>
      <small>{labels[item.status]}</small>
    </Link>
  );
}
export function AgendaPage() {
  const owner = useMe()?.permissions.includes('settings.manage');
  const [params, setParams] = useSearchParams();
  const date = selectedDay(params.get('fecha'));
  const monday = addDays(date, -((new Date(date).getUTCDay() + 6) % 7));
  const days = weekdays.map((_, i) => addDays(monday, i));
  const { result, retry } = useQuery(
    listAppointments,
    'from=' + monday + '&to=' + days[6],
  );
  const schedule = useQuery(readSchedule, 'schedule');
  const rows = result.status === 'success' ? result.data : [];
  const windows =
    schedule.result.status === 'success' ? schedule.result.data.windows : [];
  const first = Math.floor(
    Math.min(
      480,
      ...windows.map((w) => minutes(w.start)),
      ...rows.map((r) => minutes(r.start)),
    ) / 60,
  );
  const end = Math.ceil(
    Math.max(
      1020,
      ...windows.map((w) => minutes(w.end)),
      ...rows.map((r) => minutes(r.end)),
    ) / 60,
  );
  const hours = Array.from({ length: end - first }, (_, i) => i + first);
  const select = (fecha: string) => setParams({ fecha });
  const create = (
    <Link className="button-link primary" to={'/agenda/nuevo?fecha=' + date}>
      + Nuevo turno
    </Link>
  );
  const daily = rows.filter((r) => r.date === date);
  return (
    <AgendaLayout
      title="Agenda"
      back="/mas"
      action={create}
      subtitle={
        dayLabel(monday, { day: 'numeric', month: 'short', year: 'numeric' }) +
        ' – ' +
        dayLabel(days[6], { day: 'numeric', month: 'short', year: 'numeric' })
      }
    >
      <div className="agenda-row">
        <div className="agenda-nav">
          <button
            className="secondary"
            aria-label="Semana anterior"
            onClick={() => select(addDays(date, -7))}
          >
            ‹
          </button>
          <button className="secondary" onClick={() => select(today())}>
            Hoy
          </button>
          <button
            className="secondary"
            aria-label="Semana siguiente"
            onClick={() => select(addDays(date, 7))}
          >
            ›
          </button>
          <strong className="agenda-desktop">
            {dayLabel(date, { month: 'long', year: 'numeric' })}
          </strong>
        </div>
        <div className="agenda-mobile">{create}</div>
        {owner && (
          <Link
            className="agenda-desktop button-link"
            to="/configuracion/horarios"
          >
            Horarios y cupos
          </Link>
        )}
      </div>
      {[result, schedule.result].map(
        (r, i) =>
          r.status === 'error' && (
            <Alert key={i} tone="error">
              {r.message}{' '}
              <button onClick={i ? schedule.retry : retry}>Reintentar</button>
            </Alert>
          ),
      )}
      {result.status === 'loading' && <output>Cargando agenda…</output>}
      {schedule.result.status === 'success' && !windows.length && (
        <Alert tone="info">
          Sin horarios habilitados.{' '}
          {owner && (
            <Link to="/configuracion/horarios">Configurar horarios</Link>
          )}
        </Alert>
      )}
      <div className="agenda-scroll">
        <div className="agenda-grid">
          <div className="agenda-desktop" />
          {days.map((d, i) => (
            <button
              key={d}
              className="agenda-day"
              aria-pressed={date === d}
              onClick={() => select(d)}
            >
              {weekdays[i].slice(0, 3)}
              <strong>{Number(d.slice(-2))}</strong>
            </button>
          ))}
          {hours.map((hour) => (
            <div className="agenda-hour agenda-desktop" key={hour}>
              <time>{clock(hour * 60)}</time>
              {days.map((d, i) => {
                const items = rows.filter(
                  (r) =>
                    r.date === d && Math.floor(minutes(r.start) / 60) === hour,
                );
                const open = windows.some(
                  (w) =>
                    w.weekday === i + 1 &&
                    minutes(w.start) < (hour + 1) * 60 &&
                    minutes(w.end) > hour * 60,
                );
                return (
                  <div key={d} className={open ? '' : 'agenda-closed'}>
                    {items.map((item) => (
                      <Entry item={item} key={item.id} />
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {result.status === 'success' && (
        <>
          {!rows.length && (
            <p className="agenda-desktop">Sin turnos esta semana.</p>
          )}
          <div className="agenda-mobile agenda-daily">
            <div className="agenda-row">
              <h2>
                {weekdays[days.indexOf(date)]} {Number(date.slice(-2))}
              </h2>
              <p>
                {daily.length} {daily.length === 1 ? 'turno' : 'turnos'}
              </p>
            </div>
            {daily.map((item) => (
              <Entry item={item} key={item.id} />
            ))}
            {!daily.length && <p>Sin turnos este día.</p>}
          </div>
        </>
      )}
    </AgendaLayout>
  );
}
