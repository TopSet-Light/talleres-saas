import BlockOutlined from '@mui/icons-material/BlockOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import Tooltip from '@mui/material/Tooltip';
import { useState } from 'react';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { useMe } from '../../auth/providers/session';
import { dateOnly, localDate } from '../../estimates/lib/format';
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
import { LoadProducts } from '../components/LoadProducts';
import { PurchaseIcon } from '../components/PurchaseIcon';
import { VoidPurchaseDialog } from '../components/VoidPurchaseDialog';
import { documentLabel } from '../lib/draft';
import { formatNumber } from '../lib/numbers';

const filters: ReadonlyArray<readonly [string, string, PurchaseStatus?]> = [
  ['', 'Todos'],
  ['revisar', 'Para revisar', 'DRAFT'],
  ['cargados', 'Cargados', 'CONFIRMED'],
  ['anulados', 'Anulados', 'VOIDED'],
];
const empty: Record<string, string> = {
  '': 'Todavía no cargaste productos.',
  revisar: 'No hay cargas para revisar.',
  cargados: 'No hay ingresos cargados.',
  anulados: 'No hay ingresos anulados.',
};

const purchasePath = ({ id }: PurchaseSummary) =>
  `/productos/ingresos/${encodeURIComponent(id)}`;
const purchaseDate = ({ confirmedAt, createdAt }: PurchaseSummary) =>
  dateOnly(localDate(new Date(confirmedAt ?? createdAt)));

function contents({ productNames, productCount }: PurchaseSummary) {
  const more = productCount - productNames.length;
  if (more > 0) return `${productNames.join(', ')} y ${more} más`;
  return productNames.join(' y ') || 'Sin productos';
}

export function PurchasesPage() {
  const desktop = useMediaQuery('(min-width: 900px)');
  const [params, setParams] = useSearchParams();
  const requested = params.get('estado') ?? '';
  const [filter, , status] =
    filters.find(([value]) => value === requested) ?? filters[0];
  return (
    <main className="purchase-page">
      <PurchaseHeading
        back={{ to: '/productos', label: 'Volver a productos' }}
        caption={desktop && 'Productos y stock'}
        title="Ingresos"
        accent={desktop ? 'de productos' : undefined}
      >
        <LoadProducts className="purchase-strong">
          <PurchaseIcon name="plus" /> {desktop ? 'Cargar productos' : 'Cargar'}
        </LoadProducts>
      </PurchaseHeading>
      <div
        className="purchase-segments purchase-filters"
        role="group"
        aria-label="Filtrar ingresos"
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

function VoidButton({
  purchase,
  onVoid,
}: Readonly<{
  purchase: PurchaseSummary;
  onVoid: (purchase: PurchaseSummary) => void;
}>) {
  return (
    <Tooltip title="Anular" describeChild arrow>
      <button
        type="button"
        className="purchase-row-action purchase-danger"
        aria-haspopup="dialog"
        aria-label={`Anular ${contents(purchase)}`}
        onClick={() => onVoid(purchase)}
      >
        <BlockOutlined aria-hidden="true" fontSize="small" />
      </button>
    </Tooltip>
  );
}

function PurchaseList({
  filter,
  status,
}: Readonly<{ filter: string; status?: PurchaseStatus }>) {
  const canVoid = useMe()?.permissions.includes('inventory.adjust');
  const [voiding, setVoiding] = useState<PurchaseSummary>();
  const [cursors, setCursors] = useState(['']);
  const cursor = cursors[cursors.length - 1];
  const query = new URLSearchParams({
    ...(status ? { status } : {}),
    ...(cursor ? { before: cursor } : {}),
    limit: '20',
  });
  const { result, retry } = useQuery(listPurchases, `?${query}`);
  if (result.status === 'loading') return <output>Cargando ingresos…</output>;
  if (result.status === 'error')
    return <ProductQueryError message={result.message} retry={retry} />;
  const { items, nextCursor } = result.data;
  if (!items.length)
    return <output className="purchase-card">{empty[filter]}</output>;
  return (
    <>
      <div className="purchase-table-panel">
        <table className="purchase-table" aria-label="Ingresos de productos">
          <thead>
            <tr>
              <th scope="col">Fecha</th>
              <th scope="col">Qué entró</th>
              <th scope="col" className="purchase-figure">
                Unidades
              </th>
              <th scope="col">Proveedor</th>
              <th scope="col">Factura</th>
              <th scope="col">Estado</th>
              <th scope="col">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((purchase) => {
              const isDraft = purchase.status === 'DRAFT';
              const action = isDraft ? 'Revisar' : 'Ver';
              const Icon = isDraft ? EditOutlined : VisibilityOutlined;
              return (
                <tr key={purchase.id}>
                  <td>{purchaseDate(purchase)}</td>
                  <td>
                    <strong>{contents(purchase)}</strong>
                  </td>
                  <td className="purchase-figure">
                    {formatNumber(purchase.units)}
                  </td>
                  <td>{purchase.supplierName ?? '—'}</td>
                  <td className="purchase-number-cell">
                    {documentLabel(purchase)}
                  </td>
                  <td>
                    <PurchaseStatusPill status={purchase.status} />
                  </td>
                  <td>
                    <div className="purchase-row-actions">
                      <Tooltip title={action} describeChild arrow>
                        <Link
                          className="purchase-row-action"
                          to={purchasePath(purchase)}
                          aria-label={`${action} ${contents(purchase)}`}
                        >
                          <Icon aria-hidden="true" fontSize="small" />
                        </Link>
                      </Tooltip>
                      {canVoid && purchase.status === 'CONFIRMED' && (
                        <VoidButton purchase={purchase} onVoid={setVoiding} />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="purchase-cards">
        {items.map((purchase) => (
          <li key={purchase.id}>
            <Link to={purchasePath(purchase)}>
              <span>
                <strong>{contents(purchase)}</strong>
                <PurchaseStatusPill status={purchase.status} />
              </span>
              <span>
                <small>
                  {purchaseDate(purchase)} ·{' '}
                  {purchase.supplierName ?? documentLabel(purchase)}
                </small>
                <b>{formatNumber(purchase.units)} un.</b>
              </span>
            </Link>
            {canVoid && purchase.status === 'CONFIRMED' && (
              <VoidButton purchase={purchase} onVoid={setVoiding} />
            )}
          </li>
        ))}
      </ul>
      {voiding && (
        <VoidPurchaseDialog
          purchase={voiding}
          units={formatNumber(voiding.units)}
          onDismiss={() => setVoiding(undefined)}
          onVoided={() => {
            setVoiding(undefined);
            retry();
          }}
        />
      )}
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
