import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { dateOnly, localDate, pesos } from '../../estimates/lib/format';
import { ProductQueryError } from '../../products/components/StockBadge';
import {
  listPurchases,
  type PurchaseStatus,
  type PurchaseSummary,
} from '../api/purchases';
import {
  PurchaseHeading,
  PurchaseStatusPill,
} from '../components/PurchaseHeading';
import { PurchaseIcon } from '../components/PurchaseIcon';
import { documentLabel } from '../lib/draft';

const filters: ReadonlyArray<readonly [string, string, PurchaseStatus?]> = [
  ['', 'Todas'],
  ['revisar', 'Para revisar', 'DRAFT'],
  ['ingresadas', 'Ingresadas', 'CONFIRMED'],
  ['anuladas', 'Anuladas', 'VOIDED'],
];
const empty: Record<string, string> = {
  '': 'Todavía no cargaste facturas.',
  revisar: 'No hay facturas para revisar.',
  ingresadas: 'No hay facturas ingresadas.',
  anuladas: 'No hay facturas anuladas.',
};

const purchasePath = ({ id }: PurchaseSummary) =>
  `/productos/facturas/${encodeURIComponent(id)}`;
const purchaseDate = (purchase: PurchaseSummary) =>
  dateOnly(purchase.issuedOn ?? localDate(new Date(purchase.createdAt)));

export function PurchasesPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('estado') ?? '';
  const [filter, , status] =
    filters.find(([value]) => value === requested) ?? filters[0];
  return (
    <main className="purchase-page">
      <PurchaseHeading
        back={{ to: '/productos', label: 'Volver a productos' }}
        caption="Productos y stock"
        title="Facturas"
        accent="cargadas"
      >
        <Link className="purchase-strong" to="/productos/facturas/nueva">
          <PurchaseIcon name="upload" /> Cargar factura
        </Link>
      </PurchaseHeading>
      <div
        className="purchase-segments purchase-filters"
        role="group"
        aria-label="Filtrar facturas"
      >
        {filters.map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-pressed={filter === value}
            onClick={() =>
              setParams(value ? { estado: value } : {}, { replace: true })
            }
          >
            {label}
          </button>
        ))}
      </div>
      <PurchaseList key={filter} filter={filter} status={status} />
    </main>
  );
}

function PurchaseList({
  filter,
  status,
}: Readonly<{ filter: string; status?: PurchaseStatus }>) {
  const [cursors, setCursors] = useState(['']);
  const cursor = cursors[cursors.length - 1];
  const query = new URLSearchParams({
    ...(status ? { status } : {}),
    ...(cursor ? { before: cursor } : {}),
    limit: '20',
  });
  const { result, retry } = useQuery(listPurchases, `?${query}`);
  if (result.status === 'loading') return <output>Cargando facturas…</output>;
  if (result.status === 'error')
    return <ProductQueryError message={result.message} retry={retry} />;
  const { items, nextCursor } = result.data;
  if (!items.length)
    return <output className="purchase-card">{empty[filter]}</output>;
  return (
    <>
      <div className="purchase-table-panel purchase-desktop">
        <table className="purchase-table" aria-label="Facturas cargadas">
          <thead>
            <tr>
              <th scope="col">Proveedor</th>
              <th scope="col">Fecha</th>
              <th scope="col">Comprobante</th>
              <th scope="col" className="purchase-figure">
                Renglones
              </th>
              <th scope="col" className="purchase-figure">
                Total
              </th>
              <th scope="col">Estado</th>
              <th scope="col">
                <span className="visually-hidden">Acción</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((purchase) => {
              const action = purchase.status === 'DRAFT' ? 'Revisar' : 'Ver';
              return (
                <tr key={purchase.id}>
                  <td>
                    <strong>{purchase.supplierName ?? 'Sin proveedor'}</strong>
                  </td>
                  <td>{purchaseDate(purchase)}</td>
                  <td>{documentLabel(purchase)}</td>
                  <td className="purchase-figure">{purchase.lineCount}</td>
                  <td className="purchase-figure">
                    {purchase.total ? pesos(purchase.total) : '—'}
                  </td>
                  <td>
                    <PurchaseStatusPill status={purchase.status} />
                  </td>
                  <td>
                    <Link
                      className="purchase-button"
                      to={purchasePath(purchase)}
                      aria-label={`${action} ${documentLabel(purchase)} de ${purchase.supplierName ?? 'proveedor sin completar'}`}
                    >
                      {action}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="purchase-cards purchase-mobile">
        {items.map((purchase) => (
          <li key={purchase.id}>
            <Link to={purchasePath(purchase)}>
              <span>
                <strong>{purchase.supplierName ?? 'Sin proveedor'}</strong>
                <PurchaseStatusPill status={purchase.status} />
              </span>
              <span>
                <small>
                  {documentLabel(purchase)}
                  <br />
                  {purchaseDate(purchase)}
                </small>
                <b>{purchase.total ? pesos(purchase.total) : '—'}</b>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {(cursors.length > 1 || nextCursor) && (
        <div className="purchase-pager">
          <button
            type="button"
            className="purchase-button"
            disabled={cursors.length === 1}
            onClick={() => setCursors((current) => current.slice(0, -1))}
          >
            Anteriores
          </button>
          <button
            type="button"
            className="purchase-button"
            disabled={!nextCursor}
            onClick={() => {
              if (nextCursor) setCursors((current) => [...current, nextCursor]);
            }}
          >
            Siguientes
          </button>
        </div>
      )}
    </>
  );
}
