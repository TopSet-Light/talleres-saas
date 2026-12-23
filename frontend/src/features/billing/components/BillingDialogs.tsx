import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import SearchRounded from '@mui/icons-material/SearchRounded';
import { EstimatePriceField } from '../../estimates/components/EstimatePriceField';
import '../../estimates/styles/estimates.css';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Modal } from '../../../shared/ui/Modal';
import { pesos, scaledDecimal } from '../../estimates/lib/format';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import { moneyInput } from '../../work-orders/lib/billing';
import { FinancialStatus } from '../../work-orders/components/FinancialStatus';
import {
  listBilling,
  quickSettlement,
  resetBilling,
  type BillingRow,
} from '../api/billing';
import { BillingSum } from './BillingSum';
import { Segments } from './Segments';
import { useBillingDraft } from './useBillingDraft';

type DialogProps = { close: () => void };

export const resetBillingLabel = 'Restablecer liquidación y cobros';

export function ResetBillingDialog({
  item,
  close,
  done,
}: Readonly<
  DialogProps & {
    item: Pick<BillingRow, 'id' | 'number' | 'customerName'>;
    done: () => void;
  }
>) {
  const [operationId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await resetBilling(item.id, operationId);
      done();
    } catch (cause) {
      setError(toApiError(cause).message);
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Restablecer cobros"
      confirm={{
        tone: 'danger',
        subject: [item.number, item.customerName].filter(Boolean).join(' · '),
      }}
      hideCloseButton
      busy={busy}
      onDismiss={close}
    >
      <form className="billing-dialog" onSubmit={submit}>
        <p className="workspace-modal-message" data-tone="danger">
          Se borran todas las liquidaciones, los cobros y sus ajustes de esta
          orden.
        </p>
        <p className="billing-note">La orden de trabajo sigue disponible.</p>
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
        <div className="workspace-modal-actions billing-confirm-actions">
          <button type="submit" className="danger-solid" disabled={busy}>
            {busy ? 'Restableciendo…' : 'Restablecer'}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={close}
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}

export const paymentMethods = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'TRANSFER', label: 'Transferencia' },
] as const;

export function BillingFiltersDialog({
  method,
  sort,
  total,
  update,
  clear,
  close,
}: Readonly<
  DialogProps & {
    method: string;
    sort: string;
    total?: number;
    update: (key: 'method' | 'sort', value: string) => void;
    clear: () => void;
  }
>) {
  return (
    <Modal
      title="Filtros"
      description="El saldo se filtra tocando las tarjetas del resumen."
      busy={false}
      onDismiss={close}
    >
      <div className="billing-dialog">
        <div className="billing-choice">
          <span>Medio de pago</span>
          <Segments
            label="Medio de pago"
            options={[{ value: '', label: 'Todos' }, ...paymentMethods]}
            value={method}
            onChange={(value) => update('method', value)}
          />
        </div>
        <div className="billing-choice">
          <span>Ordenar por fecha</span>
          <Segments
            label="Ordenar por fecha"
            options={[
              { value: '', label: 'Más recientes' },
              { value: 'oldest', label: 'Más antiguas' },
            ]}
            value={sort}
            onChange={(value) => update('sort', value)}
          />
        </div>
      </div>
      <div className="workspace-modal-actions">
        <button type="button" className="secondary" onClick={clear}>
          Limpiar
        </button>
        <button type="button" onClick={close}>
          Ver{' '}
          {total === undefined
            ? 'órdenes'
            : total.toLocaleString('es-AR') +
              (total === 1 ? ' orden' : ' órdenes')}
        </button>
      </div>
    </Modal>
  );
}

export function NewPaymentDialog({
  close,
  search,
}: Readonly<DialogProps & { search: string }>) {
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ limit: '10', tab: 'active' });
  if (text.trim()) query.set('q', text.trim());
  if (page > 1) query.set('page', String(page));
  const { result, retry } = useQuery(
    listBilling,
    query.toString(),
    text ? 200 : 0,
  );
  const data = result.status === 'success' ? result.data : undefined;
  return (
    <Modal
      title="Nuevo cobro"
      eyebrow="Cobros"
      description="Elegí una orden por cobrar."
      busy={false}
      onDismiss={close}
    >
      <div className="billing-dialog">
        <label className="billing-search">
          <SearchRounded aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar una orden por cobrar"
            placeholder="OT, cliente o patente"
            autoComplete="off"
            value={text}
            maxLength={160}
            onChange={(e) => {
              setText(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {result.status === 'loading' && (
          <RecordSkeleton label="Buscando órdenes…" variant="rows" />
        )}
        {result.status === 'error' && (
          <div className="billing-dialog-error">
            <p role="alert" className="field-error">
              {result.message}
            </p>
            <button type="button" className="secondary" onClick={retry}>
              Reintentar
            </button>
          </div>
        )}
        {data && !data.items.length && (
          <p>
            {text
              ? 'No encontramos órdenes para esa búsqueda.'
              : 'No hay órdenes por cobrar.'}
          </p>
        )}
        {!!data?.items.length && (
          <ul className="billing-picks" aria-label="Órdenes por cobrar">
            {data.items.map((row) => (
              <li key={row.id}>
                <Link
                  to={
                    '/liquidaciones/' +
                    encodeURIComponent(row.id) +
                    search +
                    '#registrar-cobro'
                  }
                >
                  <span>
                    <strong>{row.customerName || 'Sin cliente'}</strong>
                    <small>
                      {row.number} ·{' '}
                      {(row.vehicleName ?? row.vehicle) || 'Vehículo sin datos'}
                    </small>
                    {row.vehiclePlate !== undefined && (
                      <VehiclePlate
                        plate={row.vehiclePlate}
                        className="billing-plate"
                      />
                    )}
                  </span>
                  <span>
                    <strong>
                      {row.balance === null
                        ? 'Total por definir'
                        : pesos(row.balance)}
                    </strong>
                    <FinancialStatus item={row} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!!data && data.total > 10 && (
        <div className="workspace-modal-actions">
          <button
            type="button"
            className="secondary"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </button>
          <button
            type="button"
            className="secondary"
            disabled={page * 10 >= data.total}
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </button>
        </div>
      )}
    </Modal>
  );
}

export function QuickSettlementDialog({
  item,
  close,
  done,
}: Readonly<
  DialogProps & { item: BillingRow; done: (message: string) => void }
>) {
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const draftGuard = useBillingDraft(!!amount, busy, close);
  const total = moneyInput(amount);
  const paid = scaledDecimal(item.totalPaid, 2);
  const remaining = total ? scaledDecimal(total, 2) - paid : null;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!total || total === '0.00') {
      setError('Ingresá un importe mayor que cero, con hasta dos decimales.');
      return;
    }
    setBusy(true);
    try {
      const saved = await quickSettlement(item.id, total);
      done(
        'Liquidación registrada para ' +
          item.number +
          '. ' +
          (saved.credit !== '0.00'
            ? 'Saldo a favor ' + pesos(saved.credit)
            : 'Saldo pendiente ' + pesos(saved.balance ?? '0.00')) +
          '.',
      );
    } catch (cause) {
      setError(toApiError(cause).message);
      setBusy(false);
    }
  }
  return (
    <>
      <Modal
        title="Agregar liquidación"
        eyebrow="Cobros"
        description={[
          item.number,
          item.customerName || 'Sin cliente',
          item.vehicle,
        ]
          .filter(Boolean)
          .join(' · ')}
        busy={busy}
        hasDraft={!!amount}
        onDismiss={close}
      >
        {(dismiss) => (
          <form className="billing-dialog" onSubmit={submit} noValidate>
            <EstimatePriceField
              label="Importe total (ARS)"
              name="total"
              value={amount}
              disabled={busy}
              error={error || undefined}
              onChange={(value) => {
                setAmount(value);
                setError('');
              }}
            />
            {paid > 0n && (
              <BillingSum
                live
                rows={[
                  { label: 'Anticipos', value: '−' + pesos(paid) },
                  {
                    label:
                      remaining !== null && remaining < 0n
                        ? 'Saldo a favor'
                        : 'Saldo pendiente',
                    value:
                      remaining === null
                        ? '—'
                        : pesos(remaining < 0n ? -remaining : remaining),
                    due: true,
                  },
                ]}
              />
            )}
            <p className="billing-note">
              Fija el total sin desglosar los ítems ni registrar un pago.
            </p>
            <div className="workspace-modal-actions billing-confirm-actions">
              <button type="submit" disabled={busy}>
                {busy ? 'Guardando…' : 'Confirmar liquidación'}
              </button>
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={dismiss}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </Modal>
      {draftGuard.dialog}
    </>
  );
}
