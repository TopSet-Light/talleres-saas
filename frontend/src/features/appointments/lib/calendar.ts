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
