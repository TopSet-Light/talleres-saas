import { useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { availability } from '../api/appointments';
import { clock, minutes, durationHours } from '../lib/calendar';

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

export function SlotFields({
  slot,
  onChange,
}: Readonly<{ slot: ReturnType<typeof useSlot>; onChange: () => void }>) {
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
  return (
    <>
      {' '}
      <div className="agenda-pair">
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
