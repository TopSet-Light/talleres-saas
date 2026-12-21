import { Link } from 'react-router';
import './back-button.css';

export type BackDestination = {
  to: string;
  label: string;
  state?: unknown;
};

/** El único botón de volver de la app: flecha a la izquierda del título. */
export function BackButton({
  to,
  label,
  state,
  className,
}: BackDestination & { className?: string }) {
  return (
    <Link
      className={`button-link back-button${className ? ` ${className}` : ''}`}
      to={to}
      state={state}
      aria-label={label}
      title={label}
    >
      <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M20 12H4m7-7-7 7 7 7" />
      </svg>
      <span>{label}</span>
    </Link>
  );
}
