import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';
import type { WorkOrderStatus } from '../api/work-orders';
import { statusLabels } from '../lib/status';
import '../styles/status-badge.css';

export function useOrdersBack(): BackDestination | undefined {
  const { state } = useLocation();
  const search = state?.board;
  if (typeof search !== 'string' || (search !== '' && !search.startsWith('?')))
    return;
  return {
    to: '/ordenes' + search,
    label: 'Volver a órdenes',
    state: { returnOrder: state?.returnOrder },
  };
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
        <div className="heading-with-back">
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
