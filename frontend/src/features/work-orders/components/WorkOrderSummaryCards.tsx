import { useQuery } from '../../../shared/api/useQuery';
import { pesos } from '../../estimates/lib/format';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  getWorkOrderBilling,
  type WorkOrderBilling,
  type WorkOrderDetail,
} from '../api/work-orders';

const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });
const shortDate = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'America/Argentina/Buenos_Aires',
});

const positive = (value: string | null | undefined) =>
  value != null && Number(value) > 0;

/**
 * Resumen de trabajos y cobro de la orden («Orden · celular» del artifact).
 * Los importes solo se piden y se muestran con permiso de liquidación.
 */
export function WorkOrderSummaryCards({
  order,
  canReadBilling,
  canOpenPdf,
  onOpenBilling,
  onOpenItems,
  onOpenPdf,
}: Readonly<{
  order: WorkOrderDetail;
  canReadBilling: boolean;
  canOpenPdf: boolean;
  onOpenBilling: () => void;
  onOpenItems: () => void;
  onOpenPdf: () => void;
}>) {
  const billing = useQuery(
    getWorkOrderBilling,
    canReadBilling ? order.id : null,
  );
  const charges =
    billing.result.status === 'success' ? billing.result.data : undefined;
  const items = (order.items ?? []).filter((item) => !item.voidedAt);
  const prices = new Map(
    charges?.settlement?.items.map((item) => [
      item.workOrderItemId,
      item.amount,
    ]),
  );
  const balance = charges?.balance;
  const collect = canReadBilling && positive(balance);

  return (
    <>
      <section className="work-order-panel ot-card" aria-labelledby="ot-jobs">
        <div className="ot-card-heading">
          <h2 id="ot-jobs">Trabajos</h2>
          <button type="button" className="link-button" onClick={onOpenItems}>
            Ver detalle
          </button>
        </div>
        {items.length ? (
          <ul className="ot-lines">
            {items.map((item) => (
              <li key={item.id}>
                <div>
                  {item.description}
                  <small>
                    {item.type === 'PART'
                      ? `Repuesto · ${quantity.format(Number(item.quantity))} u.`
                      : 'Mano de obra'}
                  </small>
                </div>
                {prices.has(item.id) && <b>{pesos(prices.get(item.id)!)}</b>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="ot-card-empty">
            Todavía no hay repuestos ni servicios.
          </p>
        )}
      </section>
      {canReadBilling && (
        <section
          className="work-order-panel ot-card"
          aria-labelledby="ot-charge"
        >
          <div className="ot-card-heading">
            <h2 id="ot-charge">Cobro</h2>
            <button
              type="button"
              className="link-button"
              onClick={onOpenBilling}
            >
              Ver cobros
            </button>
          </div>
          {billing.result.status === 'loading' && (
            <output>Cargando cobro…</output>
          )}
          {billing.result.status === 'error' && (
            <VehicleQueryError
              title="No pudimos cargar el cobro."
              message={billing.result.message}
              retry={billing.retry}
            />
          )}
          {charges && <ChargeLines billing={charges} />}
        </section>
      )}
      {(collect || canOpenPdf) && (
        <div className="ot-action-bar">
          {canOpenPdf && (
            <button
              type="button"
              className="secondary"
              aria-label="Ver PDF de la orden"
              onClick={onOpenPdf}
            >
              PDF
            </button>
          )}
          {collect && (
            <button type="button" onClick={onOpenBilling}>
              Cobrar saldo
            </button>
          )}
        </div>
      )}
    </>
  );
}

function ChargeLines({ billing }: Readonly<{ billing: WorkOrderBilling }>) {
  const total = billing.total ?? billing.settlement?.total;
  if (!total)
    return (
      <p className="ot-card-empty">
        Todavía no se liquidó.
        {positive(billing.totalPaid) &&
          ` Anticipos: ${pesos(billing.totalPaid)}.`}
      </p>
    );
  const paid = !positive(billing.balance);
  return (
    <ul className="ot-lines">
      <li>
        <span>Total</span>
        <b>{pesos(total)}</b>
      </li>
      {billing.payments.map((payment) => (
        <li key={payment.id}>
          <span>
            {payment.type === 'ADVANCE' ? 'Anticipo' : 'Cobro'}{' '}
            {shortDate.format(new Date(payment.createdAt))} ·{' '}
            {payment.method === 'CASH' ? 'efectivo' : 'transferencia'}
          </span>
          <b className="ot-paid">
            − {pesos(payment.netAmount ?? payment.amount)}
          </b>
        </li>
      ))}
      <li className="ot-balance" data-paid={paid || undefined}>
        <strong>Saldo</strong>
        <b>{paid ? 'Pagado' : pesos(billing.balance ?? total)}</b>
      </li>
      {positive(billing.credit) && (
        <li>
          <span>Saldo a favor del cliente</span>
          <b>{pesos(billing.credit)}</b>
        </li>
      )}
    </ul>
  );
}
