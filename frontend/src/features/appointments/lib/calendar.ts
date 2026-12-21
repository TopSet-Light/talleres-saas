export function durationHours(minutes: number) {
  return (minutes / 60).toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

export const weekdays = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];
export function today() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
}
export function selectedDay(value: string | null) {
  return value &&
    /^[1-9]\d{3}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    addDays(value, 0) === value
    ? value
    : today();
}
// Las fechas de agenda ya son días civiles del taller. Usamos UTC solo para el cálculo.
export function addDays(date: string, offset: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
export function dayLabel(date: string, options: Intl.DateTimeFormatOptions) {
  return new Date(date).toLocaleDateString('es-AR', {
    ...options,
    timeZone: 'UTC',
  });
}
export function minutes(time: string) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}
export function clock(value: number) {
  return [Math.floor(value / 60), value % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export const labels = {
  SCHEDULED: 'Agendado',
  RECEIVED: 'Ingresado',
  CANCELLED: 'Cancelado',
  NO_SHOW: 'No asistió',
};

/** Lunes de la semana del día civil indicado. */
export function weekStart(date: string) {
  return addDays(date, -((new Date(date).getUTCDay() + 6) % 7));
}

/** Nombre del día con mayúscula, sin año: «Jue 24 dic». */
export function shortDay(date: string) {
  const [weekday, day, month] = dayLabel(date, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .replace(/[.,]/g, '')
    .split(' ');
  return (
    weekday.charAt(0).toUpperCase() +
    weekday.slice(1) +
    ' ' +
    day +
    (month ? ' ' + month : '')
  );
}

/**
 * Carriles para turnos que se superponen en el mismo día: cada turno recibe su
 * carril y la cantidad de carriles del grupo, para dibujarlos lado a lado.
 */
export function lanes<T extends { start: string; end: string }>(items: T[]) {
  const sorted = [...items].sort(
    (a, b) => minutes(a.start) - minutes(b.start) || b.end.localeCompare(a.end),
  );
  const placed: { item: T; lane: number; lanes: number }[] = [];
  let group: typeof placed = [];
  let groupEnd = -1;
  const close = () => {
    const count = Math.max(0, ...group.map((g) => g.lane + 1));
    for (const g of group) g.lanes = count;
  };
  for (const item of sorted) {
    if (minutes(item.start) >= groupEnd) {
      close();
      group = [];
      groupEnd = -1;
    }
    const busy = new Set(
      group
        .filter((g) => minutes(g.item.end) > minutes(item.start))
        .map((g) => g.lane),
    );
    let lane = 0;
    while (busy.has(lane)) lane++;
    const entry = { item, lane, lanes: 1 };
    group.push(entry);
    placed.push(entry);
    groupEnd = Math.max(groupEnd, minutes(item.end));
  }
  close();
  return placed;
}
/** «21 – 27 dic 2026», o «29 dic – 4 ene 2027» si la semana cambia de mes. */
export function weekRange(monday: string) {
  const end = addDays(monday, 6);
  const month = (date: string) =>
    dayLabel(date, { month: 'short' }).replace('.', '');
  return (
    Number(monday.slice(-2)) +
    (month(monday) === month(end) ? '' : ' ' + month(monday)) +
    ' – ' +
    Number(end.slice(-2)) +
    ' ' +
    month(end) +
    ' ' +
    end.slice(0, 4)
  );
}
