import { useLayoutEffect, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import { getWorkOrderPdf } from '../api/work-orders';

export function WorkOrderPdf({
  id,
  number,
  workshop,
  subtitle,
  reportedIssue,
}: Readonly<{
  id: string;
  number: string;
  workshop?: string;
  subtitle: string;
  reportedIssue: string;
}>) {
  const { result, retry } = useQuery(getWorkOrderPdf, id);

  return (
    <section className="work-order-panel work-order-edit-panel">
      <h2>{workshop ?? 'Orden de trabajo'}</h2>
      <p>
        <strong>{subtitle}</strong>
      </p>
      <p>{reportedIssue}</p>
      {result.status === 'loading' && <output>Preparando PDF…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar el PDF."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <PdfActions pdf={result.data} filename={`${number}.pdf`} />
      )}
    </section>
  );
}

export function PdfActions({
  pdf,
  filename,
}: Readonly<{ pdf: Blob; filename: string }>) {
  const [objectUrl, setObjectUrl] = useState<{ pdf: Blob; href: string }>();

  useLayoutEffect(() => {
    const href = URL.createObjectURL(pdf);
    setObjectUrl({ pdf, href });
    return () => URL.revokeObjectURL(href);
  }, [pdf]);

  if (objectUrl?.pdf !== pdf) return null;

  return (
    <div className="work-order-actions">
      <a
        href={objectUrl.href}
        className="button-link primary"
        target="_blank"
        rel="noopener noreferrer"
      >
        Abrir para imprimir
      </a>
      <a href={objectUrl.href} className="button-link" download={filename}>
        Descargar PDF
      </a>
    </div>
  );
}
