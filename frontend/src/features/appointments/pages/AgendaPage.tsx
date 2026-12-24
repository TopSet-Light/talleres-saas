import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import useMediaQuery from '@mui/material/useMediaQuery';
import Add from '@mui/icons-material/Add';
import ChevronLeft from '@mui/icons-material/ChevronLeft';
import ChevronRight from '@mui/icons-material/ChevronRight';
import Close from '@mui/icons-material/Close';
import ErrorOutline from '@mui/icons-material/ErrorOutlineOutlined';
import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined';
import { useQuery } from '../../../shared/api/useQuery';
import { toApiError } from '../../../shared/api/http';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { useMe } from '../../auth/providers/session';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import { vehiclePlate } from '../../vehicles/lib/format';
import {
  changeAppointment,
  listAppointments,
  readSchedule,
  type Appointment,
  type Schedule,
} from '../api/appointments';
import {
  labels,
  addDays,
  clock,
  dayLabel,
  selectedDay,
  shortDay,
  today,
  weekdays,
  weekStart,
  weekRange,
  durationHours,
  minutes,
  lanes,
} from '../lib/calendar';
import {
  appointmentName,
  appointmentPlate,
  appointmentVehicle,
} from '../lib/format';
import { AgendaLayout } from '../components/AgendaLayout';
import { BookingDialog } from '../components/BookingDialog';

/** Alto de una hora en la grilla de la PC; los turnos se mueven de a media hora. */
const HOUR = 68;
const STEP = 30;
const none: Appointment[] = [];

function detailPath(item: Appointment) {
  return '/agenda/' + encodeURIComponent(item.id);
}

/** `/agenda/nuevo` abre el popup «Nuevo turno» sobre la Agenda. */
export function BookingRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('nuevo', '1');
  return <Navigate to={'/agenda?' + params.toString()} replace />;
}

/** Tarjeta de la lista por día (tablero «Agenda · celular»). */
function DayEntry({ item }: Readonly<{ item: Appointment }>) {
  const plate = appointmentPlate(item);
  return (
    <Link
      to={detailPath(item)}
      className="agenda-entry"
      data-status={item.status}
    >
      <div className="agenda-entry-time">
        <b>{item.start}</b>
        <small>
          {durationHours(minutes(item.end) - minutes(item.start))} h
        </small>
        <span className="agenda-pill" data-status={item.status}>
          {labels[item.status]}
        </span>
      </div>
      <div className="agenda-entry-body">
        <strong>{appointmentName(item)}</strong>
        <span className="agenda-entry-vehicle">
          {plate && <VehiclePlate plate={plate} />}
          {appointmentVehicle(item)}
        </span>
        <span className="agenda-entry-reason">{item.reason}</span>
      </div>
    </Link>
  );
}

type Drag = {
  item: Appointment;
  mode: 'move' | 'resize';
  x: number;
  y: number;
  day: number;
  start: number;
  duration: number;
  moved: boolean;
};

/**
 * Semana de la PC (tablero «Agenda · escritorio con arrastre y estirado»): cada
 * turno ocupa su duración real; los agendados se arrastran a otro día u hora y
 * se estiran desde el borde de abajo. Los superpuestos se dibujan lado a lado.
 */
function WeekGrid({
  days,
  rows,
  windows,
  first,
  last,
  selected,
  onMoved,
}: Readonly<{
  days: string[];
  rows: Appointment[];
  windows: Schedule['windows'];
  first: number;
  last: number;
  selected: string;
  onMoved: () => void;
}>) {
  const notify = useSuccessNotice();
  const columns = useRef<(HTMLDivElement | null)[]>([]);
  const dragRef = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [pending, setPending] = useState<{
    id: string;
    date: string;
    start: string;
    end: string;
  } | null>(null);
  const [failure, setFailure] = useState('');
  const hours = Array.from({ length: last - first }, (_, i) => i + first);
  // Franjas cerradas, de a media hora: el mediodía también queda rayado.
  const halves = hours.flatMap((hour) => [hour * 60, hour * 60 + STEP]);
  const now = today();

  // Al llegar la semana actualizada, el turno ya está en su nuevo lugar.
  useEffect(() => setPending(null), [rows]);

  function update(next: Drag | null) {
    dragRef.current = next;
    setDrag(next);
  }

  function begin(
    event: PointerEvent<HTMLElement>,
    item: Appointment,
    day: number,
    mode: Drag['mode'],
  ) {
    if (event.button !== 0 || pending) return;
    event.stopPropagation();
    update({
      item,
      mode,
      x: event.clientX,
      y: event.clientY,
      day,
      start: minutes(item.start),
      duration: minutes(item.end) - minutes(item.start),
      moved: false,
    });
  }

  // Al cambiar de día la tarjeta se vuelve a dibujar en otra columna: el
  // arrastre se sigue desde la ventana para no perder el movimiento ni el soltar.
  const handlers = useRef({ move, end, cancel: () => update(null) });
  useEffect(() => {
    handlers.current = { move, end, cancel: () => update(null) };
  });
  const active = Boolean(drag);
  useEffect(() => {
    if (!active) return;
    const onMove = (e: globalThis.PointerEvent) => handlers.current.move(e);
    const onUp = () => void handlers.current.end();
    const onCancel = () => handlers.current.cancel();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [active]);

  function move(event: { clientX: number; clientY: number }) {
    const current = dragRef.current;
    if (!current) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    const moved = current.moved || Math.abs(dx) > 4 || Math.abs(dy) > 4;
    const steps = Math.round(dy / ((HOUR * STEP) / 60));
    const originalStart = minutes(current.item.start);
    const originalDuration =
      minutes(current.item.end) - minutes(current.item.start);
    if (current.mode === 'resize') {
      const duration = Math.min(
        Math.max(STEP, originalDuration + steps * STEP),
        last * 60 - originalStart,
      );
      update({ ...current, duration, moved });
      return;
    }
    const start = Math.min(
      Math.max(first * 60, originalStart + steps * STEP),
      last * 60 - originalDuration,
    );
    const over = columns.current.findIndex((column) => {
      const box = column?.getBoundingClientRect();
      return box && event.clientX >= box.left && event.clientX < box.right;
    });
    update({
      ...current,
      start,
      day: over === -1 ? current.day : over,
      moved,
    });
  }

  async function end() {
    const current = dragRef.current;
    update(null);
    if (!current?.moved) return;
    // El clic que sigue al soltar no abre el detalle.
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    });
    const { item } = current;
    const date = days[current.day];
    const start = clock(current.start);
    const finish = clock(current.start + current.duration);
    if (date === item.date && start === item.start && finish === item.end)
      return;
    setFailure('');
    setPending({ id: item.id, date, start, end: finish });
    try {
      await changeAppointment(item.id, {
        action: 'reschedule',
        body: { date, start, duration: current.duration },
      });
      notify('Turno reprogramado.');
      onMoved();
    } catch (err) {
      setPending(null);
      setFailure(
        toApiError(err).message +
          ' ' +
          appointmentName(item) +
          ' volvió a las ' +
          item.start +
          ' del ' +
          dayLabel(item.date, { weekday: 'long' }) +
          '.',
      );
    }
  }

  function place(item: Appointment) {
    if (drag?.item.id === item.id)
      return {
        date: days[drag.day],
        start: drag.start,
        end: drag.start + drag.duration,
      };
    if (pending?.id === item.id)
      return {
        date: pending.date,
        start: minutes(pending.start),
        end: minutes(pending.end),
      };
    return {
      date: item.date,
      start: minutes(item.start),
      end: minutes(item.end),
    };
  }

  const tip =
    drag?.moved &&
    (drag.mode === 'resize'
      ? 'Estirando: ' +
        clock(drag.start) +
        ' a ' +
        clock(drag.start + drag.duration) +
        ' · ' +
        durationHours(drag.duration) +
        ' h'
      : 'Mover a ' +
        shortDay(days[drag.day]).replace(/ \S+$/, '') +
        ' · ' +
        clock(drag.start) +
        ' a ' +
        clock(drag.start + drag.duration));

  return (
    <div className="agenda-calendar-body">
      <div className="agenda-hours-col" aria-hidden="true">
        {hours.map((hour) => (
          <div key={hour}>{clock(hour * 60)}</div>
        ))}
      </div>
      {days.map((day, index) => {
        const placed = rows
          .map((item) => ({ item, at: place(item) }))
          .filter(({ at }) => at.date === day);
        const still = placed.filter(({ item }) => item.id !== drag?.item.id);
        const laid = new Map(
          lanes(
            still.map(({ item, at }) => ({
              item,
              start: clock(at.start),
              end: clock(at.end),
            })),
          ).map((entry) => [entry.item.item.id, entry]),
        );
        return (
          <div
            key={day}
            ref={(element) => {
              columns.current[index] = element;
            }}
            className="agenda-column"
            data-selected={day === selected || undefined}
            style={{ height: (last - first) * HOUR }}
          >
            {halves.map(
              (half) =>
                !windows.some(
                  (w) =>
                    w.weekday === index + 1 &&
                    minutes(w.start) < half + STEP &&
                    minutes(w.end) > half,
                ) && (
                  <div
                    key={half}
                    className="agenda-closed"
                    style={{
                      top: ((half - first * 60) / 60) * HOUR,
                      height: HOUR / 2,
                    }}
                  />
                ),
            )}
            {drag?.moved && drag.item.date === day && (
              <div
                className="agenda-ghost"
                style={{
                  top: ((minutes(drag.item.start) - first * 60) / 60) * HOUR,
                  height:
                    ((minutes(drag.item.end) - minutes(drag.item.start)) / 60) *
                    HOUR,
                }}
                aria-hidden="true"
              />
            )}
            {placed.map(({ item, at }) => {
              const lane = laid.get(item.id);
              const dragging = drag?.item.id === item.id && drag.moved;
              const movable =
                item.status === 'SCHEDULED' && item.date >= now && !pending;
              const top = ((at.start - first * 60) / 60) * HOUR;
              const height = ((at.end - at.start) / 60) * HOUR;
              const width = lane ? 100 / lane.lanes : 100;
              const plate = appointmentPlate(item);
              return (
                <Link
                  key={item.id}
                  to={detailPath(item)}
                  className="agenda-event"
                  data-status={item.status}
                  data-movable={movable || undefined}
                  data-dragging={dragging || undefined}
                  data-saving={pending?.id === item.id || undefined}
                  draggable={false}
                  style={{
                    top: top + 2,
                    height: Math.max(height - 4, 20),
                    left: `calc(${(lane?.lane ?? 0) * width}% + 4px)`,
                    width: `calc(${dragging ? 100 : width}% - 8px)`,
                  }}
                  onClick={(event) => {
                    if (suppressClick.current) {
                      event.preventDefault();
                      suppressClick.current = false;
                    }
                  }}
                  onPointerDown={
                    movable
                      ? (event) => begin(event, item, index, 'move')
                      : undefined
                  }
                >
                  <span className="agenda-event-top">
                    <b>{clock(at.start)}</b>
                    {labels[item.status]}
                  </span>
                  <strong>{appointmentName(item)}</strong>
                  <span>
                    {appointmentVehicle(item)}
                    {plate ? ' · ' + vehiclePlate(plate) : ''}
                  </span>
                  {at.end - at.start >= 90 && (
                    <span>
                      {clock(at.start)} a {clock(at.end)} ·{' '}
                      {durationHours(at.end - at.start)} h
                    </span>
                  )}
                  {movable && (
                    <span
                      className="agenda-resize"
                      aria-hidden="true"
                      title="Estirar para cambiar la duración"
                      onPointerDown={(event) =>
                        begin(event, item, index, 'resize')
                      }
                    />
                  )}
                </Link>
              );
            })}
            {tip && drag && days[drag.day] === day && (
              <span
                className="agenda-tip"
                style={{
                  top:
                    ((drag.start + drag.duration - first * 60) / 60) * HOUR + 6,
                }}
              >
                {tip}
              </span>
            )}
          </div>
        );
      })}
      {failure && (
        <div className="agenda-toast" role="alert">
          <ErrorOutline aria-hidden="true" />
          <div>
            <b>No se pudo mover el turno</b>
            {failure}
          </div>
          <button
            type="button"
            className="secondary"
            aria-label="Cerrar aviso"
            onClick={() => setFailure('')}
          >
            <Close fontSize="small" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export function AgendaPage() {
  const me = useMe();
  const owner = me?.permissions.includes('settings.manage');
  const desktop = useMediaQuery('(min-width: 900px)');
  const [params, setParams] = useSearchParams();
  const date = selectedDay(params.get('fecha'));
  const booking = params.has('nuevo');
  const monday = weekStart(date);
  const days = weekdays.map((_, i) => addDays(monday, i));
  const weekKey = 'from=' + monday + '&to=' + days[6];
  const { result, retry } = useQuery(listAppointments, weekKey);
  // Al recargar la misma semana (tras reservar o mover un turno) se sigue
  // mostrando lo anterior hasta que llega lo nuevo, sin parpadeos.
  const [shown, setShown] = useState<{ key: string; rows: Appointment[] }>();
  if (result.status === 'success' && shown?.rows !== result.data)
    setShown({ key: weekKey, rows: result.data });
  const stale = result.status === 'loading' && shown?.key === weekKey;
  const schedule = useQuery(readSchedule, 'schedule');
  const rows =
    result.status === 'success'
      ? result.data
      : stale && shown
        ? shown.rows
        : none;
  const windows =
    schedule.result.status === 'success' ? schedule.result.data.windows : [];
  const first = Math.floor(
    Math.min(
      480,
      ...windows.map((w) => minutes(w.start)),
      ...rows.map((r) => minutes(r.start)),
    ) / 60,
  );
  const last = Math.ceil(
    Math.max(
      1020,
      ...windows.map((w) => minutes(w.end)),
      ...rows.map((r) => minutes(r.end)),
    ) / 60,
  );
  const select = (fecha: string) => setParams({ fecha });
  const daily = rows
    .filter((r) => r.date === date)
    .sort((a, b) => a.start.localeCompare(b.start));
  const pendingCount = rows.filter((r) => r.status === 'SCHEDULED').length;
  const range = weekRange(monday);
  const now = today();

  return (
    <AgendaLayout
      title={
        <>
          Agenda
          <span className="agenda-title-rest">
            {' de '}
            <span className="agenda-title-accent">turnos</span>
            <span aria-hidden="true">.</span>
          </span>
        </>
      }
      eyebrow={
        desktop && (result.status === 'success' || stale)
          ? range +
            ' · ' +
            rows.length +
            (rows.length === 1 ? ' turno' : ' turnos') +
            ' · ' +
            pendingCount +
            ' por atender · Arrastrá un turno agendado para moverlo de día u hora; estirá su borde de abajo para cambiar la duración.'
          : range
      }
      back={{ to: '/mas', label: 'Volver al menú' }}
      mobileBack
      action={
        <div
          className="agenda-actions"
          role="group"
          aria-label="Acciones de agenda"
        >
          <Link
            className="button-link primary agenda-new"
            to={'/agenda?fecha=' + date + '&nuevo=1'}
          >
            <Add fontSize="small" aria-hidden="true" />
            Nuevo turno
          </Link>
          {owner && (
            <Link
              className="button-link secondary agenda-hours-link"
              to="/configuracion/horarios"
            >
              <ScheduleOutlined fontSize="small" aria-hidden="true" />
              Horarios y cupos
            </Link>
          )}
        </div>
      }
    >
      <div className="agenda-toolbar">
        <div className="agenda-nav">
          <button
            type="button"
            className="secondary"
            aria-label="Semana anterior"
            onClick={() => select(addDays(date, -7))}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => select(today())}
          >
            Hoy
          </button>
          <button
            type="button"
            className="secondary"
            aria-label="Semana siguiente"
            onClick={() => select(addDays(date, 7))}
          >
            <ChevronRight aria-hidden="true" />
          </button>
          {desktop && (
            <strong className="agenda-month">
              {dayLabel(date, { month: 'long', year: 'numeric' })}
            </strong>
          )}
        </div>
        {desktop && (
          <ul className="agenda-legend" aria-label="Estados del turno">
            {(['SCHEDULED', 'RECEIVED', 'NO_SHOW', 'CANCELLED'] as const).map(
              (status) => (
                <li key={status} data-status={status}>
                  {labels[status]}
                </li>
              ),
            )}
          </ul>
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
      {result.status === 'loading' && !stale && (
        <RecordSkeleton label="Cargando agenda…" variant="cards" />
      )}
      {schedule.result.status === 'success' && !windows.length && (
        <Alert tone="info">
          Sin horarios habilitados.{' '}
          {owner && (
            <Link to="/configuracion/horarios">Configurar horarios</Link>
          )}
        </Alert>
      )}
      <div className="agenda-calendar">
        <div
          className="agenda-calendar-head"
          role="group"
          aria-label="Días de la semana"
        >
          {desktop && <span aria-hidden="true" />}
          {days.map((d, i) => {
            const count = rows.filter((r) => r.date === d).length;
            const closed =
              schedule.result.status === 'success' &&
              !windows.some((w) => w.weekday === i + 1);
            return (
              <button
                type="button"
                key={d}
                className="agenda-day"
                aria-pressed={date === d}
                aria-label={
                  weekdays[i] +
                  ' ' +
                  Number(d.slice(-2)) +
                  (d === now ? ', hoy' : '') +
                  (!desktop && count
                    ? ', ' + count + (count === 1 ? ' turno' : ' turnos')
                    : '')
                }
                data-today={d === now || undefined}
                data-closed={closed || undefined}
                onClick={() => select(d)}
              >
                {weekdays[i].slice(0, 3)}
                {desktop && d === now && ' · hoy'}
                <strong>{Number(d.slice(-2))}</strong>
                {!desktop && count > 0 && <small>{count}</small>}
              </button>
            );
          })}
        </div>
        {desktop && (
          <WeekGrid
            days={days}
            rows={rows}
            windows={windows}
            first={first}
            last={last}
            selected={date}
            onMoved={retry}
          />
        )}
      </div>
      {(result.status === 'success' || stale) &&
        (desktop ? (
          !rows.length && (
            <p className="agenda-empty">Sin turnos esta semana.</p>
          )
        ) : (
          <section className="agenda-daily" aria-labelledby="agenda-daily">
            <div className="agenda-daily-head">
              <h2 id="agenda-daily">
                {weekdays[days.indexOf(date)]} {Number(date.slice(-2))}
                {date === now && ' · hoy'}
              </h2>
              <p>
                {daily.length} {daily.length === 1 ? 'turno' : 'turnos'}
              </p>
            </div>
            {daily.map((item) => (
              <DayEntry item={item} key={item.id} />
            ))}
            {!daily.length && (
              <p className="agenda-empty">Sin turnos este día.</p>
            )}
          </section>
        ))}
      {booking && (
        <BookingDialog
          date={date}
          onClose={() => select(date)}
          onBooked={(saved) => {
            setParams({ fecha: saved.date }, { replace: true });
            retry();
          }}
        />
      )}
    </AgendaLayout>
  );
}
