import { useState, type FormEvent } from 'react';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Link } from 'react-router';
import { ApiError, toApiError } from '../../../shared/api/http';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { useMe } from '../../auth/providers/session';
import { dateOnly, pesos } from '../../estimates/lib/format';
import { voidPurchase, type Purchase } from '../api/purchases';
import { photoUrl } from '../api/readings';
import { shortPesos } from '../../products/lib/stock';
import { addsVat, documentTypes, productCount } from '../lib/draft';
import { formatMicros, formatNumber, stockMicros } from '../lib/numbers';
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

  const units = purchase.lines.reduce(
    (total, { resolution, quantity, unitsPerPackage }) =>
      resolution === 'IGNORED'
        ? total
        : total + stockMicros(quantity, unitsPerPackage),
    0n,
  );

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
      eyebrow={[
        purchase.supplierName,
        purchase.confirmedAt && formatArgentinaDateTime(purchase.confirmedAt),
      ]
        .filter(Boolean)
        .join(' · ')}
      title="Anular ingreso"
      busy={busy}
      hasDraft={Boolean(reason || negativeReason)}
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form className="purchase-dialog-form" onSubmit={submit}>
          {error && !error.fields.reason && (
            <Alert tone="error">{error.message}</Alert>
          )}
          <p>
            Se descuentan las unidades que sumó ({formatMicros(units)}). El
            historial queda guardado.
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

/** Ingreso ya cargado o anulado: solo lectura. */
export function PurchaseDetail({
  purchase,
  onVoided,
}: Readonly<{ purchase: Purchase; onVoided: (purchase: Purchase) => void }>) {
  const me = useMe();
  const notify = useSuccessNotice();
  const desktop = useMediaQuery('(min-width: 900px)');
  const [voiding, setVoiding] = useState(false);
  const canVoid =
    purchase.status === 'CONFIRMED' &&
    me?.permissions.includes('inventory.adjust');
  const received = purchase.lines.filter(
    ({ resolution }) => resolution !== 'IGNORED',
  );
  const ignored = purchase.lines.filter(
    ({ resolution }) => resolution === 'IGNORED',
  );
  const voidButton = canVoid && (
    <button
      type="button"
      className="purchase-button purchase-danger"
      aria-haspopup="dialog"
      onClick={() => setVoiding(true)}
    >
      Anular ingreso
    </button>
  );
  return (
    <main className="purchase-page">
      <PurchaseHeading
        back={{ to: '/productos/ingresos', label: 'Volver a ingresos' }}
        caption={
          purchase.confirmedAt &&
          `${formatArgentinaDateTime(purchase.confirmedAt)} · cargó ${purchase.confirmedBy?.name}`
        }
        title="Ingreso de"
        accent={productCount(received.length)}
      >
        {desktop && voidButton}
      </PurchaseHeading>
      {purchase.voidedAt && (
        <p className="purchase-note">
          Lo anuló {purchase.voidedBy?.name} ·{' '}
          {formatArgentinaDateTime(purchase.voidedAt)} · Motivo:{' '}
          {purchase.voidReason}
        </p>
      )}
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
                  {line.stockUnitCost ? (
                    <strong>
                      {shortPesos(line.stockUnitCost)}
                      <span className="purchase-mobile-inline">
                        {' '}
                        por unidad
                      </span>
                    </strong>
                  ) : (
                    <small>Sin costo</small>
                  )}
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
        <div className="purchase-side">
          <DocumentSummary purchase={purchase} />
          {!desktop && voidButton && (
            <div className="purchase-card">{voidButton}</div>
          )}
        </div>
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

function DocumentSummary({ purchase }: Readonly<{ purchase: Purchase }>) {
  const { documentType, supplierName, totals } = purchase;
  const priced = purchase.lines.some(({ unitCost }) => unitCost !== null);
  return (
    <section className="purchase-card">
      <h2>{documentType || supplierName ? 'Factura' : 'Sin factura'}</h2>
      <dl>
        {supplierName && (
          <SummaryRow label="Proveedor">{supplierName}</SummaryRow>
        )}
        {documentType && (
          <SummaryRow label={documentTypes[documentType]}>
            {purchase.documentNumber ?? 'Sin número'}
          </SummaryRow>
        )}
        {purchase.issuedOn && (
          <SummaryRow label="Fecha">{dateOnly(purchase.issuedOn)}</SummaryRow>
        )}
        {priced && (
          <SummaryRow label={addsVat(documentType) ? 'Neto' : 'Costo cargado'}>
            {pesos(totals.linesTotal)}
          </SummaryRow>
        )}
        {purchase.vat && (
          <SummaryRow label="IVA">{pesos(purchase.vat)}</SummaryRow>
        )}
        {purchase.perceptions && (
          <SummaryRow label="Percepciones">
            {pesos(purchase.perceptions)}
          </SummaryRow>
        )}
        {purchase.total && (
          <SummaryRow label="Total">{pesos(purchase.total)}</SummaryRow>
        )}
      </dl>
      {purchase.reading?.hasPhoto && (
        <a
          className="purchase-photo-link"
          href={photoUrl(purchase.reading.id)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Ver la foto
        </a>
      )}
      {!priced && !supplierName && (
        <p className="purchase-muted">Se cargó sin costos ni proveedor.</p>
      )}
      {!totals.matches && (
        <p className="purchase-note">
          Se cargó aceptando una diferencia con el total de la factura.
        </p>
      )}
    </section>
  );
}
