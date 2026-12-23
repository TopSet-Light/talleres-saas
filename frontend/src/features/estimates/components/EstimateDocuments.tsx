import WhatsApp from '@mui/icons-material/WhatsApp';
import { useState } from 'react';
import { toApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { getEstimatePdf, getEstimateVersionPdf } from '../api/estimates';
import { EstimateError } from './EstimateLayout';

export function pdfFilename(number: string, version?: number) {
  return (
    'presupuesto-' +
    number +
    (version === undefined ? '' : '-v' + version) +
    '.pdf'
  );
}

export function WhatsAppButton({ onClick }: Readonly<{ onClick: () => void }>) {
  return (
    <button
      type="button"
      className="secondary quote-whatsapp"
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <WhatsApp aria-hidden="true" fontSize="small" />
      Compartir por WhatsApp
    </button>
  );
}

export function EstimatePdfDownload({
  id,
  number,
  version,
  preview,
  label = 'Descargar PDF',
}: Readonly<{
  id: string;
  number: string;
  version?: number;
  preview?: Blob;
  /** Texto corto donde el botón comparte la fila. */
  label?: string;
}>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError('');
    setDownloaded(false);
    try {
      const pdf =
        preview ??
        (await (version === undefined
          ? getEstimatePdf(id)
          : getEstimateVersionPdf(id, version)));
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
    <div className="quote-download" aria-busy={busy}>
      <button
        type="button"
        className="secondary"
        aria-label={busy ? undefined : 'Descargar PDF'}
        disabled={busy}
        onClick={() => void download()}
      >
        {busy ? 'Descargando PDF…' : label}
      </button>
      {error && (
        <EstimateError
          title="No pudimos descargar el PDF."
          message={error}
          retry={() => void download()}
        />
      )}
      {downloaded && (
        <Alert tone="success">
          PDF preparado. Podés adjuntarlo en WhatsApp.
        </Alert>
      )}
    </div>
  );
}
