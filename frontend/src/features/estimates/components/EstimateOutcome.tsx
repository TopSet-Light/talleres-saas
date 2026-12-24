import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { orderPath } from '../../work-orders/api/work-orders';
import { statusLabels } from '../../work-orders/lib/status';
import type { Estimate } from '../api/estimates';
import { dateOnly, localDate, pesos } from '../lib/format';
import { EstimateStatusBadge } from './EstimateLayout';
import { EstimateRows } from './EstimateRows';

const displayDate = (date: string) => (
  <time dateTime={date}>{dateOnly(localDate(new Date(date)))}</time>
);

export function EstimateFacts({
  facts,
}: Readonly<{ facts: readonly (readonly [string, ReactNode])[] }>) {
  return (
    <dl className="quote-facts">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AcceptedCard({ estimate }: Readonly<{ estimate: Estimate }>) {
  return (
    <section className="quote-card quote-accepted">
      <div className="quote-card-head">
        <h2>Aceptado por el cliente</h2>
        <EstimateStatusBadge status="ACCEPTED" />
      </div>
      <EstimateFacts
        facts={[
          ...(estimate.acceptedAt
            ? ([['Fecha', displayDate(estimate.acceptedAt)]] as const)
            : []),
          ...(estimate.acceptedVersion === null
            ? []
            : ([['Versión aceptada', estimate.acceptedVersion]] as const)),
          ['Vigencia', dateOnly(estimate.validUntil)],
          ['Total acordado', pesos(estimate.total)],
        ]}
      />
      {!estimate.workOrder && (
        <p className="quote-muted">
          {estimate.sourceWorkOrder
            ? 'El presupuesto corresponde a la orden de origen.'
            : 'Al convertirlo, la orden queda vinculada a la versión aceptada.'}
        </p>
      )}
    </section>
  );
}

export function RejectedCard({ estimate }: Readonly<{ estimate: Estimate }>) {
  return (
    <section className="quote-card quote-rejected">
      <div className="quote-card-head">
        <h2>Rechazado por el cliente</h2>
        <EstimateStatusBadge status="REJECTED" />
      </div>
      {estimate.rejectedAt && (
        <EstimateRows rows={[['Fecha', displayDate(estimate.rejectedAt)]]} />
      )}
      {estimate.rejectionReason && (
        <div className="quote-reason">
          <h3>Motivo</h3>
          <p>{estimate.rejectionReason}</p>
        </div>
      )}
    </section>
  );
}

export function LinkedOrderCard({
  order,
  convertedAt,
  canReadOrders,
}: Readonly<{
  order: NonNullable<Estimate['workOrder']>;
  convertedAt: string | null;
  canReadOrders: boolean;
}>) {
  return (
    <section className="quote-card quote-order">
      <h2>Orden vinculada</h2>
      <EstimateRows
        rows={[
          ['Orden', order.number + ' · ' + statusLabels[order.status]],
          ...(convertedAt
            ? ([['Generada el', displayDate(convertedAt)]] as const)
            : []),
        ]}
      />
      {canReadOrders && (
        <Link className="quote-strong" to={orderPath(order.id)}>
          Ver {order.number}
        </Link>
      )}
    </section>
  );
}
