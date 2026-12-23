import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useCallback } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { vehiclePlate } from '../../vehicles/lib/format';
import {
  getEstimateVersion,
  listEstimateVersions,
  type Estimate,
  type EstimateVersionSummary,
} from '../api/estimates';
import { EstimatePdfDownload } from '../components/EstimateDocuments';
import {
  EstimateLayout,
  EstimateLink,
  EstimateLoadError,
  estimateUrl,
  useDesktop,
} from '../components/EstimateLayout';
import { EstimateFacts } from '../components/EstimateOutcome';
import { EstimateQuote } from '../components/EstimateQuote';
import { dateOnly, estimateRecipient, localDate } from '../lib/format';

const formatTimestamp = (timestamp: string) => (
  <time dateTime={timestamp}>{dateOnly(localDate(new Date(timestamp)))}</time>
);

type VersionState = { current: boolean; accepted: boolean };

function VersionPills({ current, accepted }: Readonly<VersionState>) {
  return (
    <>
      {current && (
        <span className="quote-pill" data-status="SENT">
          Vigente
        </span>
      )}
      {accepted && (
        <span className="quote-pill" data-status="ACCEPTED">
          Aceptada
        </span>
      )}
    </>
  );
}

export function EstimateVersionsPage({
  estimate,
}: Readonly<{ estimate: Estimate }>) {
  const { version } = useParams();
  const desktop = useDesktop();
  const { result, retry } = useQuery(listEstimateVersions, estimate.id);
  const url = estimateUrl(estimate.id);
  const entries = result.status === 'success' ? result.data.items : [];
  const acceptedVersion =
    result.status === 'success' ? result.data.acceptedVersion : null;
  const currentVersion = entries[0]?.version;
  const selection = version === undefined ? currentVersion : Number(version);
  const selected = entries.find(
    (entry) =>
      entry.version === selection &&
      (version === undefined || String(entry.version) === version),
  );
  const stateOf = (entry: EstimateVersionSummary): VersionState => ({
    current: entry.version === currentVersion,
    accepted: entry.version === acceptedVersion,
  });
  const download = selected && (
    <EstimatePdfDownload
      key={selected.version}
      id={estimate.id}
      number={estimate.number}
      version={selected.version}
    />
  );

  return (
    <EstimateLayout
      title="Versiones"
      eyebrow={estimate.number + ' · ' + estimateRecipient(estimate)}
      back={{ to: url, label: 'Volver al presupuesto' }}
      actions={desktop && download}
    >
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando versiones…" variant="rows" />
      )}
      {result.status === 'error' && (
        <EstimateLoadError
          title="No pudimos cargar las versiones."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && entries.length === 0 && (
        <div className="quote-card quote-message">
          <strong>Todavía no hay versiones emitidas.</strong>
        </div>
      )}
      {entries.length > 0 && (
        <div className="quote-grid quote-versions">
          {selected ? (
            <VersionDetail
              id={estimate.id}
              version={selected.version}
              state={stateOf(selected)}
            >
              {!desktop && <div className="quote-stack">{download}</div>}
            </VersionDetail>
          ) : (
            <EstimateLoadError
              title="No encontramos esa versión."
              message="Elegí una de las versiones emitidas."
              retry={retry}
            />
          )}
          <section className="quote-card">
            <h2>Versiones emitidas</h2>
            <ul className="quote-version-list" aria-label="Versiones emitidas">
              {entries.map((entry) => (
                <li key={entry.version}>
                  <EstimateLink
                    to={url + '/versiones/' + entry.version}
                    aria-current={
                      selected?.version === entry.version ? 'true' : undefined
                    }
                  >
                    <span>
                      <strong>Versión {entry.version}</strong>
                      <small>
                        Emitida el {formatTimestamp(entry.issuedAt)}
                      </small>
                    </span>
                    <VersionPills {...stateOf(entry)} />
                  </EstimateLink>
                </li>
              ))}
            </ul>
            <p className="quote-muted">
              {acceptedVersion === null
                ? 'Cada versión conserva los importes y condiciones de su emisión.'
                : 'La versión aceptada conserva los importes y condiciones originales.'}
            </p>
          </section>
        </div>
      )}
    </EstimateLayout>
  );
}

function VersionDetail({
  id,
  version,
  state,
  children,
}: Readonly<{
  id: string;
  version: number;
  state: VersionState;
  children: React.ReactNode;
}>) {
  const read = useCallback(
    (key: string) => getEstimateVersion(id, Number(key)),
    [id],
  );
  const { result, retry } = useQuery(read, String(version));

  if (result.status === 'loading')
    return (
      <RecordSkeleton
        label={'Cargando versión ' + version + '…'}
        variant="compact"
      />
    );
  if (result.status === 'error') {
    return (
      <EstimateLoadError
        title={'No pudimos cargar la versión ' + version + '.'}
        message={result.message}
        retry={retry}
      />
    );
  }

  const { content, issuedBy, acceptedAt } = result.data;
  const vehicle = [
    content.vehicle,
    content.vehiclePlate && vehiclePlate(content.vehiclePlate),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section className="quote-card" aria-labelledby="estimate-version-title">
      <div className="quote-card-head">
        <h2 id="estimate-version-title">Versión {version}</h2>
        <div>
          <VersionPills {...state} />
        </div>
      </div>
      <EstimateFacts
        facts={[
          ['Destinatario', content.recipient.name],
          ...(vehicle ? ([['Vehículo', vehicle]] as const) : []),
          ['Vigencia', dateOnly(content.validUntil)],
          ...(issuedBy ? ([['Emitida por', issuedBy.name]] as const) : []),
          ...(acceptedAt
            ? ([['Aceptada el', formatTimestamp(acceptedAt)]] as const)
            : []),
        ]}
      />
      <EstimateQuote
        {...content}
        discountAmount={content.discount?.amount ?? '0.00'}
        terms={content.terms ?? 'Sin condiciones registradas.'}
      />
      {children}
    </section>
  );
}
