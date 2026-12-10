import type { ReactNode } from 'react';
import { useMe } from '../../auth/providers/session';
import type { WorkOrderStatus } from '../api/work-orders';
import { statusLabels } from '../lib/status';
import '../styles/status-badge.css';

export function WorkOrderHeader({
  title,
  section,
  children,
}: Readonly<{
  title: ReactNode;
  section: string;
  children?: ReactNode;
}>) {
  const me = useMe();
  return (
    <>
      <div className="home-toolbar work-orders-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span> Órdenes de
          trabajo
        </p>
      </div>
      <header className="work-order-heading">
        <p className="work-order-eyebrow">Orden de trabajo / {section}</p>
        <h1>{title}</h1>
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
