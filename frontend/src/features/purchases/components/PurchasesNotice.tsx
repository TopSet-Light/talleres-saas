import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { listPurchases } from '../api/purchases';
import { listReadings, type Reading } from '../api/readings';
import { productCount } from '../lib/draft';
import { usePolling } from '../lib/usePolling';
import { PurchaseIcon } from './PurchaseIcon';

const LIMIT = 20;

const isAnyReading = (readings: Reading[]) =>
  readings.some(({ status }) => status === 'PROCESSING');

/** Fotos que se están leyendo o fallaron, y cargas que esperan revisión. */
export function PurchasesNotice() {
  const { data = [] } = usePolling(listReadings, '', isAnyReading);
  const reading = data.filter(({ status }) => status === 'PROCESSING');
  const [target] = reading.length ? reading : data;
  return (
    <>
      {target && (
        <section className="purchase-notice" aria-label="Fotos de facturas">
          {reading.length ? (
            <span className="purchase-spinner" aria-hidden="true" />
          ) : (
            <PurchaseIcon name="camera" size={26} />
          )}
          <div role="status">
            <strong>
              {reading.length
                ? 'Estamos leyendo una factura'
                : 'No pudimos leer una factura'}
            </strong>
            <p>
              {reading.length
                ? 'Cuando termine, los productos aparecen acá para revisar.'
                : 'Entrá para probar de nuevo o cargarla a mano.'}
            </p>
          </div>
          <Link
            className="purchase-button"
            aria-label="Ver la foto"
            to={`/productos/cargar/foto/${encodeURIComponent(target.id)}`}
          >
            <span className="purchase-desktop">Ver</span>
            <span className="purchase-mobile">
              <PurchaseIcon name="next" />
            </span>
          </Link>
        </section>
      )}
      {/* Al terminar una lectura hay una carga más para revisar. */}
      <DraftsNotice key={reading.length} />
    </>
  );
}

/** Cargas guardadas sin confirmar: esos productos todavía no están en el stock. */
function DraftsNotice() {
  // Es un aviso secundario: si falla, el catálogo se sigue usando.
  const { result } = useQuery(listPurchases, `?status=DRAFT&limit=${LIMIT}`);
  if (result.status !== 'success' || !result.data.items.length) return null;
  const { items, nextCursor } = result.data;
  const [first] = items;
  const single = items.length === 1;
  return (
    <section className="purchase-notice" aria-label="Cargas sin confirmar">
      <PurchaseIcon name="document" size={26} />
      <div>
        <strong>
          {single
            ? `Tenés ${productCount(first.productCount)} para revisar`
            : `Tenés ${nextCursor ? `más de ${LIMIT}` : items.length} cargas para revisar`}
        </strong>
        <p>
          {single &&
            first.supplierName &&
            `De la factura de ${first.supplierName}. `}
          El stock se suma cuando confirmes.
        </p>
      </div>
      <Link
        className="purchase-button"
        aria-label={single ? 'Revisar productos' : 'Ver cargas'}
        to={
          single
            ? `/productos/ingresos/${encodeURIComponent(first.id)}`
            : '/productos/ingresos?estado=revisar'
        }
      >
        <span className="purchase-desktop">
          {single ? 'Revisar productos' : 'Ver cargas'}
        </span>
        <span className="purchase-mobile">
          <PurchaseIcon name="next" />
        </span>
      </Link>
    </section>
  );
}
