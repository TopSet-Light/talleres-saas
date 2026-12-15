const timeZone = 'America/Argentina/Buenos_Aires';
const receptionTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone,
  dateStyle: 'short',
  timeStyle: 'short',
});
const receptionOffset = new Intl.DateTimeFormat('en', {
  timeZone,
  timeZoneName: 'longOffset',
});

export const toLocalInput = (instant: string) =>
  receptionTime.format(new Date(instant)).replace(' ', 'T');

export function orderInstant(value: string, savedValue: string | null) {
  if (!value) return null;
  if (savedValue && value === toLocalInput(savedValue)) return savedValue;
  const local = value.length === 16 ? `${value}:00` : value;
  if (!Number.isFinite(Date.parse(local + 'Z'))) return null;
  const offset = receptionOffset
    .formatToParts(new Date(`${local}Z`))
    .find(({ type }) => type === 'timeZoneName')
    ?.value.slice(3);
  return `${local}${offset || 'Z'}`;
}
