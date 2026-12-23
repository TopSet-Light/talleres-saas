import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError, toApiError } from '../../../shared/api/http';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { useMe } from '../../auth/providers/session';
import { dateOnly, pesos } from '../../estimates/lib/format';
import { voidPurchase, type Purchase } from '../api/purchases';
import { splitTitle } from '../../products/lib/stock';
import { addsVat, documentLabel } from '../lib/draft';
import { formatNumber } from '../lib/numbers';
import {
  PurchaseHeading,
  PurchaseStatusPill,
  SummaryRow,
} from './PurchaseHeading';

function VoidDialog({
  purchase,
  canAllowNegative,
  onDismiss,
  onVoided,
}: Readonly<{
  purchase: Purchase;
  canAllowNegative: boolean;
  onDismiss: () => void;
  onVoided: (purchase: Purchase) => void;
}>) {
  const [reason, setReason] = useState('');
  const [negativeReason, setNegativeReason] = useState('');
  const [error, setError] = useState<ApiError>();
  const [short, setShort] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      onVoided(
        await voidPurchase(purchase.id, {
          reason: reason.trim(),
          ...(negativeReason.trim()
            ? { negativeStockReason: negativeReason.trim() }
            : {}),
        }),
      );
    } catch (cause) {
      const failure = toApiError(cause);
      if (failure.code === 'INSUFFICIENT_STOCK') setShort(failure.message);
      else setError(failure);
      setBusy(false);
    }
  }

  return (
    <Modal
      eyebrow={[purchase.supplierName, purchase.documentNumber]
        .filter(Boolean)
        .join(' · ')}
      title="Anular ingreso"
      busy={busy}
      hasDraft={Boolean(reason || negativeReason)}
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form className="purchase-line-form" onSubmit={submit}>
          {error && !error.fields.reason && (
            <Alert tone="error">{error.message}</Alert>
          )}
          <p>
            Se descuenta del stock lo que sumó este ingreso. El historial queda
            guardado.
          </p>
          <Field
            label="Motivo"
            name="reason"
            maxLength={400}
            required
            value={reason}
            error={error?.fields.reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {short && (
            <div className="purchase-note" role="alert">
              {short}{' '}
              {canAllowNegative
                ? 'Podés anular igual y dejar el stock en negativo.'
                : 'Pedile al Dueño que autorice el stock negativo.'}
            </div>
          )}
          {short && canAllowNegative && (
            <Field
              label="Por qué autorizás el stock negativo"
              name="negativeStockReason"
              maxLength={500}
              required
              value={negativeReason}
              onChange={(event) => setNegativeReason(event.target.value)}
            />
          )}
          <p className="purchase-note">
            Los costos no vuelven solos al valor anterior y los productos
            creados no se borran.
          </p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="danger-solid"
              disabled={busy || Boolean(short && !canAllowNegative)}
            >
              {busy ? 'Anulando…' : 'Anular ingreso'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** Compra ya confirmada o anulada: solo lectura. */
export function PurchaseDetail({
  purchase,
  onVoided,
}: Readonly<{ purchase: Purchase; onVoided: (purchase: Purchase) => void }>) {
  const me = useMe();
  const notify = useSuccessNotice();
  const [voiding, setVoiding] = useState(false);
  const [title, accent] = splitTitle(purchase.supplierName ?? 'Sin proveedor');
  const canVoid =
    purchase.status === 'CONFIRMED' &&
    me?.permissions.includes('inventory.adjust');
  const received = purchase.lines.filter(
    ({ resolution }) => resolution !== 'IGNORED',
  );
  const ignored = purchase.lines.filter(
    ({ resolution }) => resolution === 'IGNORED',
  );
  return (
    <main className="purchase-page">
      <PurchaseHeading
        back={{ to: '/productos/facturas', label: 'Volver a facturas' }}
        caption={[
          documentLabel(purchase),
          purchase.issuedOn && dateOnly(purchase.issuedOn),
        ]
          .filter(Boolean)
          .join(' · ')}
        title={title}
        accent={accent}
      >
        {canVoid && (
          <button
            type="button"
            className="purchase-button purchase-danger"
            aria-haspopup="dialog"
            onClick={() => setVoiding(true)}
          >
            Anular ingreso
          </button>
        )}
      </PurchaseHeading>
      <div className="purchase-columns">
        <section className="purchase-card">
          <div className="purchase-card-heading">
            <h2>Lo que entró</h2>
            <PurchaseStatusPill status={purchase.status} />
          </div>
          <ul className="purchase-received">
            {received.map((line) => (
              <li key={line.id}>
                <b>+{formatNumber(line.stockQuantity)}</b>
                <span>
                  {line.product ? (
                    <Link
                      to={`/productos/${encodeURIComponent(line.product.id)}`}
                    >
                      {line.product.name}
                    </Link>
                  ) : (
                    <strong>{line.description}</strong>
                  )}
                  <small>{line.product?.code ?? line.code}</small>
                </span>
                <span>
                  <strong>{pesos(line.stockUnitCost)}</strong>
                  {line.resolution === 'NEW' && <small>producto nuevo</small>}
                </span>
              </li>
            ))}
          </ul>
          {ignored.length > 0 && (
            <dl>
              {ignored.map((line) => (
                <SummaryRow
                  key={line.id}
                  label={`${line.description}, no sumó stock`}
                >
                  {pesos(line.subtotal)}
                </SummaryRow>
              ))}
            </dl>
          )}
        </section>
        <section className="purchase-card">
          <h2>Importes</h2>
          <dl>
            <SummaryRow
              label={
                addsVat(purchase.documentType) ? 'Neto' : 'Suma de renglones'
              }
            >
              {pesos(purchase.totals.linesTotal)}
            </SummaryRow>
            {purchase.vat && (
              <SummaryRow label="IVA">{pesos(purchase.vat)}</SummaryRow>
            )}
            {purchase.perceptions && (
              <SummaryRow label="Percepciones">
                {pesos(purchase.perceptions)}
              </SummaryRow>
            )}
            <SummaryRow label="Total">
              {pesos(purchase.total ?? purchase.totals.expectedTotal)}
            </SummaryRow>
          </dl>
          {!purchase.totals.matches && (
            <p className="purchase-note">
              Se confirmó aceptando una diferencia con el total calculado (
              {pesos(purchase.totals.expectedTotal)}).
            </p>
          )}
          {purchase.confirmedAt && (
            <p className="purchase-muted">
              Confirmó {purchase.confirmedBy?.name} el{' '}
              {formatArgentinaDateTime(purchase.confirmedAt)}.
            </p>
          )}
          {purchase.voidedAt && (
            <p className="purchase-note">
              Anuló {purchase.voidedBy?.name} el{' '}
              {formatArgentinaDateTime(purchase.voidedAt)}. Motivo:{' '}
              {purchase.voidReason}
            </p>
          )}
        </section>
      </div>
      {voiding && (
        <VoidDialog
          purchase={purchase}
          canAllowNegative={Boolean(
            me?.permissions.includes('inventory.allowNegative'),
          )}
          onDismiss={() => setVoiding(false)}
          onVoided={(result) => {
            setVoiding(false);
            notify('Ingreso anulado. El stock ya se descontó.');
            onVoided(result);
          }}
        />
      )}
    </main>
  );
}
