import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useLayoutEffect, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { getEstimatePdf, type Estimate } from '../api/estimates';
import {
  EstimatePdfDownload,
  WhatsAppButton,
} from '../components/EstimateDocuments';
import {
  EstimateLayout,
  EstimateLoadError,
  estimateUrl,
  useDesktop,
} from '../components/EstimateLayout';
import { EstimatePdfViewer } from '../components/EstimatePdfViewer';
import { EstimateWhatsAppDialog } from '../components/EstimateWhatsAppDialog';
import { estimateReference } from '../lib/format';

function PdfPreview({ pdf, number }: Readonly<{ pdf: Blob; number: string }>) {
  const desktop = useDesktop();
  const [documentUrl, setDocumentUrl] = useState<{ pdf: Blob; href: string }>();
  useLayoutEffect(() => {
    const href = URL.createObjectURL(pdf);
    setDocumentUrl({ pdf, href });
    return () => URL.revokeObjectURL(href);
  }, [pdf]);
  if (documentUrl?.pdf !== pdf) return null;
  if (!desktop)
    return (
      <EstimatePdfViewer pdf={pdf} href={documentUrl.href} number={number} />
    );

  return (
    <iframe
      className="quote-pdf-frame"
      title={'PDF del presupuesto ' + number}
      src={documentUrl.href + '#toolbar=0&navpanes=0&view=FitH'}
    />
  );
}

export function EstimatePdfPage({
  estimate,
}: Readonly<{ estimate: Estimate }>) {
  const desktop = useDesktop();
  const { result, retry } = useQuery(getEstimatePdf, estimate.id);
  const [sharing, setSharing] = useState(false);
  const actions = (
    <>
      <EstimatePdfDownload
        id={estimate.id}
        number={estimate.number}
        preview={result.status === 'success' ? result.data : undefined}
      />
      <WhatsAppButton onClick={() => setSharing(true)} />
    </>
  );
  return (
    <EstimateLayout
      title="Vista "
      accent="previa"
      eyebrow={
        estimate.version === null
          ? estimate.number + ' · Borrador'
          : estimateReference(estimate)
      }
      back={{ to: estimateUrl(estimate.id), label: 'Volver al presupuesto' }}
      actions={desktop && actions}
    >
      {result.status === 'loading' && (
        <RecordSkeleton label="Preparando vista previa…" variant="form" />
      )}
      {result.status === 'error' && (
        <EstimateLoadError
          title="No pudimos cargar la vista previa."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <div className="quote-pdf-sheet">
          <PdfPreview pdf={result.data} number={estimate.number} />
        </div>
      )}
      {!desktop && <div className="quote-stack">{actions}</div>}
      {sharing && (
        <EstimateWhatsAppDialog
          estimate={estimate}
          onDismiss={() => setSharing(false)}
        />
      )}
    </EstimateLayout>
  );
}
