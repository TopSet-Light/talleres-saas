import { useCallback } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import {
  getEstimateVersion,
  listEstimateVersions,
  type Estimate,
} from '../api/estimates';
import {
  estimateRecipient,
  EstimatePdfDownload,
} from '../components/EstimateDocuments';
import {
  EstimateError,
  EstimateLayout,
  EstimateLink,
  EstimateTotals,
  estimateUrl,
} from '../components/EstimateLayout';
import { dateOnly, estimateItemTypes, localDate, pesos } from '../lib/format';

const formatTimestamp = (timestamp: string) =>
  dateOnly(localDate(new Date(timestamp)));

export function EstimateVersionsPage({
  estimate,
}: Readonly<{ estimate: Estimate }>) {
  const { version } = useParams();
  const { result, retry } = useQuery(listEstimateVersions, estimate.id);
  const url = estimateUrl(estimate.id);
  const entries = result.status === 'success' ? result.data.items : [];
  const currentVersion = entries[0]?.version;
  const selection = version === undefined ? currentVersion : Number(version);
  const selected = entries.find(
    (entry) =>
      entry.version === selection &&
      (version === undefined || String(entry.version) === version),
  );
  const acceptedVersion =
    result.status === 'success' ? result.data.acceptedVersion : null;

  return (
    <EstimateLayout
      title="Versiones del presupuesto"
      section="Cotizaciones / Versiones"
      subtitle={estimate.number + ' · ' + estimateRecipient(estimate)}
      back={{ to: url, label: 'Volver al presupuesto' }}
    >
      <div className="estimate-grid">
        <section className="estimate-panel estimate-versions">
          <h2 className="estimate-desktop">Detalle</h2>
          {result.status === 'loading' && <output>Cargando versiones…</output>}
          {result.status === 'error' && (
            <EstimateError
              title="No pudimos cargar las versiones."
              message={result.message}
              retry={retry}
            />
          )}
          {result.status === 'success' && entries.length === 0 && (
            <p>Todavía no hay versiones emitidas.</p>
          )}
          {entries.length > 0 && (
            <>
              <Alert tone="info">
                <strong>Versiones del presupuesto</strong>
                <p>
                  {acceptedVersion === null
                    ? 'Cada versión conserva los importes y condiciones de su emisión.'
                    : 'La versión aceptada conserva los importes y condiciones originales.'}
                </p>
              </Alert>
              <ul
                className="estimate-version-list"
                aria-label="Versiones emitidas"
              >
                {entries.map((entry) => (
                  <li key={entry.version}>
                    <EstimateLink
                      className="estimate-version-link"
                      to={url + '/versiones/' + entry.version}
                      aria-current={
                        selected?.version === entry.version ? 'true' : undefined
                      }
                    >
                      <strong>Versión {entry.version}</strong>
                      {currentVersion === entry.version && (
                        <span className="estimate-badge">Vigente</span>
                      )}
                      {acceptedVersion === entry.version && (
                        <span className="estimate-badge" data-status="ACCEPTED">
                          Aceptada
                        </span>
                      )}
                      <span className="estimate-muted">
                        Emitida el{' '}
                        <time dateTime={entry.issuedAt}>
                          {formatTimestamp(entry.issuedAt)}
                        </time>
                      </span>
                    </EstimateLink>
                  </li>
                ))}
              </ul>
              {selected ? (
                <VersionDetail id={estimate.id} version={selected.version} />
              ) : (
                <EstimateError
                  title="No encontramos esa versión."
                  message="Elegí una de las versiones emitidas."
                  retry={retry}
                />
              )}
            </>
          )}
        </section>
      </div>
    </EstimateLayout>
  );
}

function VersionDetail({
  id,
  version,
}: Readonly<{ id: string; version: number }>) {
  const read = useCallback(
    (key: string) => getEstimateVersion(id, Number(key)),
    [id],
  );
  const { result, retry } = useQuery(read, String(version));

  if (result.status === 'loading')
    return <output>Cargando versión {version}…</output>;
  if (result.status === 'error') {
    return (
      <EstimateError
        title={'No pudimos cargar la versión ' + version + '.'}
        message={result.message}
        retry={retry}
      />
    );
  }

  const { content, issuedBy, acceptedAt } = result.data;
  return (
    <section
      className="estimate-version-detail"
      aria-labelledby="estimate-version-title"
    >
      <h2 id="estimate-version-title">Detalle de la versión {version}</h2>
      <dl className="estimate-version-facts">
        <div>
          <dt>Destinatario</dt>
          <dd>{content.recipient.name}</dd>
        </div>
        {content.vehicle && (
          <div>
            <dt>Vehículo</dt>
            <dd>{content.vehicle}</dd>
          </div>
        )}
        {content.vehiclePlate && (
          <div>
            <dt>Patente</dt>
            <dd>{content.vehiclePlate}</dd>
          </div>
        )}
        <div>
          <dt>Total al emitir</dt>
          <dd>{pesos(content.total)}</dd>
        </div>
        <div>
          <dt>Fecha de emisión</dt>
          <dd>
            <time dateTime={content.issuedAt}>
              {formatTimestamp(content.issuedAt)}
            </time>
          </dd>
        </div>
        <div>
          <dt>Vigencia original</dt>
          <dd>
            <time dateTime={content.validUntil}>
              {dateOnly(content.validUntil)}
            </time>
          </dd>
        </div>
        {acceptedAt && (
          <div>
            <dt>Fecha de aceptación</dt>
            <dd>
              <time dateTime={acceptedAt}>{formatTimestamp(acceptedAt)}</time>
            </dd>
          </div>
        )}
        {issuedBy && (
          <div>
            <dt>Emitida por</dt>
            <dd>{issuedBy.name}</dd>
          </div>
        )}
      </dl>
      <h3>Conceptos</h3>
      <dl className="estimate-amounts estimate-version-items">
        {content.items.map((item, index) => (
          <div key={index}>
            <dt>
              <strong>{item.description}</strong>
              <small>
                {[estimateItemTypes[item.type], item.code]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              <small>
                {item.quantity.replace('.', ',')} × {pesos(item.unitPrice)}
              </small>
            </dt>
            <dd>{pesos(item.amount)}</dd>
          </div>
        ))}
      </dl>
      <EstimateTotals
        subtotal={content.subtotal}
        discount={content.discount?.amount ?? '0.00'}
        discountLabel={
          content.discount?.type === 'PERCENT'
            ? `Descuento (${content.discount.value.replace(/\.00$/, '').replace('.', ',')} %)`
            : undefined
        }
        total={content.total}
      />
      <div>
        <h3>Condiciones</h3>
        <p className="estimate-multiline">
          {content.terms ?? 'Sin condiciones registradas.'}
        </p>
      </div>
      {content.notes && (
        <div>
          <h3>Observaciones</h3>
          <p className="estimate-multiline">{content.notes}</p>
        </div>
      )}
      <EstimatePdfDownload
        key={version}
        id={id}
        number={content.number}
        version={version}
      />
    </section>
  );
}
