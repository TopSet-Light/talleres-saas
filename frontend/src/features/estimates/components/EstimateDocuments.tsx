import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { useMe } from '../../auth/providers/session';
import {
  getEstimatePdf,
  getEstimateVersionPdf,
  type Estimate,
} from '../api/estimates';
import { dateOnly, pesos, vehicleLabel } from '../lib/format';
import { whatsappLink, whatsappNumber } from '../lib/whatsapp';
import {
  EstimateError,
  EstimateLayout,
  EstimateTotals,
  estimateUrl,
} from './EstimateLayout';

export function estimateRecipient(estimate: Estimate) {
  return (
    estimate.customer?.name ??
    estimate.contact?.name ??
    estimate.customer?.phone ??
    'Contacto sin nombre'
  );
}

export function estimateVehicle(estimate: Estimate) {
  return estimate.vehicle
    ? vehicleLabel(estimate.vehicle)
    : estimate.vehicleDescription;
}

function estimateWhatsapp(estimate: Estimate, workshop: string) {
  const recipient = estimate.customer ?? estimate.contact;
  const name = recipient?.name?.trim().split(/\s+/)[0];
  const greeting = name ? 'Hola, ' + name + '.' : 'Hola.';
  return {
    phone: whatsappNumber(recipient?.phone),
    message:
      greeting +
      ' Te compartimos el presupuesto ' +
      estimate.number +
      ' de ' +
      workshop +
      ' por ' +
      pesos(estimate.total) +
      '. Es válido hasta el ' +
      dateOnly(estimate.validUntil) +
      '.',
  };
}

function pdfFilename(number: string, version?: number) {
  return (
    'presupuesto-' +
    number +
    (version === undefined ? '' : '-v' + version) +
    '.pdf'
  );
}

export function EstimatePdfDownload({
  id,
  number,
  version,
}: Readonly<{ id: string; number: string; version?: number }>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError('');
    setDownloaded(false);
    try {
      const pdf = await (version === undefined
        ? getEstimatePdf(id)
        : getEstimateVersionPdf(id, version));
      const href = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      link.href = href;
      link.download = pdfFilename(number, version);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
      setDownloaded(true);
    } catch (reason) {
      setError(toApiError(reason).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="estimate-download" aria-busy={busy}>
      <button type="button" disabled={busy} onClick={() => void download()}>
        {busy ? 'Descargando PDF…' : 'Descargar PDF'}
      </button>
      {error && (
        <EstimateError
          title="No pudimos descargar el PDF."
          message={error}
          retry={() => void download()}
        />
      )}
      {downloaded && (
        <output>
          {version === undefined
            ? 'PDF preparado. Podés adjuntarlo en WhatsApp.'
            : 'PDF de la versión preparado.'}
        </output>
      )}
    </div>
  );
}

export function EstimateConcepts({
  estimate,
}: Readonly<{ estimate: Estimate }>) {
  if (!estimate.items.length)
    return <p className="estimate-muted">Todavía no hay conceptos.</p>;
  return (
    <dl className="estimate-amounts">
      {estimate.items.map((item) => (
        <div key={item.id}>
          <dt>{item.description}</dt>
          <dd>{pesos(item.amount)}</dd>
        </div>
      ))}
    </dl>
  );
}

function PdfFrame({ pdf, number }: Readonly<{ pdf: Blob; number: string }>) {
  const [documentUrl, setDocumentUrl] = useState<{ pdf: Blob; href: string }>();
  useLayoutEffect(() => {
    const href = URL.createObjectURL(pdf);
    setDocumentUrl({ pdf, href });
    return () => URL.revokeObjectURL(href);
  }, [pdf]);
  if (documentUrl?.pdf !== pdf) return null;

  return (
    <iframe
      className="estimate-pdf-frame"
      title={'PDF del presupuesto ' + number}
      src={documentUrl.href + '#toolbar=0&navpanes=0&view=FitH'}
    />
  );
}

export function EstimatePdfPage({
  estimate,
}: Readonly<{ estimate: Estimate }>) {
  const { result, retry } = useQuery(getEstimatePdf, estimate.id);
  const me = useMe();
  const detailUrl = estimateUrl(estimate.id);
  const version = estimate.version ? 'Versión ' + estimate.version : 'Borrador';
  return (
    <EstimateLayout
      title="Presupuesto comercial"
      section="Documentos / Vista previa"
      subtitle={'Vista previa · ' + estimate.number + ' · ' + version}
      back={{ to: detailUrl, label: 'Presupuesto' }}
    >
      <div className="estimate-grid">
        <div className="estimate-pdf-sheet estimate-desktop">
          {result.status === 'loading' && (
            <output>Preparando vista previa…</output>
          )}
          {result.status === 'error' && (
            <EstimateError
              title="No pudimos cargar la vista previa."
              message={result.message}
              retry={retry}
            />
          )}
          {result.status === 'success' && (
            <PdfFrame pdf={result.data} number={estimate.number} />
          )}
        </div>
        <div className="estimate-panel estimate-mobile">
          <p className="estimate-card-label">{me?.workshop.name}</p>
          <h2>{estimateRecipient(estimate)}</h2>
          <p className="estimate-muted">
            {[
              estimateVehicle(estimate),
              'Válido hasta el ' + dateOnly(estimate.validUntil),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <EstimateConcepts estimate={estimate} />
          <EstimateTotals
            subtotal={estimate.subtotal}
            discount={estimate.discountAmount}
            total={estimate.total}
          />
        </div>
        <div className="estimate-panel estimate-pdf-share">
          <Link to={detailUrl + '/whatsapp'} className="button-link primary">
            Compartir por WhatsApp
          </Link>
          <EstimatePdfDownload id={estimate.id} number={estimate.number} />
          <Link to={detailUrl} className="button-link estimate-desktop">
            Volver al presupuesto
          </Link>
        </div>
      </div>
    </EstimateLayout>
  );
}

function ShareEstimatePdf({
  estimate,
  message,
}: Readonly<{ estimate: Estimate; message: string }>) {
  const { id, number, version } = estimate;
  const readPdf = useCallback(
    (key: string) =>
      version === null
        ? getEstimatePdf(key)
        : getEstimateVersionPdf(key, version),
    [version],
  );
  const { result, retry } = useQuery(readPdf, id);
  const pdf = result.status === 'success' ? result.data : undefined;
  const file = useMemo(
    () =>
      pdf &&
      new File([pdf], pdfFilename(number, version ?? undefined), {
        type: 'application/pdf',
      }),
    [number, pdf, version],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const shareData = file ? { files: [file], text: message } : undefined;
  const canShare = shareData && navigator.canShare(shareData);

  async function share() {
    if (!shareData || busy) return;
    setBusy(true);
    setError('');
    try {
      await navigator.share(shareData);
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
        setError(
          'Podés reintentar o descargar el PDF para adjuntarlo en WhatsApp.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  if (result.status === 'loading') return <output>Preparando PDF…</output>;
  if (result.status === 'error')
    return (
      <EstimateError
        title="No pudimos preparar el PDF."
        message={result.message}
        retry={retry}
      />
    );
  if (!canShare) return null;

  return (
    <div className="estimate-download">
      <p className="estimate-muted">
        Elegí WhatsApp y el contacto en el menú de compartir de tu dispositivo.
      </p>
      <button
        className="primary"
        type="button"
        disabled={busy}
        onClick={() => void share()}
      >
        Compartir PDF y mensaje
      </button>
      {error && (
        <EstimateError title="No pudimos compartir el PDF." message={error} />
      )}
    </div>
  );
}

export function EstimateWhatsAppPage({
  estimate,
}: Readonly<{ estimate: Estimate }>) {
  const me = useMe();
  const { phone, message } = estimateWhatsapp(
    estimate,
    me?.workshop.name ?? 'tu taller',
  );
  const [temporaryNumber, setTemporaryNumber] = useState('');
  const number = phone ?? whatsappNumber(temporaryNumber);
  const detailUrl = estimateUrl(estimate.id);

  return (
    <EstimateLayout
      title="Compartir por WhatsApp"
      section="Cotizaciones / Envío"
      subtitle={estimate.number + ' · ' + estimateRecipient(estimate)}
      back={{ to: detailUrl, label: 'Presupuesto' }}
    >
      <div className="estimate-grid">
        <section className="estimate-panel estimate-whatsapp">
          <div className="estimate-message-card">
            <h2>Mensaje preparado</h2>
            <p className="estimate-message">{message}</p>
          </div>
          {typeof navigator.share === 'function' &&
            typeof navigator.canShare === 'function' && (
              <ShareEstimatePdf
                key={estimate.version}
                estimate={estimate}
                message={message}
              />
            )}
          {!phone && (
            <Field
              label="Teléfono para WhatsApp"
              name="whatsappPhone"
              type="tel"
              value={temporaryNumber}
              placeholder="Ej. +54 9 351 555 0123"
              hint="Ingresá un número válido para abrir el chat directo."
              error={
                temporaryNumber && !number
                  ? 'Revisá el código de área y el número.'
                  : undefined
              }
              onChange={(event) => setTemporaryNumber(event.target.value)}
            />
          )}
          <Alert tone="info">
            <strong>Envío desde el chat directo</strong>
            <p>Descargá el PDF y adjuntalo al mensaje en WhatsApp.</p>
          </Alert>
          <EstimatePdfDownload
            id={estimate.id}
            number={estimate.number}
            version={estimate.version ?? undefined}
          />
          <div className="estimate-actions">
            {number && (
              <a
                className="button-link"
                href={whatsappLink(number, message)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Abrir WhatsApp
              </a>
            )}
            <Link className="button-link" to={detailUrl + '/pdf'}>
              Ver PDF
            </Link>
            <Link className="button-link" to={detailUrl}>
              Volver al presupuesto
            </Link>
          </div>
        </section>
      </div>
    </EstimateLayout>
  );
}
