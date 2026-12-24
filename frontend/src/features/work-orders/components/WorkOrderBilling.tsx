import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import '../../estimates/styles/estimates.css';
import '../../billing/styles/billing.css';
import useMediaQuery from '@mui/material/useMediaQuery';
import { type ReactNode, type RefObject, useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { initials } from '../../../shared/lib/format';
import { BillingHeading } from '../../billing/components/BillingHeading';
import { BillingLoadError } from '../../billing/components/BillingLoadError';
import { BillingSum } from '../../billing/components/BillingSum';
import { pesos } from '../../estimates/lib/format';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import {
  adjustWorkOrderPayment,
  createSupplement,
  createWorkOrderSettlement,
  getWorkOrderBilling,
  registerWorkOrderPayment,
  type SettlementInput,
  type WorkOrderBilling,
  type WorkOrderDetail,
  type WorkOrderPayment,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { hasChecklist } from '../lib/inspection';
import { statusLabels } from '../lib/status';
import { FinancialStatus } from './FinancialStatus';
import type { AdjustmentValues } from './WorkOrderPaymentAdjustment';
import {
  type PaymentValues,
  WorkOrderPaymentForm,
} from './WorkOrderPaymentForm';
import { WorkOrderPaymentHistory } from './WorkOrderPaymentHistory';
import {
  SettlementCard,
  SettlementForm,
  SupplementDialog,
} from './WorkOrderSettlement';

type Props = Readonly<{
  order: WorkOrderDetail;
  canRegisterPayment: boolean;
  canAdjustPayment: boolean;
  paymentOperations: RefObject<Map<string, string>>;
  onPending?: (pending: boolean) => void;
  onDraftChange?: (dirty: boolean) => void;
  /** Encabezado y datos propios de Cobros; la orden ya muestra los suyos. */
  identity?: {
    customer?: string;
    vehicle?: { name: string; plate: string | null };
    orderLink: ReactNode;
    listUrl: string;
    onReset: () => void;
  };
  intent?: string;
}>;

export function WorkOrderBillingPanel(props: Props) {
  const { result, retry } = useQuery(getWorkOrderBilling, props.order.id);
  return (
    <div className="charge">
      {result.status !== 'success' && props.identity && (
        <BillingHeading
          title="Liquidación "
          accent="y cobros"
          detail={props.order.number}
          back={backTo(props.identity.listUrl)}
        />
      )}
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando liquidación y cobros…" variant="form" />
      )}
      {result.status === 'error' && (
        <BillingLoadError
          title="No pudimos cargar la liquidación ni los cobros."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <BillingDetails {...props} initial={result.data} />
      )}
    </div>
  );
}

const backTo = (to: string) => ({
  to,
  label: 'Volver a liquidaciones y cobros',
});

function revealStep(node: HTMLElement | null) {
  node?.scrollIntoView?.({ block: 'nearest' });
}

type Mode = 'full' | 'partial' | null;

function initialMode(
  intent: string,
  billing: WorkOrderBilling,
  standalone: boolean,
): Mode {
  if (['#historial', '#comprobante', '#complementaria'].includes(intent))
    return null;
  if (
    intent === '#parcial' ||
    intent === '#liquidar-parcial' ||
    (intent === '#registrar-cobro' && !billing.settlement && !billing.canSettle)
  )
    return 'partial';
  // Desde la orden se entra al detalle; desde Cobros, directo a cobrar.
  if (
    intent === '#liquidar' ||
    (standalone && (billing.settlement || billing.canSettle))
  )
    return 'full';
  return null;
}

function BillingDetails({
  order,
  initial,
  identity,
  canRegisterPayment,
  canAdjustPayment,
  paymentOperations,
  intent = '',
  onPending,
  onDraftChange,
}: Props & Readonly<{ initial: WorkOrderBilling }>) {
  const desktop = useMediaQuery('(min-width: 900px)');
  const cancelled = order.status === 'CANCELLED';
  const [billing, setBilling] = useState(initial);
  const [mode, setMode] = useState<Mode>(() =>
    initialMode(intent, initial, !!identity),
  );
  const [supplementing, setSupplementing] = useState(
    intent === '#complementaria' && !!initial.settlement && !cancelled,
  );
  const [paymentSaved, setPaymentSaved] = useState(false);
  const [notice, setNotice] = useState<{
    text: string;
    place: 'account' | 'history';
  }>();
  const [adjustment, setAdjustment] = useState<{
    paymentId: string;
    type: AdjustmentValues['type'];
  }>();
  const { run, pending, error, clearError } = useWorkOrderMutation(onPending);
  const { settlement, contact } = billing;
  const activeItems = (order.items ?? []).filter(
    (item) => item.voidedAt === null,
  );
  const supplements = settlement?.supplements ?? [];
  const currentTotal = billing.total ?? settlement?.total ?? '0.00';
  const customer =
    identity?.customer ?? contact?.customer.name ?? contact?.customer.phone;

  /** El mismo intento repetido conserva su identificador: no se cobra dos veces. */
  async function once<T>(
    signature: string,
    operation: (operationId: string) => Promise<T>,
  ) {
    const operations = paymentOperations.current;
    const operationId = operations.get(signature) ?? crypto.randomUUID();
    operations.set(signature, operationId);
    const updated = await operation(operationId);
    operations.delete(signature);
    return updated;
  }

  function settle(prices: SettlementInput) {
    setNotice(undefined);
    void run(async () => {
      let updated: WorkOrderBilling;
      if (settlement && 'description' in prices) {
        updated = await once(
          JSON.stringify([
            'supplement',
            supplements.length,
            prices.description,
            prices.total,
            prices.concepts,
            prices.discount,
          ]),
          (operationId) =>
            createSupplement(order.id, {
              ...prices,
              operationId,
              expectedCount: supplements.length,
            }),
        );
      } else {
        updated = await createWorkOrderSettlement(order.id, prices);
      }
      setPaymentSaved(false);
      setBilling(updated);
      setSupplementing(false);
      setMode(null);
      setNotice({
        place: 'account',
        text: settlement
          ? 'Liquidación complementaria registrada.'
          : updated.balance === '0.00'
            ? 'Liquidación saldada.'
            : 'Liquidación generada.',
      });
    });
  }

  function pay({
    amount,
    method,
    workDescription,
    settlement: initialSettlement,
    breakdown,
  }: PaymentValues) {
    setNotice(undefined);
    void run(async () => {
      const updated = await once(
        JSON.stringify([
          'payment',
          mode,
          billing.balance,
          method,
          amount,
          workDescription,
          initialSettlement,
          breakdown,
        ]),
        (operationId) =>
          registerWorkOrderPayment(
            order.id,
            {
              operationId,
              mode:
                mode === 'full'
                  ? 'full'
                  : initialSettlement || settlement
                    ? 'partial'
                    : 'advance',
              amount,
              method,
              ...(breakdown ? { breakdown } : {}),
              ...(workDescription ? { workDescription } : {}),
            },
            initialSettlement,
          ),
      );
      setBilling(updated);
      setPaymentSaved(true);
      setMode(null);
      setNotice({
        place: 'history',
        text:
          updated.balance === '0.00'
            ? 'Cobro completado. La liquidación quedó saldada.'
            : updated.balance
              ? 'Cobro registrado. Saldo pendiente: ' + pesos(updated.balance)
              : 'Movimiento registrado.',
      });
    });
  }

  function adjust(payment: WorkOrderPayment, values: AdjustmentValues) {
    setNotice(undefined);
    void run(async () => {
      const updated = await once(
        JSON.stringify([payment.id, values.type, values.amount, values.reason]),
        (operationId) =>
          adjustWorkOrderPayment(order.id, payment.id, {
            ...values,
            operationId,
          }),
      );
      setBilling(updated);
      setAdjustment(undefined);
      setPaymentSaved(false);
      setNotice({
        place: 'history',
        text:
          values.type === 'REFUND'
            ? 'Devolución registrada.'
            : 'Corrección registrada.',
      });
    });
  }

  function choose(next: Mode) {
    setNotice(undefined);
    clearError();
    setPaymentSaved(false);
    setMode(next);
  }

  const canPay = canRegisterPayment && billing.canRegisterPayment && !cancelled;
  const paying = canPay && mode !== null;
  const settling = !canPay && billing.canSettle && mode === 'full';

  const noticeBox = notice && (
    <p role="status" className="charge-notice" ref={revealStep}>
      {notice.text}
    </p>
  );
  const history = (
    <WorkOrderPaymentHistory
      billing={billing}
      compact={paying}
      notice={notice?.place === 'history' ? noticeBox : null}
      highlightLatest={paymentSaved}
      openLatest={intent === '#comprobante'}
      canAdjustPayment={canAdjustPayment}
      pending={pending}
      editing={adjustment}
      error={error}
      onEdit={(paymentId, type) => {
        clearError();
        setNotice(undefined);
        setAdjustment({ paymentId, type });
      }}
      onBack={clearError}
      onCancel={() => {
        clearError();
        setAdjustment(undefined);
      }}
      onAdjust={adjust}
    />
  );
  const vehicle = identity?.vehicle ?? {
    name:
      [contact?.vehicle.brand, contact?.vehicle.model]
        .filter(Boolean)
        .join(' ') || 'Vehículo sin datos',
    plate: contact?.vehicle.plate ?? null,
  };
  const customerCard = identity && (
    <section className="charge-card charge-identity">
      <div className="charge-card-heading">
        <h2>Cliente y vehículo</h2>
        {identity.orderLink}
      </div>
      <div className="charge-customer">
        <span className="charge-avatar" aria-hidden="true">
          {initials(customer ?? '') || '—'}
        </span>
        <div>
          <strong>{customer ?? 'Sin datos del cliente'}</strong>
          <small>{vehicle.name}</small>
        </div>
        <VehiclePlate plate={vehicle.plate} />
      </div>
      <dl className="charge-states">
        <div>
          <dt>Orden</dt>
          <dd>
            <span className="billing-badge billing-closed">
              {statusLabels[order.status]}
            </span>
          </dd>
        </div>
        <div>
          <dt>Cobro</dt>
          <dd>
            <FinancialStatus item={billing} />
          </dd>
        </div>
      </dl>
    </section>
  );

  if (paying)
    return (
      <>
        {identity && (
          <BillingHeading
            title="Registrar "
            accent="cobro"
            detail={(desktop
              ? [customer, order.number]
              : [settlement?.number, order.number]
            )
              .filter(Boolean)
              .join(' · ')}
            back={backTo(identity.listUrl)}
          />
        )}
        <WorkOrderPaymentForm
          key={billing.payments.length + ':' + billing.balance}
          customerCard={customerCard}
          history={billing.payments.length > 0 && history}
          billing={billing}
          full={mode === 'full'}
          items={activeItems}
          hasChecklist={hasChecklist(order.inspection)}
          pending={pending}
          error={error}
          reference={[order.number, customer].filter(Boolean).join(' · ')}
          onMode={(next) => choose(next)}
          onSubmit={pay}
          onSettle={settle}
          onCancel={() => choose(null)}
          onDraftChange={onDraftChange}
          listUrl={identity?.listUrl}
        />
      </>
    );

  const name = settlement?.number ?? order.number;
  const split = name.lastIndexOf('-') + 1;
  const buttons = [
    canPay && (
      <button
        key="pay"
        type="button"
        className="billing-strong"
        disabled={pending}
        onClick={() =>
          choose(settlement || billing.canSettle ? 'full' : 'partial')
        }
      >
        Registrar cobro
      </button>
    ),
    billing.canSettle && !canPay && !settling && (
      <button
        key="settle"
        type="button"
        className="billing-strong"
        disabled={pending}
        onClick={() => choose('full')}
      >
        Generar liquidación
      </button>
    ),
    settlement && !cancelled && (
      <button
        key="supplement"
        type="button"
        className="billing-button"
        disabled={pending}
        onClick={() => {
          setNotice(undefined);
          clearError();
          setSupplementing(true);
        }}
      >
        Agregar complementaria
      </button>
    ),
    identity &&
      canAdjustPayment &&
      (settlement || billing.payments.length > 0) && (
        <button
          key="reset"
          type="button"
          className="billing-button"
          data-danger
          disabled={pending}
          onClick={identity.onReset}
        >
          Restablecer
        </button>
      ),
  ].filter(Boolean);
  const buttonsInHeading = !!identity && desktop;

  return (
    <>
      {identity && (
        <BillingHeading
          title={name.slice(0, split)}
          accent={name.slice(split)}
          detail={(desktop
            ? [customer, order.number]
            : [settlement && order.number, customer]
          )
            .filter(Boolean)
            .join(' · ')}
          back={backTo(identity.listUrl)}
        >
          {buttonsInHeading && buttons.length > 0 && [...buttons].reverse()}
        </BillingHeading>
      )}
      <div className="charge-grid" data-view="detail">
        <div className="charge-main">
          {settling && (
            <SettlementForm
              items={activeItems}
              paid={billing.totalPaid}
              pending={pending}
              error={error}
              onSubmit={settle}
              onCancel={() => choose(null)}
              onDraftChange={onDraftChange}
            />
          )}
          {history}
          {settlement ? (
            <SettlementCard settlement={settlement} total={currentTotal} />
          ) : (
            !settling && (
              <section className="charge-card charge-settlement">
                <h2>Liquidación</h2>
                <p className="billing-note">
                  Esta orden todavía no tiene liquidación.
                </p>
              </section>
            )
          )}
        </div>
        <div className="charge-side">
          <section
            className="charge-card charge-account"
            aria-labelledby="account-heading"
          >
            <div className="charge-card-heading">
              <h2 id="account-heading">Estado de la cuenta</h2>
              {cancelled ? (
                <span className="billing-badge billing-closed">Cancelado</span>
              ) : (
                <FinancialStatus item={billing} />
              )}
            </div>
            {notice?.place === 'account' && noticeBox}
            <BillingSum
              rows={[
                !!settlement && {
                  label: 'Total liquidado',
                  value: pesos(currentTotal),
                },
                {
                  label: settlement ? 'Total cobrado' : 'Anticipos registrados',
                  value: pesos(billing.totalPaid),
                  due: billing.balance === null,
                },
                billing.balance !== null &&
                  (billing.credit !== '0.00'
                    ? {
                        label: 'Saldo a favor',
                        value: pesos(billing.credit),
                        due: true,
                      }
                    : {
                        label: 'Saldo pendiente',
                        value: pesos(billing.balance),
                        due: true,
                      }),
              ]}
            />
            {cancelled && (
              <p className="billing-note">
                La orden está cancelada. No admite nuevos cargos ni cobros.
              </p>
            )}
            {!buttonsInHeading && buttons.length > 0 && (
              <div className="charge-buttons">{buttons}</div>
            )}
          </section>
          {customerCard}
        </div>
      </div>
      {supplementing && settlement && (
        <SupplementDialog
          number={settlement.number}
          previousTotal={currentTotal}
          paid={billing.totalPaid}
          pending={pending}
          error={error}
          onSubmit={settle}
          onCancel={() => {
            clearError();
            setSupplementing(false);
          }}
        />
      )}
    </>
  );
}
