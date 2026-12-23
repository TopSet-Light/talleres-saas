import WhatsApp from '@mui/icons-material/WhatsApp';
import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { useMe } from '../../auth/providers/session';
import {
  getEstimatePdf,
  getEstimateVersionPdf,
  type Estimate,
} from '../api/estimates';
import {
  dateOnly,
  estimatePhone,
  estimateRecipient,
  pesos,
} from '../lib/format';
import { whatsappLink, whatsappNumber } from '../lib/whatsapp';
import { EstimatePdfDownload, pdfFilename } from './EstimateDocuments';
import { EstimateError } from './EstimateLayout';

function estimateMessage(estimate: Estimate, workshop: string) {
  const recipient = estimate.customer ?? estimate.contact;
  const name = recipient?.name?.trim().split(/\s+/)[0];
  return (
    (name ? 'Hola, ' + name + '.' : 'Hola.') +
    ' Te compartimos el presupuesto de ' +
    workshop +
    ' por ' +
    pesos(estimate.total) +
    '. Es válido hasta el ' +
    dateOnly(estimate.validUntil) +
    '.'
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
    <div className="quote-share">
      <button
        className="secondary"
        type="button"
        disabled={busy}
        onClick={() => void share()}
      >
        Compartir PDF y mensaje
      </button>
      <p className="field-hint">
        Elegí WhatsApp y el contacto en el menú de compartir de tu dispositivo.
      </p>
      {error && (
        <EstimateError title="No pudimos compartir el PDF." message={error} />
      )}
    </div>
  );
}

export function EstimateWhatsAppDialog({
  estimate,
  onDismiss,
}: Readonly<{ estimate: Estimate; onDismiss: () => void }>) {
  const me = useMe();
  const message = estimateMessage(estimate, me?.workshop.name ?? 'tu taller');
  const [phone, setPhone] = useState(() => estimatePhone(estimate));
  const number = whatsappNumber(phone);
  const version = estimate.version ?? undefined;

  return (
    <Modal
      title="Compartir por WhatsApp"
      eyebrow="Presupuestos"
      description={estimate.number + ' · ' + estimateRecipient(estimate)}
      busy={false}
      onDismiss={onDismiss}
    >
      <div className="quote-dialog-form">
        <div>
          <h3>Mensaje preparado</h3>
          <p className="quote-bubble">{message}</p>
        </div>
        <Field
          label="Teléfono"
          name="whatsappPhone"
          type="tel"
          value={phone}
          placeholder="Ej. 351 555 0123"
          hint="Con código de área. El cambio solo se usa para este envío."
          error={
            phone && !number
              ? 'Revisá el código de área y el número.'
              : undefined
          }
          onChange={(event) => setPhone(event.target.value)}
        />
        <div className="quote-file">
          <span>
            <strong>{pdfFilename(estimate.number, version)}</strong>
            <small>Descargalo y adjuntalo en el chat.</small>
          </span>
          <EstimatePdfDownload
            id={estimate.id}
            number={estimate.number}
            version={version}
            label="Descargar"
          />
        </div>
        {typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' && (
            <ShareEstimatePdf
              key={estimate.version}
              estimate={estimate}
              message={message}
            />
          )}
      </div>
      <div className="workspace-modal-actions">
        <button type="button" className="secondary" onClick={onDismiss}>
          Cancelar
        </button>
        {number ? (
          <a
            className="quote-strong"
            href={whatsappLink(number, message)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsApp aria-hidden="true" fontSize="small" />
            Abrir WhatsApp
          </a>
        ) : (
          <button type="button" disabled>
            Abrir WhatsApp
          </button>
        )}
      </div>
    </Modal>
  );
}
