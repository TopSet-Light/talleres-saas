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
        navigate(`/productos/ingresos/${encodeURIComponent(id)}`, {
          replace: true,
        })
      }
      onReload={() => navigate('/productos/ingresos', { replace: true })}
      onExit={() => navigate('/productos')}
    />
  );
}

export function PurchasePage() {
  const { id = '' } = useParams();
  // Otro ingreso es otra pantalla: no comparte borrador ni avisos.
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
        <BackButton to="/productos/ingresos" label="Volver a ingresos" />
        {result.status === 'loading' && <output>Cargando ingreso…</output>}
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
      onExit={() => navigate('/productos')}
    />
  );
}
