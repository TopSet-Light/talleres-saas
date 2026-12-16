import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { useMe } from '../../auth/providers/session';
import { getEstimate, type Estimate } from '../api/estimates';
import {
  orderPath,
  type CreatedWorkOrder,
} from '../../work-orders/api/work-orders';
import {
  EstimateDecisionDialog,
  type EstimateDecision,
} from '../components/EstimateDecisionDialog';
import { EstimateConversionDialog } from '../components/EstimateConversionDialog';
import {
  EstimateOriginSummary,
  EstimateOutcome,
} from '../components/EstimateOutcome';
import {
  EstimateConcepts,
  EstimatePdfDownload,
  EstimatePdfPage,
  estimateRecipient,
  estimatePhone,
  EstimateWhatsAppPage,
  EstimateWhatsAppLink,
} from '../components/EstimateDocuments';
import {
  EstimateError,
  EstimateLayout,
  EstimateLink,
  EstimateStatusBadge,
  EstimateTotals,
  estimateUrl,
} from '../components/EstimateLayout';
import { dateOnly, localDate, estimateVehicle } from '../lib/format';
import { whatsappNumber } from '../lib/whatsapp';
import { EstimateEditorPage } from './EstimateEditorPage';
import { EstimateVersionsPage } from './EstimateVersionsPage';

type View = 'detail' | 'edit' | 'revise' | 'versions' | 'pdf' | 'whatsapp';

export function EstimatePage({ view = 'detail' }: Readonly<{ view?: View }>) {
  const { id = '' } = useParams();
  return <EstimateRoute key={id + '/' + view} id={id} view={view} />;
}

function EstimateRoute({ id, view }: Readonly<{ id: string; view: View }>) {
  const { state } = useLocation();
  const { result, retry } = useQuery(getEstimate, id);

  if (result.status !== 'success') {
    return (
      <EstimateLayout
        title="Presupuesto"
        section="Cotizaciones / Detalle"
        back={
          view === 'detail' || (view === 'edit' && state?.editFromList)
            ? undefined
            : { to: estimateUrl(id), label: 'Volver al presupuesto' }
        }
      >
        {result.status === 'loading' ? (
          <output>Cargando presupuesto…</output>
        ) : (
          <EstimateError
            title="No pudimos cargar el presupuesto."
            message={result.message}
            retry={retry}
          />
        )}
      </EstimateLayout>
    );
  }
  const estimate = result.data;
  if (view === 'versions')
    return <EstimateVersionsPage key={id} estimate={estimate} />;
  if (view === 'edit' && estimate.status === 'DRAFT') {
    return (
      <EstimateEditorPage
        key={id}
        initial={estimate}
        fromList={state?.editFromList}
      />
    );
  }
  if (
    view === 'revise' &&
    estimate.status === 'SENT' &&
    estimate.version !== null
  ) {
    return (
      <EstimateEditorPage
        key={id + '/' + estimate.version}
        initial={estimate}
      />
    );
  }
  if (view === 'pdf') return <EstimatePdfPage key={id} estimate={estimate} />;
  if (view === 'whatsapp')
    return <EstimateWhatsAppPage key={id} estimate={estimate} />;
  return (
    <EstimateDetails
      key={id}
      initial={estimate}
      justSaved={state?.savedEstimateId === id}
      justRevised={
        state?.revisedEstimateId === id &&
        state?.revisedVersion === estimate.version
      }
      unavailableEditor={
        view === 'edit' || view === 'revise' ? view : undefined
      }
      onRefresh={retry}
    />
  );
}

function EstimateDetails({
  initial,
  justSaved,
  justRevised,
  unavailableEditor,
  onRefresh,
}: Readonly<{
  initial: Estimate;
  justSaved: boolean;
  justRevised: boolean;
  unavailableEditor?: 'edit' | 'revise';
  onRefresh: () => void;
}>) {
  const me = useMe();
  const [estimate, setEstimate] = useState(initial);
  const [decision, setDecision] = useState<EstimateDecision>();
  const [converting, setConverting] = useState(false);
  const [changed, setChanged] = useState(false);
  const url = estimateUrl(estimate.id);
  const recipient = estimateRecipient(estimate);
  const vehicle = estimateVehicle(estimate);
  const draft = estimate.status === 'DRAFT';
  const accepted = estimate.status === 'ACCEPTED';
  const rejected = estimate.status === 'REJECTED';
  const outcome = accepted || rejected;
  const savedFromOrder =
    justSaved && !changed && draft && estimate.sourceWorkOrder;
  const canDecide = me?.permissions.includes('estimates.manage') ?? false;
  const canOpenOrder =
    canDecide && Boolean(me?.permissions.includes('workOrders.open'));
  const canReadOrders = me?.permissions.includes('workOrders.read') ?? false;
  const canConvert =
    accepted &&
    estimate.acceptedVersion !== null &&
    !estimate.sourceWorkOrder &&
    !estimate.workOrder;
  const expired = estimate.validUntil < localDate();
  const canAccept = estimate.version !== null && !expired;
  const phone = estimatePhone(estimate);
  const canChat = whatsappNumber(phone) !== null;
  const issued = estimate.sentAt
    ? 'Emitido ' + dateOnly(localDate(new Date(estimate.sentAt)))
    : null;
  const expiry = dateOnly(estimate.validUntil);

  const title = estimate.workOrder
    ? 'Orden vinculada'
    : accepted
      ? 'Presupuesto aceptado'
      : rejected
        ? 'Presupuesto rechazado'
        : savedFromOrder
          ? 'Presupuesto guardado'
          : estimate.number;

  function saveDecision(updated: Estimate) {
    setEstimate(updated);
    setDecision(undefined);
    setChanged(true);
  }

  function linkOrder(order: CreatedWorkOrder) {
    setEstimate((current) => ({
      ...current,
      workOrder: { id: order.id, number: order.number, status: order.status },
    }));
    setConverting(false);
  }

  const sharing = (
    <section className="estimate-panel estimate-sharing">
      <h2>PDF y envío</h2>
      {outcome && (
        <p className="estimate-muted">
          {estimate.customer ? 'Cliente registrado' : 'Contacto sin ficha'}
        </p>
      )}
      <EstimateLink className="button-link primary" to={url + '/pdf'}>
        Ver PDF
      </EstimateLink>
      <EstimatePdfDownload id={estimate.id} number={estimate.number} />
      <div className="estimate-share-phone">
        <strong>Teléfono</strong>
        <span>{phone || 'Sin registrar'}</span>
        {phone && !canChat && (
          <p className="estimate-phone-warning">
            <WarningAmberRounded aria-hidden="true" fontSize="small" />
            Revisá el número antes de enviar.
          </p>
        )}
      </div>
      <EstimateWhatsAppLink id={estimate.id} />
    </section>
  );

  return (
    <EstimateLayout
      title={title}
      desktopTitle={
        estimate.workOrder
          ? 'Presupuesto convertido'
          : outcome || savedFromOrder
            ? undefined
            : estimate.number + ' · ' + recipient
      }
      section={
        estimate.workOrder
          ? 'Cotizaciones / Conversión'
          : outcome
            ? 'Cotizaciones / Respuesta'
            : 'Cotizaciones / Detalle'
      }
      subtitle={
        outcome || savedFromOrder
          ? [estimate.number, recipient, vehicle].filter(Boolean).join(' · ')
          : [recipient, vehicle].filter(Boolean).join(' · ')
      }
      desktopSubtitle={
        outcome || savedFromOrder
          ? undefined
          : [vehicle, issued].filter(Boolean).join(' · ')
      }
      back={
        savedFromOrder && canReadOrders
          ? {
              to: orderPath(savedFromOrder.id),
              label: 'Volver a la OT ' + savedFromOrder.number,
            }
          : undefined
      }
    >
      {savedFromOrder ? (
        <EstimateOriginSummary estimate={estimate} source={savedFromOrder} />
      ) : (
        justSaved &&
        draft &&
        !changed && <Alert tone="success">Presupuesto guardado.</Alert>
      )}
      {changed && estimate.status === 'SENT' && (
        <Alert tone="success">Presupuesto marcado como enviado.</Alert>
      )}
      {!initial.workOrder && estimate.workOrder && (
        <Alert tone="success">
          Orden de trabajo {estimate.workOrder.number} vinculada.
        </Alert>
      )}
      {justRevised && !changed && estimate.status === 'SENT' && (
        <Alert tone="success">Versión {estimate.version} emitida.</Alert>
      )}
      {unavailableEditor && (
        <Alert tone="info">
          {unavailableEditor === 'revise'
            ? 'Solo se puede emitir una nueva versión de un presupuesto enviado.'
            : 'La edición está disponible para presupuestos en borrador.'}
        </Alert>
      )}
      <div className="estimate-grid" id="cotizacion">
        {outcome && (
          <EstimateOutcome
            estimate={estimate}
            vehicle={vehicle}
            canOpenOrder={canOpenOrder}
            canConvert={canConvert}
            canReadOrders={canReadOrders}
            onConvert={() => setConverting(true)}
          />
        )}
        {outcome && sharing}
        <section className="estimate-panel">
          <h2 className="estimate-desktop">Cotización comercial</h2>
          <div className="estimate-detail-status">
            <EstimateStatusBadge status={estimate.status} />
            <p className={expired ? 'estimate-expired' : 'estimate-muted'}>
              {expired ? 'Venció el ' : 'Vence el '}
              <time dateTime={estimate.validUntil}>{expiry}</time>
            </p>
            {estimate.version !== null && (
              <div className="estimate-version-identifiers">
                <span>
                  Versión vigente <strong>{estimate.version}</strong>
                </span>
                {estimate.acceptedVersion !== null && (
                  <span className="estimate-badge" data-status="ACCEPTED">
                    Versión aceptada {estimate.acceptedVersion}
                  </span>
                )}
              </div>
            )}
          </div>
          <EstimateConcepts estimate={estimate} />
          <EstimateTotals
            subtotal={estimate.subtotal}
            discount={estimate.discountAmount}
            total={estimate.total}
          />
          {estimate.terms && (
            <div>
              <h3>Condiciones</h3>
              <p className="estimate-multiline">{estimate.terms}</p>
            </div>
          )}
          {estimate.notes && (
            <div>
              <h3>Observaciones</h3>
              <p className="estimate-multiline">{estimate.notes}</p>
            </div>
          )}
        </section>
        {!outcome && (
          <div className="estimate-stack">
            <section className="estimate-panel">
              <h2>Seguimiento</h2>
              {estimate.version !== null && (
                <EstimateLink className="button-link" to={url + '/versiones'}>
                  Ver versiones
                </EstimateLink>
              )}
              <p className="estimate-muted">
                {estimate.customer
                  ? 'Cliente registrado'
                  : 'Contacto sin ficha'}
              </p>
              {estimate.sourceWorkOrder && canReadOrders && !savedFromOrder && (
                <Link
                  className="button-link"
                  to={orderPath(estimate.sourceWorkOrder.id)}
                >
                  Volver a la OT {estimate.sourceWorkOrder.number}
                </Link>
              )}
              {draft && canDecide && (
                <div className="estimate-actions">
                  <EstimateLink className="button-link" to={url + '/editar'}>
                    Editar presupuesto
                  </EstimateLink>
                  <button
                    type="button"
                    disabled={!estimate.items.length || expired}
                    onClick={() => setDecision('send')}
                  >
                    Marcar como enviado
                  </button>
                </div>
              )}
              {draft && canDecide && !estimate.items.length && (
                <p className="estimate-muted">
                  Agregá al menos un concepto para poder marcarlo como enviado.
                </p>
              )}
              {draft && canDecide && expired && (
                <p className="estimate-muted">
                  Actualizá la vigencia para poder emitir el presupuesto.
                </p>
              )}
              {estimate.status === 'SENT' && canDecide && (
                <>
                  {estimate.version !== null && (
                    <EstimateLink className="button-link" to={url + '/revisar'}>
                      Emitir nueva versión
                    </EstimateLink>
                  )}

                  <div className="estimate-actions">
                    {canAccept && (
                      <button
                        type="button"
                        onClick={() => setDecision('accept')}
                      >
                        Registrar aceptación
                      </button>
                    )}
                    <button
                      type="button"
                      className="secondary estimate-reject"
                      onClick={() => setDecision('reject')}
                    >
                      Registrar rechazo
                    </button>
                  </div>
                  {expired && (
                    <p className="estimate-muted">
                      La vigencia terminó. Podés registrar el rechazo.
                    </p>
                  )}
                </>
              )}
            </section>
            {sharing}
          </div>
        )}
      </div>
      {decision && (
        <EstimateDecisionDialog
          decision={decision}
          estimate={estimate}
          onSaved={saveDecision}
          onDismiss={() => setDecision(undefined)}
          onRefresh={onRefresh}
        />
      )}
      {converting && canOpenOrder && canConvert && (
        <EstimateConversionDialog
          estimate={estimate}
          onCreated={linkOrder}
          onDismiss={() => setConverting(false)}
        />
      )}
    </EstimateLayout>
  );
}
