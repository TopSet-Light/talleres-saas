import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { BackButton } from '../../../shared/ui/BackButton';
import { ProductQueryError } from '../../products/components/StockBadge';
import { getPurchase, type Purchase } from '../api/purchases';
import { PurchaseDetail } from '../components/PurchaseDetail';
import { PurchaseEditor } from '../components/PurchaseEditor';

export function NewPurchasePage() {
  const navigate = useNavigate();
  return (
    <PurchaseEditor
      onSaved={({ id }) =>
        navigate(`/productos/facturas/${encodeURIComponent(id)}`, {
          replace: true,
        })
      }
      onReload={() => navigate('/productos/facturas', { replace: true })}
      onExit={() => navigate('/productos/facturas')}
    />
  );
}

export function PurchasePage() {
  const { id = '' } = useParams();
  // Otra compra es otra pantalla: no comparte borrador ni avisos.
  return <LoadedPurchase key={id} id={id} />;
}

function LoadedPurchase({ id }: Readonly<{ id: string }>) {
  const navigate = useNavigate();
  const { result, retry } = useQuery(getPurchase, id);
  const [changed, setChanged] = useState<Purchase>();
  const purchase =
    changed ?? (result.status === 'success' ? result.data : undefined);
  if (!purchase)
    return (
      <main className="purchase-page">
        <BackButton to="/productos/facturas" label="Volver a facturas" />
        {result.status === 'loading' && <output>Cargando factura…</output>}
        {result.status === 'error' && (
          <ProductQueryError message={result.message} retry={retry} />
        )}
      </main>
    );
  if (purchase.status !== 'DRAFT')
    return <PurchaseDetail purchase={purchase} onVoided={setChanged} />;
  return (
    <PurchaseEditor
      purchase={purchase}
      onSaved={setChanged}
      onReload={retry}
      onExit={() => navigate('/productos/facturas')}
    />
  );
}
