import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { deletePurchase } from '../api/purchases';
import {
  discardReading,
  getReading,
  photoUrl,
  retryReading,
  type Reading,
} from '../api/readings';
import { PhotoButton } from '../components/PhotoButton';
import { PhotoError } from '../components/PhotoError';
import { PurchaseHeading } from '../components/PurchaseHeading';
import { useInvoicePhoto, type PhotoState } from '../lib/useInvoicePhoto';
import { usePolling } from '../lib/usePolling';

const failures = {
  UNREADABLE: {
    title: 'No pudimos leer la foto',
    text: 'Probá con otra más derecha y con luz, o cargá los productos a mano.',
  },
  CREDIT_NOTE: {
    title: 'Es una nota de crédito',
    text: 'Una nota de crédito no trae productos para sumar. Elegí la foto de la factura o del remito.',
  },
  UNAVAILABLE: {
    title: 'La lectura no está disponible',
    text: 'El servicio no respondió. Tu foto quedó guardada: podés reintentar, o cargar los productos a mano.',
  },
};
const isReading = ({ status }: Reading) => status === 'PROCESSING';

export function ReadingPage() {
  const { id = '' } = useParams();
  // Otra foto es otra espera: no comparte avisos.
  return <Waiting key={id} id={id} />;
}

function Waiting({ id }: Readonly<{ id: string }>) {
  const navigate = useNavigate();
  const state = useLocation().state as PhotoState | null;
  const { data, error, refresh } = usePolling(getReading, id, isReading);
  const [failure, setFailure] = useState<string>();
  const [working, setWorking] = useState(false);
  const discard = () => discardReading(id).catch(() => undefined);
  const another = useInvoicePhoto({
    replaces: state?.replaces,
    // La foto que no sirvió no queda dando vueltas en los avisos.
    onStarted: (go) => void discard().then(go),
  });
  const busy = working || another.busy;
  const purchaseId = data?.purchaseId;
  const replaces = state?.replaces;

  // La foto se puede elegir desde el final de la revisión.
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, []);

  useEffect(() => {
    if (!purchaseId) return;
    // Si no se puede borrar, la carga anterior queda en el listado para revisar.
    if (replaces) void deletePurchase(replaces).catch(() => undefined);
    void navigate(`/productos/ingresos/${encodeURIComponent(purchaseId)}`, {
      replace: true,
    });
  }, [purchaseId, replaces, navigate]);

  async function byHand() {
    setWorking(true);
    await discard();
    void navigate('/productos/cargar', { replace: true });
  }
  async function retry() {
    setWorking(true);
    setFailure(undefined);
    try {
      await retryReading(id);
      refresh();
    } catch (cause) {
      setFailure(toApiError(cause).message);
    } finally {
      setWorking(false);
    }
  }

  const missing = error?.status === 404 || data?.status === 'DISCARDED';
  const failed =
    data?.status === 'FAILED' ? failures[data.failure ?? 'UNREADABLE'] : null;
  const manual = (className: string) => (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={byHand}
    >
      Cargar a mano
    </button>
  );

  return (
    <main className="purchase-page">
      <PurchaseHeading
        back={{ to: '/productos', label: 'Volver a productos' }}
        caption={null}
        title="Cargar"
        accent="productos"
      />
      {(failure ?? another.error) && (
        <Alert tone="error">
          {failure ?? (another.error && <PhotoError error={another.error} />)}
        </Alert>
      )}
      <section className="purchase-card purchase-reading">
        {missing ? (
          <>
            <div role="status">
              <strong>Esta foto ya no está</strong>
              <p>Se descartó o venció. Podés empezar otra carga.</p>
            </div>
            <div className="purchase-reading-actions">
              <Link className="purchase-strong" to="/productos">
                Volver a productos
              </Link>
            </div>
          </>
        ) : (
          <>
            <img src={photoUrl(id)} alt="Foto de la factura" />
            {!failed && (
              <span className="purchase-spinner" aria-hidden="true" />
            )}
            <div role="status">
              <strong>
                {failed ? failed.title : 'Estamos leyendo los productos'}
              </strong>
              <p>
                {failed
                  ? failed.text
                  : 'Puede tardar cerca de un minuto. Podés seguir trabajando: quedan en Productos para revisar.'}
              </p>
              {!failed && (state?.pages ?? 1) > 1 && (
                <p>
                  El PDF tiene {state?.pages} páginas: leemos la primera. Si hay
                  productos en las otras, agregalos al revisar.
                </p>
              )}
              {error && !failed && <p>No hay conexión. Seguimos intentando.</p>}
            </div>
            <div className="purchase-reading-actions">
              {!failed && (
                <Link className="purchase-strong" to="/productos">
                  Seguir trabajando
                </Link>
              )}
              {failed &&
                (data?.failure === 'UNAVAILABLE' ? (
                  <button
                    type="button"
                    className="purchase-strong"
                    disabled={busy}
                    onClick={retry}
                  >
                    Reintentar
                  </button>
                ) : (
                  <PhotoButton
                    label="Sacar otra"
                    className="purchase-strong"
                    busy={busy}
                    onChoose={another.choose}
                  />
                ))}
              {manual('purchase-button')}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
