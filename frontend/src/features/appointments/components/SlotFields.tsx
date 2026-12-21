import { useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { availability, readSchedule } from '../api/appointments';
import {
  addDays,
  clock,
  dayLabel,
  minutes,
  durationHours,
  today,
  weekdays,
  weekStart,
} from '../lib/calendar';

export function useSlot(
  initialDate: string,
  initialDuration = 60,
  excludeId?: string,
) {
  const [date, setDate] = useState(initialDate);
  const [hours, setHours] = useState(() => durationHours(initialDuration));
  const decimal = Number(hours.replace(',', '.'));
  const duration =
    /^(?:[0-9]+(?:[.,][0-9]{0,2})?|[.,][0-9]{1,2})$/.test(hours) &&
    decimal <= 24
      ? Math.round(decimal * 60)
      : 0;
  const [start, setStart] = useState('');
  const slots = useQuery(
    availability,
    date && duration > 0 && duration <= 1440 && Number.isInteger(duration)
      ? 'date=' +
          date +
          '&duration=' +
          duration +
          (excludeId ? '&excludeId=' + encodeURIComponent(excludeId) : '')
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

  function refresh() {
    setStart('');
    slots.retry();
  }
  return {
    date,
    setDate,
    duration,
    hours,
    setHours,
    start,
    setStart,
    valid,
    slots,
    ranges,
    suggestions,
    refresh,
  };
}

export type Slot = ReturnType<typeof useSlot>;

/** «Miércoles 23 de diciembre · 09:30 a 10:30 · 1 h» */
export function slotSummary(slot: Slot) {
  return (
    dayLabel(slot.date, { weekday: 'long', day: 'numeric', month: 'long' })
      .replace(',', '')
      .replace(/^./, (c) => c.toUpperCase()) +
    (slot.valid
      ? ' · ' +
        slot.start +
        ' a ' +
        clock(minutes(slot.start) + slot.duration) +
        ' · ' +
        durationHours(slot.duration) +
        ' h'
      : '')
  );
}

/**
 * Celular: la semana como tira de días, con flechas para cambiar de semana.
 * Los días pasados y los cerrados no se pueden elegir; el día actual del turno
 * lleva el borde punteado (tablero «Reprogramar turno · celular»).
 */
function DayStrip({
  slot,
  current,
  onChange,
}: Readonly<{ slot: Slot; current?: string; onChange: () => void }>) {
  const [monday, setMonday] = useState(() => weekStart(slot.date || today()));
  const schedule = useQuery(readSchedule, 'schedule');
  const windows =
    schedule.result.status === 'success' ? schedule.result.data.windows : [];
  const first = today();
  const days = weekdays.map((_, i) => addDays(monday, i));
  return (
    <div className="agenda-strip agenda-mobile-only">
      <div className="agenda-strip-week">
        <button
          type="button"
          className="secondary"
          aria-label="Semana anterior"
          disabled={monday <= weekStart(first)}
          onClick={() => setMonday(addDays(monday, -7))}
        >
          ‹
        </button>
        <strong>
          Semana del {Number(monday.slice(-2))} al{' '}
          {dayLabel(days[6], { day: 'numeric', month: 'short' })}
        </strong>
        <button
          type="button"
          className="secondary"
          aria-label="Semana siguiente"
          onClick={() => setMonday(addDays(monday, 7))}
        >
          ›
        </button>
      </div>
      <div className="agenda-strip-days" role="group" aria-label="Nuevo día">
        {days.map((d, i) => {
          const closed =
            schedule.result.status === 'success' &&
            !windows.some((w) => w.weekday === i + 1);
          return (
            <button
              type="button"
              key={d}
              className="agenda-day"
              data-current={d === current || undefined}
              aria-pressed={slot.date === d}
              aria-label={weekdays[i] + ' ' + Number(d.slice(-2))}
              disabled={d < first || closed}
              onClick={() => {
                slot.setDate(d);
                slot.setStart('');
                onChange();
              }}
            >
              {weekdays[i].slice(0, 3)}
              <strong>{Number(d.slice(-2))}</strong>
            </button>
          );
        })}
      </div>
      <p className="agenda-hint">
        Borde punteado: el día actual del turno. Los días pasados y cerrados no
        se pueden elegir.
      </p>
    </div>
  );
}

export function SlotFields({
  slot,
  onChange,
  strip,
  current,
}: Readonly<{
  slot: Slot;
  onChange: () => void;
  /** Reprogramar en el celular: la fecha se elige en la tira de días. */
  strip?: boolean;
  current?: string;
}>) {
  const {
    date,
    setDate,
    duration,
    hours,
    setHours,
    start,
    setStart,
    valid,
    slots,
    ranges,
    suggestions,
  } = slot;
  const durationField = (
    <Field
      label="Duración (horas)"
      name="duration"
      inputMode="decimal"
      required
      hint="Ej. 1,5 para una hora y media"
      error={
        hours && !duration
          ? 'Indicá hasta 24 horas con un máximo de dos decimales.'
          : undefined
      }
      value={hours}
      onChange={(e) => {
        setHours(e.target.value);
        onChange();
        setStart('');
      }}
    />
  );
  return (
    <>
      {strip && <DayStrip slot={slot} current={current} onChange={onChange} />}
      <div className="agenda-pair">
        <div className={strip ? 'agenda-desktop-only' : undefined}>
          <Field
            label="Fecha"
            name="date"
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              onChange();
              setStart('');
            }}
          />
        </div>
        {durationField}
      </div>
      <div className="agenda-slots-field">
        <strong>
          {strip && date ? (
            <>
              <span className="agenda-desktop-only">Horarios disponibles</span>
              <span className="agenda-mobile-only">
                Horarios libres del{' '}
                {dayLabel(date, { weekday: 'long', day: 'numeric' })}
              </span>
            </>
          ) : (
            'Horarios disponibles'
          )}
        </strong>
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
                    onChange();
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
                hint={ranges.map((r) => r.start + ' – ' + r.end).join(' · ')}
                onChange={(e) => {
                  setStart(e.target.value);
                  onChange();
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
    </>
  );
}
