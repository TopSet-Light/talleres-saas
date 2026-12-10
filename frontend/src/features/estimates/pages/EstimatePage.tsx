import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { useMe } from '../../auth/providers/session';
import { getEstimate, sendEstimate, type Estimate } from '../api/estimates';
import {
  EstimateConcepts,
  EstimatePdfDownload,
  EstimatePdfPage,
  estimateRecipient,
  estimateVehicle,
  EstimateWhatsAppPage,
  estimateWhatsapp,
} from '../components/EstimateDocuments';
import {
  EstimateError,
  EstimateLayout,
  EstimateStatusBadge,
  EstimateTotals,
  estimateUrl,
} from '../components/EstimateLayout';
import { dateOnly, localDate } from '../lib/format';
import { whatsappLink } from '../lib/whatsapp';
import { EstimateEditorPage } from './EstimateEditorPage';

type View = 'detail' | 'edit' | 'pdf' | 'whatsapp';

export function EstimatePage({ view = 'detail' }: Readonly<{ view?: View }>) {
  const { id = '' } = useParams();
  const { state } = useLocation();
  const { result, retry } = useQuery(getEstimate, id);

  if (result.status !== 'success') {
    return (
      <EstimateLayout title="Presupuesto" section="Cotizaciones / Detalle">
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
  if (view === 'edit' && estimate.status === 'DRAFT') {
    return <EstimateEditorPage key={id} initial={estimate} />;
  }
  if (view === 'pdf') return <EstimatePdfPage key={id} estimate={estimate} />;
  if (view === 'whatsapp')
    return <EstimateWhatsAppPage key={id} estimate={estimate} />;
  return (
    <EstimateDetails
      key={id}
      initial={estimate}
      justSaved={state?.savedEstimateId === id}
      readOnlyEdit={view === 'edit'}
    />
  );
}

function EstimateDetails({
  initial,
  justSaved,
  readOnlyEdit,
}: Readonly<{ initial: Estimate; justSaved: boolean; readOnlyEdit: boolean }>) {
  const me = useMe();
  const [estimate, setEstimate] = useState(initial);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const url = estimateUrl(estimate.id);
  const recipient = estimateRecipient(estimate);
  const vehicle = estimateVehicle(estimate);
  const draft = estimate.status === 'DRAFT';
  const { phone, message } = estimateWhatsapp(
    estimate,
    me?.workshop.name ?? 'tu taller',
  );
  const issued = estimate.sentAt
    ? 'Emitido ' + dateOnly(localDate(new Date(estimate.sentAt)))
    : null;
  const validity = 'Vence el ' + dateOnly(estimate.validUntil);

  async function markSent() {
    if (sending) return;
    setSending(true);
    setError('');
    try {
      setEstimate(await sendEstimate(estimate.id));
      setSent(true);
    } catch (reason) {
      setError(toApiError(reason).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <EstimateLayout
      title={estimate.number}
      desktopTitle={estimate.number + ' · ' + recipient}
      section="Cotizaciones / Detalle"
      subtitle={[recipient, vehicle].filter(Boolean).join(' · ')}
      desktopSubtitle={[vehicle, issued, validity].filter(Boolean).join(' · ')}
      actions={
        <Link
          className="button-link primary estimate-desktop"
          to={url + '/pdf'}
        >
          Ver PDF
        </Link>
      }
    >
      {justSaved && !sent && (
        <Alert tone="success">Presupuesto guardado.</Alert>
      )}
      {sent && <Alert tone="success">Presupuesto marcado como enviado.</Alert>}
      {readOnlyEdit && (
        <Alert tone="info">
          La edición está disponible para presupuestos en borrador.
        </Alert>
      )}
      <div className="estimate-grid">
        <section className="estimate-panel">
          <h2 className="estimate-desktop">Cotización comercial</h2>
          <div className="estimate-detail-status">
            <EstimateStatusBadge status={estimate.status} />
            {estimate.version && (
              <strong className="estimate-mobile">
                Versión {estimate.version}
              </strong>
            )}
            <p className="estimate-muted estimate-mobile">{validity}</p>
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
        <div className="estimate-stack">
          <Link
            className="button-link primary estimate-mobile"
            to={url + '/pdf'}
          >
            Ver PDF y compartir
          </Link>
          <section className="estimate-panel">
            <h2>Seguimiento</h2>
            {estimate.version && (
              <strong className="estimate-desktop">
                Versión {estimate.version}
              </strong>
            )}
            <p className="estimate-muted">
              {estimate.customer ? 'Cliente registrado' : 'Contacto sin ficha'}
            </p>
            {estimate.sourceWorkOrder && (
              <Link to={'/ordenes/' + estimate.sourceWorkOrder.id}>
                Orden de origen {estimate.sourceWorkOrder.number}
              </Link>
            )}
            {draft && (
              <div className="estimate-actions">
                <Link className="button-link" to={url + '/editar'}>
                  Editar presupuesto
                </Link>
                <button
                  type="button"
                  disabled={sending || !estimate.items.length}
                  onClick={() => void markSent()}
                >
                  {sending ? 'Marcando como enviado…' : 'Marcar como enviado'}
                </button>
              </div>
            )}
            {draft && !estimate.items.length && (
              <p className="estimate-muted">
                Agregá al menos un concepto para poder marcarlo como enviado.
              </p>
            )}
            {error && (
              <EstimateError
                title="No pudimos marcarlo como enviado."
                message={error}
              />
            )}
            <EstimatePdfDownload id={estimate.id} number={estimate.number} />
            {phone ? (
              <a
                className="button-link"
                href={whatsappLink(phone, message)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Compartir por WhatsApp
              </a>
            ) : (
              <p className="estimate-muted">
                Falta un número válido. Ingresalo con código de área en el
                mensaje de WhatsApp.
              </p>
            )}
            <Link to={url + '/whatsapp'}>
              {phone
                ? 'Ver mensaje de WhatsApp'
                : 'Ingresar número para WhatsApp'}
            </Link>
            <p className="estimate-muted">
              Adjuntá el PDF manualmente desde el chat.
            </p>
          </section>
        </div>
      </div>
    </EstimateLayout>
  );
}
