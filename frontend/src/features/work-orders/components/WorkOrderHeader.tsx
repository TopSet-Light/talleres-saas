import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { WorkOrderStatus } from '../api/work-orders';
import { statusLabels } from '../lib/status';
import '../styles/status-badge.css';

type BackDestination = {
  to: string;
  label: string;
  state?: { board?: string };
};

export function useOrdersBack(): BackDestination | undefined {
  const { state } = useLocation();
  const search = state?.board;
  if (typeof search !== 'string' || (search !== '' && !search.startsWith('?')))
    return;
  return { to: '/ordenes' + search, label: 'Volver a órdenes' };
}

function BackButton({ to, label, state }: BackDestination) {
  return (
    <Link
      className="button-link ot-back"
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

export function WorkOrderHeader({
  title,
  back,
  children,
}: Readonly<{
  title: ReactNode;
  back?: BackDestination;
  children?: ReactNode;
}>) {
  return (
    <header className="work-order-heading">
      {back ? (
        <div className="ot-heading-title">
          <BackButton {...back} />
          <h1>{title}</h1>
        </div>
      ) : (
        <h1>{title}</h1>
      )}
      {children}
    </header>
  );
}

export function WorkOrderStatusBadge({
  status,
}: Readonly<{ status: WorkOrderStatus }>) {
  return (
    <span className="work-order-status" data-status={status}>
      {statusLabels[status]}
    </span>
  );
}
