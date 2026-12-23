import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { listPurchases } from '../api/purchases';
import { productCount } from '../lib/draft';
import { PurchaseIcon } from './PurchaseIcon';

const LIMIT = 20;

/** Cargas guardadas sin confirmar: esos productos todavía no están en el stock. */
export function PurchasesNotice() {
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
