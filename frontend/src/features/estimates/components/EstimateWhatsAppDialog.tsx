import WhatsApp from '@mui/icons-material/WhatsApp';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { Field } from '../../../shared/ui/Field';
import { Alert } from '../../../shared/ui/Alert';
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
import { EstimateError, useDesktop } from './EstimateLayout';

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

function useShareEstimatePdf(
  estimate: Estimate,
  message: string,
  enabled: boolean,
) {
  const { id, number, version } = estimate;
  const readPdf = useCallback(
    () =>
      version === null
        ? getEstimatePdf(id)
        : getEstimateVersionPdf(id, version),
    [id, version],
  );
  const { result, retry } = useQuery(
    readPdf,
    enabled ? `${id}/${version ?? 'draft'}` : null,
  );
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
  const canShare = Boolean(
    enabled && shareData && navigator.canShare(shareData),
  );

  async function share() {
    if (!canShare || !shareData || busy) return;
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

  return { result, retry, canShare, share, busy, error };
}

export function EstimateWhatsAppDialog({
  estimate,
  onDismiss,
}: Readonly<{ estimate: Estimate; onDismiss: () => void }>) {
  const me = useMe();
  const desktop = useDesktop();
  const message = estimateMessage(estimate, me?.workshop.name ?? 'tu taller');
  const [phone, setPhone] = useState(() => estimatePhone(estimate));
  const number = whatsappNumber(phone);
  const version = estimate.version ?? undefined;
  const shareSupported =
    !desktop &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function';
  const sharing = useShareEstimatePdf(estimate, message, shareSupported);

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
        {desktop && (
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
        )}
        <div className="quote-file">
          <span>
            <strong>{pdfFilename(estimate.number, version)}</strong>
          </span>
          <EstimatePdfDownload
            id={estimate.id}
            number={estimate.number}
            version={version}
            label="Descargar"
          />
        </div>
        {desktop && (
          <Alert tone="info">
            <div className="workspace-modal-info">
              <InfoOutlined fontSize="small" aria-hidden="true" />
              <span>
                Para compartir el presupuesto por WhatsApp, primero descargá el
                PDF y después adjuntalo manualmente al chat.
              </span>
            </div>
          </Alert>
        )}
        {!desktop && (
          <>
            {shareSupported && sharing.result.status === 'loading' && (
              <output>Preparando PDF…</output>
            )}
            {shareSupported && sharing.result.status === 'error' && (
              <EstimateError
                title="No pudimos preparar el PDF."
                message={sharing.result.message}
                retry={sharing.retry}
              />
            )}
            {sharing.canShare && (
              <p className="field-hint">
                Elegí WhatsApp y el contacto en el menú de compartir de tu
                dispositivo.
              </p>
            )}
            {(!shareSupported ||
              (sharing.result.status === 'success' && !sharing.canShare)) && (
              <p className="field-hint">
                Descargá el PDF para enviarlo manualmente si tu dispositivo no
                permite compartir archivos.
              </p>
            )}
            {sharing.error && (
              <EstimateError
                title="No pudimos compartir el PDF."
                message={sharing.error}
              />
            )}
          </>
        )}
      </div>
      <div className="workspace-modal-actions workspace-modal-actions-primary-first">
        {!desktop ? (
          <button
            type="button"
            className="quote-strong"
            disabled={!sharing.canShare || sharing.busy}
            onClick={() => void sharing.share()}
          >
            Compartir PDF y mensaje
          </button>
        ) : number ? (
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
        <button type="button" className="secondary" onClick={onDismiss}>
          Cancelar
        </button>
      </div>
    </Modal>
  );
}
