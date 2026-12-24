import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { initials } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { useMe } from '../../auth/providers/session';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import {
  orderPath,
  type CreatedWorkOrder,
} from '../../work-orders/api/work-orders';
import { getEstimate, type Estimate } from '../api/estimates';
import { EstimateConversionDialog } from '../components/EstimateConversionDialog';
import {
  EstimateDecisionDialog,
  type EstimateDecision,
} from '../components/EstimateDecisionDialog';
import {
  EstimatePdfDownload,
  WhatsAppButton,
} from '../components/EstimateDocuments';
import {
  EstimateLayout,
  EstimateLink,
  EstimateLoadError,
  EstimateStatusBadge,
  estimateUrl,
  useDesktop,
  useEstimateList,
} from '../components/EstimateLayout';
import {
  AcceptedCard,
  LinkedOrderCard,
  RejectedCard,
} from '../components/EstimateOutcome';
import { EstimateQuote } from '../components/EstimateQuote';
import { EstimateRows } from '../components/EstimateRows';
import { EstimateWhatsAppDialog } from '../components/EstimateWhatsAppDialog';
import {
  dateOnly,
  estimatePhone,
  estimateRecipient,
  estimateVehicle,
  localDate,
} from '../lib/format';
import { whatsappNumber } from '../lib/whatsapp';
import { EstimateEditorPage } from './EstimateEditorPage';
import { EstimatePdfPage } from './EstimatePdfPage';
import { EstimateVersionsPage } from './EstimateVersionsPage';

type View = 'detail' | 'edit' | 'revise' | 'versions' | 'pdf' | 'whatsapp';

export function EstimatePage({ view = 'detail' }: Readonly<{ view?: View }>) {
  const { id = '' } = useParams();
  // WhatsApp es un popup de la ficha: al cerrarlo no hay que volver a cargarla.
  const page = view === 'whatsapp' ? 'detail' : view;
  return <EstimateRoute key={id + '/' + page} id={id} view={view} />;
}

function EstimateRoute({ id, view }: Readonly<{ id: string; view: View }>) {
  const { state } = useLocation();
  const { result, retry } = useQuery(getEstimate, id);

  if (result.status !== 'success') {
    return (
      <EstimateLayout
        title="Presupuesto"
        long
        eyebrow="Cotizaciones"
        back={
          view === 'detail' ||
          view === 'whatsapp' ||
          (view === 'edit' && state?.editFromList)
            ? undefined
            : { to: estimateUrl(id), label: 'Volver al presupuesto' }
        }
      >
        {result.status === 'loading' ? (
          <RecordSkeleton label="Cargando presupuesto…" variant="profile" />
        ) : (
          <EstimateLoadError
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
      sharingRoute={view === 'whatsapp'}
      onRefresh={retry}
    />
  );
}

function EstimateDetails({
  initial,
  justSaved,
  justRevised,
  unavailableEditor,
  sharingRoute,
  onRefresh,
}: Readonly<{
  initial: Estimate;
  justSaved: boolean;
  justRevised: boolean;
  unavailableEditor?: 'edit' | 'revise';
  sharingRoute: boolean;
  onRefresh: () => void;
}>) {
  const me = useMe();
  const desktop = useDesktop();
  const navigate = useNavigate();
  const list = useEstimateList();
  const [estimate, setEstimate] = useState(initial);
  const [dialog, setDialog] = useState<
    EstimateDecision | 'convert' | 'whatsapp'
  >();
  const [changed, setChanged] = useState(false);
  const { status, version, sourceWorkOrder, workOrder } = estimate;
  const url = estimateUrl(estimate.id);
  const recipient = estimateRecipient(estimate);
  const vehicle = estimateVehicle(estimate);
  const draft = status === 'DRAFT';
  const sent = status === 'SENT';
  const accepted = status === 'ACCEPTED';
  const savedFromOrder = justSaved && !changed && draft && sourceWorkOrder;
  const canDecide = me?.permissions.includes('estimates.manage') ?? false;
  const canReadOrders = me?.permissions.includes('workOrders.read') ?? false;
  const canConvert =
    accepted &&
    canDecide &&
    Boolean(me?.permissions.includes('workOrders.open')) &&
    estimate.acceptedVersion !== null &&
    !sourceWorkOrder &&
    !workOrder;
  const expired = estimate.validUntil < localDate();
  const canAccept = sent && canDecide && version !== null && !expired;
  const sharing = dialog === 'whatsapp' || sharingRoute;
  // «PRE-0096»: el correlativo va en celeste.
  const split = estimate.number.lastIndexOf('-') + 1;

  function saveDecision(updated: Estimate) {
    setEstimate(updated);
    setDialog(undefined);
    setChanged(true);
  }

  function linkOrder(order: CreatedWorkOrder) {
    setEstimate((current) => ({
      ...current,
      workOrder: { id: order.id, number: order.number, status: order.status },
    }));
    setDialog(undefined);
  }

  function closeSharing() {
    setDialog(undefined);
    if (sharingRoute) navigate(url, { replace: true, state: list.state });
  }

  const validity = (
    <>
      {expired ? 'Venció el ' : 'Vence el '}
      <time dateTime={estimate.validUntil}>
        {dateOnly(estimate.validUntil)}
      </time>
    </>
  );
  const versionAndValidity = (
    <p
      className="quote-muted"
      data-expired={(expired && !accepted) || undefined}
    >
      {version !== null && <span>Versión {version}</span>}
      {version !== null && !accepted && ' · '}
      {!accepted && validity}
    </p>
  );

  const primary = canAccept ? (
    <button
      type="button"
      className="quote-strong"
      aria-haspopup="dialog"
      onClick={() => setDialog('accept')}
    >
      Registrar aceptación
    </button>
  ) : (
    canConvert && (
      <button
        type="button"
        className="quote-strong"
        aria-haspopup="dialog"
        onClick={() => setDialog('convert')}
      >
        Convertir en OT
      </button>
    )
  );

  const eyebrow = accepted
    ? [recipient, vehicle?.label].filter(Boolean).join(' · ')
    : [
        recipient,
        estimate.sentAt &&
          'Emitido el ' + dateOnly(localDate(new Date(estimate.sentAt))),
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <EstimateLayout
      title={estimate.number.slice(0, split)}
      accent={estimate.number.slice(split)}
      eyebrow={desktop ? eyebrow : recipient}
      back={
        savedFromOrder && canReadOrders
          ? {
              to: orderPath(savedFromOrder.id),
              label: 'Volver a la orden ' + savedFromOrder.number,
            }
          : undefined
      }
      actions={desktop && primary}
    >
      {justSaved && draft && !changed && (
        <Alert tone="success">
          {savedFromOrder
            ? 'Presupuesto guardado. Quedó vinculado a la orden de origen.'
            : 'Presupuesto guardado.'}
        </Alert>
      )}
      {changed && sent && (
        <Alert tone="success">Presupuesto marcado como enviado.</Alert>
      )}
      {!initial.workOrder && workOrder && (
        <Alert tone="success">
          Orden de trabajo {workOrder.number} vinculada.
        </Alert>
      )}
      {justRevised && !changed && sent && (
        <Alert tone="success">Versión {version} emitida.</Alert>
      )}
      {unavailableEditor && (
        <Alert tone="info">
          {unavailableEditor === 'revise'
            ? 'Solo se puede emitir una nueva versión de un presupuesto enviado.'
            : 'La edición está disponible para presupuestos en borrador.'}
        </Alert>
      )}
      <div className="quote-grid">
        <div className="quote-column">
          {accepted && <AcceptedCard estimate={estimate} />}
          <section className="quote-card quote-commercial">
            <div className="quote-card-head">
              <h2>Cotización</h2>
              {desktop && (
                <div>
                  {versionAndValidity}
                  <EstimateStatusBadge status={status} />
                </div>
              )}
            </div>
            <EstimateQuote {...estimate} />
          </section>
        </div>
        <div className="quote-column">
          {workOrder && (
            <LinkedOrderCard
              order={workOrder}
              convertedAt={estimate.convertedAt}
              canReadOrders={canReadOrders}
            />
          )}
          {status === 'REJECTED' && <RejectedCard estimate={estimate} />}
          <section className="quote-card quote-follow-up">
            <div className="quote-card-head">
              <h2>Seguimiento</h2>
              {!desktop && <EstimateStatusBadge status={status} />}
            </div>
            {!desktop && versionAndValidity}
            {sent &&
              (expired ? (
                <p className="quote-muted" data-expired>
                  {desktop && <>{validity}. </>}
                  Podés registrar el rechazo.
                </p>
              ) : (
                desktop && (
                  <p className="quote-muted">
                    Esperando la respuesta del cliente.
                  </p>
                )
              ))}
            {sourceWorkOrder && (
              <EstimateRows
                rows={[['Orden de origen', sourceWorkOrder.number]]}
              />
            )}
            <div className="quote-stack">
              {!desktop && primary}
              {draft && canDecide && (
                <>
                  <button
                    type="button"
                    className="quote-strong"
                    aria-haspopup="dialog"
                    disabled={!estimate.items.length || expired}
                    onClick={() => setDialog('send')}
                  >
                    Marcar como enviado
                  </button>
                  <EstimateLink className="quote-button" to={url + '/editar'}>
                    Editar presupuesto
                  </EstimateLink>
                </>
              )}
              {sent && canDecide && (
                <>
                  <button
                    type="button"
                    className="secondary quote-reject"
                    aria-haspopup="dialog"
                    onClick={() => setDialog('reject')}
                  >
                    Registrar rechazo
                  </button>
                  {version !== null && (
                    <EstimateLink
                      className="quote-button"
                      to={url + '/revisar'}
                    >
                      Emitir nueva versión
                    </EstimateLink>
                  )}
                </>
              )}
              {version !== null && (
                <EstimateLink className="quote-button" to={url + '/versiones'}>
                  Ver versiones
                </EstimateLink>
              )}
              {sourceWorkOrder && canReadOrders && (
                <Link
                  className="quote-button"
                  to={orderPath(sourceWorkOrder.id)}
                >
                  Volver a la {sourceWorkOrder.number}
                </Link>
              )}
            </div>
            {draft && canDecide && !estimate.items.length && (
              <p className="quote-muted">
                Agregá al menos un concepto para poder marcarlo como enviado.
              </p>
            )}
            {draft && canDecide && expired && (
              <p className="quote-muted">
                Actualizá la vigencia para poder emitir el presupuesto.
              </p>
            )}
          </section>
          <section className="quote-card quote-documents">
            <h2>PDF y envío</h2>
            <div className="quote-stack">
              <WhatsAppButton onClick={() => setDialog('whatsapp')} />
              <EstimateLink className="quote-button" to={url + '/pdf'}>
                Ver PDF
              </EstimateLink>
              <EstimatePdfDownload
                id={estimate.id}
                number={estimate.number}
                label={desktop ? undefined : 'Descargar'}
              />
            </div>
          </section>
          <ContactCard estimate={estimate} />
        </div>
      </div>
      {(dialog === 'send' || dialog === 'accept' || dialog === 'reject') && (
        <EstimateDecisionDialog
          decision={dialog}
          estimate={estimate}
          onSaved={saveDecision}
          onDismiss={() => setDialog(undefined)}
          onRefresh={onRefresh}
        />
      )}
      {dialog === 'convert' && canConvert && (
        <EstimateConversionDialog
          estimate={estimate}
          onCreated={linkOrder}
          onDismiss={() => setDialog(undefined)}
        />
      )}
      {sharing && (
        <EstimateWhatsAppDialog estimate={estimate} onDismiss={closeSharing} />
      )}
    </EstimateLayout>
  );
}

function ContactCard({ estimate }: Readonly<{ estimate: Estimate }>) {
  const recipient = estimateRecipient(estimate);
  const vehicle = estimateVehicle(estimate);
  const phone = estimatePhone(estimate);
  return (
    <section className="quote-card quote-contact">
      <h2>Contacto y vehículo</h2>
      <div className="quote-person">
        <span className="quote-avatar" aria-hidden="true">
          {initials(recipient)}
        </span>
        <div>
          <strong>{recipient}</strong>
          <small>
            {estimate.customer ? 'Cliente registrado' : 'Contacto sin ficha'}
            {' · '}
            {phone || 'Sin teléfono'}
          </small>
        </div>
      </div>
      {phone && whatsappNumber(phone) === null && (
        <p className="quote-phone-warning">
          <WarningAmberRounded aria-hidden="true" fontSize="small" />
          Revisá el número antes de enviar.
        </p>
      )}
      <div className="quote-vehicle">
        {vehicle ? (
          <>
            <VehiclePlate plate={vehicle.plate} />
            <div>
              <strong>{vehicle.name}</strong>
              {vehicle.year && <small>{vehicle.year}</small>}
            </div>
          </>
        ) : (
          <p className="quote-muted">Sin vehículo</p>
        )}
      </div>
    </section>
  );
}
