import type { ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';
import type { WorkOrderStatus } from '../api/work-orders';
import { statusLabels } from '../lib/status';
import '../styles/status-badge.css';

export function useOrdersBack(): BackDestination | undefined {
  const { state } = useLocation();
  const { id } = useParams();
  const billing = state?.billingSearch;
  if (
    id &&
    typeof billing === 'string' &&
    (!billing || billing.startsWith('?'))
  )
    return {
      to: '/liquidaciones/' + encodeURIComponent(id) + billing,
      label: 'Volver a la liquidación',
    };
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
  className,
  outsideBack,
  children,
}: Readonly<{
  title: ReactNode;
  back?: BackDestination;
  className?: string;
  outsideBack?: boolean;
  children?: ReactNode;
}>) {
  return (
    <>
      {outsideBack && back && (
        <div className="ot-detail-back">
          <BackButton {...back} />
        </div>
      )}
      <header
        className={
          className ? `work-order-heading ${className}` : 'work-order-heading'
        }
      >
        {back && !outsideBack ? (
          <div className="heading-with-back">
            <BackButton {...back} />
            <h1>{title}</h1>
          </div>
        ) : (
          <h1>{title}</h1>
        )}
        {children}
      </header>
    </>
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
