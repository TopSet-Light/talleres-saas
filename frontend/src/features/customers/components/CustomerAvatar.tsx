import { initials } from '../../../shared/lib/format';

/** Iniciales del cliente, o «?» si es un contacto sin nombre. */
export function CustomerAvatar({ name }: Readonly<{ name: string | null }>) {
  return (
    <span
      className="record-avatar"
      data-empty={name ? undefined : true}
      aria-hidden="true"
    >
      {name ? initials(name) : '?'}
    </span>
  );
}
