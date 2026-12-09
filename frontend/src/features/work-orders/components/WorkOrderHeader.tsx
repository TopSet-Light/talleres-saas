import type { ReactNode } from 'react';
import { useMe } from '../../auth/providers/session';
import type { WorkOrder } from '../api/work-orders';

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

const statusLabels: Record<WorkOrder['status'], string> = {
  RECEIVED: 'Ingresado',
  IN_DIAGNOSIS: 'En diagnóstico',
  AWAITING_APPROVAL: 'Esperando aprobación',
  IN_REPAIR: 'En reparación',
  IN_TESTING: 'En pruebas',
  READY_FOR_DELIVERY: 'Listo para entregar',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

export function WorkOrderStatusBadge({
  status,
}: Readonly<{ status: WorkOrder['status'] }>) {
  return <span className="work-order-status">{statusLabels[status]}</span>;
}
