import { Link } from 'react-router';
import { Alert } from '../../../shared/ui/Alert';
import { orderPath } from '../../work-orders/api/work-orders';
import { statusLabels } from '../../work-orders/lib/status';
import type { Estimate } from '../api/estimates';
import { dateOnly, localDate, pesos } from '../lib/format';
import {
  EstimateStatusBadge,
  estimateUrl,
  estimatesUrl,
} from './EstimateLayout';

export function EstimateOutcome({
  estimate,
  vehicle,
  canOpenOrder,
  canConvert,
  canReadOrders,
  onConvert,
}: Readonly<{
  estimate: Estimate;
  vehicle: string | null;
  canOpenOrder: boolean;
  canConvert: boolean;
  canReadOrders: boolean;
  onConvert: () => void;
}>) {
  const { workOrder, sourceWorkOrder } = estimate;
  const displayDate = (date: string) => dateOnly(localDate(new Date(date)));
  return (
    <div className="estimate-grid">
      <section className="estimate-panel estimate-outcome">
        <h2 className="estimate-desktop">
          {workOrder
            ? 'Orden de trabajo vinculada'
            : estimate.status === 'ACCEPTED'
              ? 'Confirmación de aceptación'
              : 'Respuesta del cliente'}
        </h2>
        {workOrder ? (
          <>
            <div className="estimate-outcome-summary">
              <EstimateStatusBadge status={estimate.status} />
              <h3>{[workOrder.number, vehicle].filter(Boolean).join(' · ')}</h3>
              <p className="estimate-muted">
                {statusLabels[workOrder.status]}
                {estimate.convertedAt &&
                  ' · Generada el ' + displayDate(estimate.convertedAt)}
              </p>
            </div>
            {estimate.acceptedAt && (
              <dl className="estimate-amounts">
                <div>
                  <dt>Fecha de aceptación</dt>
                  <dd>
                    <time dateTime={estimate.acceptedAt}>
                      {displayDate(estimate.acceptedAt)}
                    </time>
                  </dd>
                </div>
              </dl>
            )}
            <Alert tone="success">
              <strong>Orden de trabajo vinculada</strong>
              <p>La orden conserva el vínculo con la cotización aceptada.</p>
            </Alert>
            {canReadOrders && (
              <Link
                className="button-link primary"
                to={orderPath(workOrder.id)}
              >
                Ver {workOrder.number}
              </Link>
            )}
          </>
        ) : estimate.status === 'ACCEPTED' ? (
          <>
            <div className="estimate-outcome-summary">
              <EstimateStatusBadge status={estimate.status} />
              <dl className="estimate-amounts">
                {estimate.acceptedAt && (
                  <div>
                    <dt>Fecha de aceptación</dt>
                    <dd>
                      <time dateTime={estimate.acceptedAt}>
                        {displayDate(estimate.acceptedAt)}
                      </time>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Total acordado</dt>
                  <dd>{pesos(estimate.total)}</dd>
                </div>
              </dl>
            </div>
            <Alert tone="info">
              <strong>La cotización queda guardada</strong>
              <p>
                {sourceWorkOrder
                  ? 'El presupuesto corresponde a la orden de origen.'
                  : 'Al generar la orden, quedará vinculada a la versión aceptada.'}
              </p>
            </Alert>
            {sourceWorkOrder && canReadOrders && (
              <Link
                className="button-link primary"
                to={orderPath(sourceWorkOrder.id)}
              >
                Volver a la OT {sourceWorkOrder.number}
              </Link>
            )}
            {canOpenOrder && canConvert && (
              <button type="button" onClick={onConvert}>
                Convertir en OT
              </button>
            )}
          </>
        ) : (
          <>
            <EstimateStatusBadge status={estimate.status} />
            <Alert tone="info">
              <strong>La cotización queda disponible en el historial.</strong>
              {estimate.rejectedAt && (
                <p>Rechazado el {displayDate(estimate.rejectedAt)}.</p>
              )}
            </Alert>
            {estimate.rejectionReason && (
              <div>
                <h3>Motivo del rechazo</h3>
                <p className="estimate-multiline">{estimate.rejectionReason}</p>
              </div>
            )}
            <Link className="button-link primary" to={estimatesUrl}>
              Volver a presupuestos
            </Link>
          </>
        )}
        {estimate.version !== null && (
          <Link
            className="button-link"
            to={estimateUrl(estimate.id) + '/versiones'}
          >
            Ver versiones
          </Link>
        )}
      </section>
    </div>
  );
}

export function EstimateOriginSummary({
  estimate,
  source,
  canReadOrders,
}: Readonly<{
  estimate: Estimate;
  source: NonNullable<Estimate['sourceWorkOrder']>;
  canReadOrders: boolean;
}>) {
  return (
    <div className="estimate-grid">
      <section className="estimate-panel estimate-outcome">
        <h2 className="estimate-desktop">Detalle</h2>
        <Alert tone="success">
          <strong>Presupuesto guardado</strong>
          <p>La cotización quedó vinculada a la orden de origen.</p>
        </Alert>
        <dl className="estimate-amounts">
          <div>
            <dt>Estado</dt>
            <dd>
              <EstimateStatusBadge status={estimate.status} />
            </dd>
          </div>
          <div>
            <dt>Orden de origen</dt>
            <dd>{source.number}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{pesos(estimate.total)}</dd>
          </div>
        </dl>
        {canReadOrders && (
          <Link className="button-link primary" to={orderPath(source.id)}>
            Volver a la OT {source.number}
          </Link>
        )}
      </section>
    </div>
  );
}
