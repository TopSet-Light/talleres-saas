import { Link } from 'react-router';
import './back-button.css';

export type BackDestination = {
  to: string;
  label: string;
  state?: unknown;
};

export function BackButton({ to, label, state }: BackDestination) {
  return (
    <Link
      className="button-link back-button"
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
