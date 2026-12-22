export type Role = 'OWNER' | 'RECEPTION' | 'MECHANIC';

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Dueño/Administrador',
  RECEPTION: 'Recepción',
  MECHANIC: 'Mecánico',
};

export const ROLES = Object.keys(ROLE_LABELS) as Role[];

/** Iniciales de un nombre para el avatar: «Martín Gómez» → «MG». */
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase('es-AR'))
    .join('');
}

const dateTime = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

const argentinaDateTime = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
});

export function formatDateTime(value: string) {
  return dateTime.format(new Date(value));
}

export const formatArgentinaDateTime = (value: string) =>
  argentinaDateTime.format(new Date(value));

/** Los enlaces de los emails llevan el token en el fragmento: #token=... */
export function tokenFromHash(hash: string) {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('token');
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
