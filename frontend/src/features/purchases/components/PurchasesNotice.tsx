import { Link } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { listPurchases } from '../api/purchases';
import { documentLabel } from '../lib/draft';
import { PurchaseIcon } from './PurchaseIcon';

const LIMIT = 20;

/** Facturas guardadas sin confirmar: su mercadería todavía no está en el stock. */
export function PurchasesNotice() {
  // Es un aviso secundario: si falla, el catálogo se sigue usando.
  const { result } = useQuery(listPurchases, `?status=DRAFT&limit=${LIMIT}`);
  if (result.status !== 'success' || !result.data.items.length) return null;
  const { items, nextCursor } = result.data;
  const [first] = items;
  const single = items.length === 1;
  return (
    <section className="purchase-notice" aria-label="Facturas para revisar">
      <PurchaseIcon name="document" size={26} />
      <div>
        <strong>
          {single
            ? `Factura de ${first.supplierName ?? 'proveedor sin completar'} para revisar`
            : `${nextCursor ? `Más de ${LIMIT}` : items.length} facturas para revisar`}
        </strong>
        <p>
          {single &&
            `${documentLabel(first)} · ${first.lineCount} ${first.lineCount === 1 ? 'renglón' : 'renglones'}. `}
          El stock se suma cuando confirmes.
        </p>
      </div>
      <Link
        className="purchase-button"
        to={
          single
            ? `/productos/facturas/${encodeURIComponent(first.id)}`
            : '/productos/facturas?estado=revisar'
        }
      >
        {single ? 'Revisar factura' : 'Ver facturas'}
      </Link>
    </section>
  );
}
