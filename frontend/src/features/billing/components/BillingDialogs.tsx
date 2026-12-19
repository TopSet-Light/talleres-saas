import InfoOutlined from '@mui/icons-material/InfoOutlined';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import { EstimatePriceField } from '../../estimates/components/EstimatePriceField';
import '../../estimates/styles/estimates.css';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { pesos, scaledDecimal } from '../../estimates/lib/format';
import { moneyInput } from '../../work-orders/lib/billing';
import { FinancialStatus } from '../../work-orders/components/FinancialStatus';
import {
  listBilling,
  quickSettlement,
  resetBilling,
  type BillingRow,
} from '../api/billing';

type DialogProps = { close: () => void };

export const resetBillingLabel = 'Restablecer liquidación y cobros';

export function ResetBillingDialog({
  item,
  close,
  done,
}: Readonly<DialogProps & { item: BillingRow; done: () => void }>) {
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
      title={resetBillingLabel}
      busy={busy}
      hideCloseButton
      onDismiss={close}
    >
      <form className="billing-dialog" onSubmit={submit}>
        <p>
          ¿Estás seguro de que querés restablecer la liquidación y los cobros de{' '}
          {item.number}?
        </p>
        <Alert tone="info">
          <span className="billing-dialog-info">
            <InfoOutlined fontSize="small" aria-hidden="true" />
            <span>
              Se borrarán todas las liquidaciones, los cobros y sus ajustes de
              esta orden. La orden de trabajo seguirá disponible.
            </span>
          </span>
        </Alert>
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
        <div className="workspace-modal-actions">
          <button type="submit" className="danger" disabled={busy}>
            {busy ? 'Restableciendo…' : 'Confirmar restablecimiento'}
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
  return (
    <Modal title="Nuevo cobro" busy={false} dockedForm onDismiss={close}>
      <div className="billing-dialog">
        <label className="field">
          Elegí una orden por cobrar
          <input
            type="search"
            placeholder="OT, cliente o patente"
            value={text}
            maxLength={160}
            onChange={(e) => {
              setText(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {result.status === 'loading' && <output>Buscando órdenes…</output>}
        {result.status === 'error' && (
          <>
            <p role="alert">{result.message}</p>
            <button type="button" onClick={retry}>
              Reintentar
            </button>
          </>
        )}
        {result.status === 'success' && (
          <>
            {!result.data.items.length && (
              <p>
                {text
                  ? 'No encontramos órdenes para esa búsqueda.'
                  : 'No hay órdenes por cobrar.'}
              </p>
            )}
            {!!result.data.items.length && (
              <ul className="billing-picks" aria-label="Órdenes por cobrar">
                {result.data.items.map((row) => (
                  <li key={row.id}>
                    <Link
                      className="billing-pick"
                      to={
                        '/liquidaciones/' +
                        encodeURIComponent(row.id) +
                        search +
                        '#registrar-cobro'
                      }
                    >
                      <div className="billing-pick-heading">
                        <span className="billing-pick-reference">
                          {[row.number, row.settlementNumber]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <FinancialStatus item={row} />
                      </div>
                      <div className="billing-pick-identity">
                        <strong>{row.customerName || 'Sin cliente'}</strong>
                        <span>{row.vehicle || 'Vehículo sin datos'}</span>
                      </div>
                      <div className="billing-pick-footer">
                        <div className="billing-pick-balance">
                          <span>
                            {row.balance === null
                              ? 'Total del trabajo'
                              : 'Saldo a cobrar'}
                          </span>
                          <strong>
                            {row.balance === null
                              ? 'Por definir'
                              : pesos(row.balance)}
                          </strong>
                          {row.totalPaid !== '0.00' && (
                            <span>
                              {row.balance === null
                                ? 'Anticipos'
                                : 'Ya cobrado'}{' '}
                              · {pesos(row.totalPaid)}
                            </span>
                          )}
                        </div>
                        <span className="billing-pick-action">
                          Registrar cobro{' '}
                          <ChevronRightRounded
                            fontSize="small"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {result.data.total > 10 && (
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
                  disabled={page * 10 >= result.data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Siguiente
                </button>
              </div>
            )}
          </>
        )}
      </div>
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
  const total = moneyInput(amount);
  const remaining = total
    ? scaledDecimal(total, 2) - scaledDecimal(item.totalPaid, 2)
    : null;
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
    <Modal
      title="Agregar liquidación"
      busy={busy}
      hasDraft={!!amount}
      dockedForm
      onDismiss={close}
    >
      {(dismiss) => (
        <form className="billing-dialog" onSubmit={submit} noValidate>
          <strong>
            {item.number} · {item.customerName || 'Sin cliente'}
          </strong>
          <span>{item.vehicle}</span>
          <div className="estimate-fields">
            <EstimatePriceField
              label="Importe total (ARS)"
              name="total"
              value={amount}
              disabled={busy}
              onChange={(value) => {
                setAmount(value);
                setError('');
              }}
            />
          </div>
          <p>
            Se fija el total definitivo sin desglosar los ítems de la orden ni
            registrar un pago.
          </p>
          {scaledDecimal(item.totalPaid, 2) > 0n && (
            <div aria-live="polite">
              <p>Anticipos · {pesos(item.totalPaid)}</p>
              {remaining !== null && (
                <strong>
                  {remaining < 0n ? 'Saldo a favor' : 'Saldo pendiente'} ·{' '}
                  {pesos(remaining < 0n ? -remaining : remaining)}
                </strong>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <div className="workspace-modal-actions">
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
  );
}
