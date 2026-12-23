import { useAnimatedSelection } from '../../../shared/ui/useAnimatedSelection';
import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useLocation, useParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import {
  formatArgentinaDateTime,
  formatDateTime,
  initials,
} from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { DiscardChangesDialog } from '../../../shared/ui/DiscardChangesDialog';
import { useMe } from '../../auth/providers/session';
import { getCustomer } from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { getVehicle } from '../../vehicles/api/vehicles';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import { vehicleMileage, vehicleName } from '../../vehicles/lib/format';
import {
  getWorkOrder,
  type CreatedWorkOrder,
  type WorkOrderDetail,
  type WorkOrderItem,
  type WorkOrderPhoto,
} from '../api/work-orders';
import { WorkOrderHeader, useOrdersBack } from '../components/WorkOrderHeader';
import { WorkOrderDiagnosis } from '../components/WorkOrderDiagnosis';
import { OrderEditor } from '../components/OrderEditor';
import { WorkOrderMechanic } from '../components/WorkOrderMechanic';
import { WorkOrderItems } from '../components/WorkOrderItems';
import { WorkOrderHistory } from '../components/WorkOrderHistory';
import { WorkOrderStatusActions } from '../components/WorkOrderStatusForm';
import { WorkOrderReceptionPanel } from '../components/WorkOrderReceptionPanel';
import { WorkOrderPdf } from '../components/WorkOrderPdf';
import { WorkOrderProgress } from '../components/WorkOrderProgress';
import { WorkOrderSummaryCards } from '../components/WorkOrderSummaryCards';
import { isClosed, statusLabels } from '../lib/status';
import '../styles/work-orders.css';
import '../styles/order-detail.css';

const WorkOrderBillingPanel = lazy(async () => ({
  default: (await import('../components/WorkOrderBilling'))
    .WorkOrderBillingPanel,
}));

import { VehicleInspection } from '../components/VehicleInspection';
const tabs = {
  summary: 'Resumen',
  reception: 'Recepción',
  diagnosis: 'Diagnóstico',
  items: 'Repuestos y servicios',
  billing: 'Liquidación y cobros',
  history: 'Historial',
  pdf: 'PDF',
} as const;
type Section = keyof typeof tabs;

const ordersBack = { to: '/ordenes', label: 'Volver a órdenes' };
export function WorkOrderPage() {
  const back = useOrdersBack();
  const { id = '' } = useParams();
  const { state } = useLocation();
  const { result, retry } = useQuery(getWorkOrder, id);
  const created = state?.createdOrder as CreatedWorkOrder | undefined;
  if (result.status === 'success') {
    return (
      <WorkOrderDetails
        key={id}
        initial={result.data}
        reload={retry}
        created={created?.id === id ? created : undefined}
      />
    );
  }
  return (
    <main className="work-order-page">
      <WorkOrderHeader title="Orden de trabajo" back={back ?? ordersBack} />
      <div className="work-order-content">
        {result.status === 'loading' ? (
          <RecordSkeleton label="Cargando orden…" variant="profile" />
        ) : (
          <VehicleQueryError
            title="No pudimos cargar la orden."
            message={result.message}
            retry={retry}
          />
        )}
      </div>
    </main>
  );
}

function WorkOrderDetails({
  initial,
  created,
  reload,
}: Readonly<{
  initial: WorkOrderDetail;
  created?: CreatedWorkOrder;
  reload: () => void;
}>) {
  const back = useOrdersBack();
  const { state } = useLocation();
  const [order, setOrder] = useState(initial);
  const selection = useAnimatedSelection<HTMLElement>();
  const [section, setSection] = useState<Section>('summary');
  const [editing, setEditing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draftReset, setDraftReset] = useState(0);
  const [inspectionDirty, setInspectionDirty] = useState(false);
  const [billingDirty, setBillingDirty] = useState(false);
  const [receptionDirty, setReceptionDirty] = useState(false);
  const [nextSection, setNextSection] = useState<Section | 'edit'>();
  const [modalDraftForm, setModalDraftForm] = useState<string>();
  const dirty =
    inspectionDirty || receptionDirty || billingDirty || !!modalDraftForm;
  const [feedback, setFeedback] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const paymentOperations = useRef(new Map<string, string>());
  const stockOperations = useRef(new Map<string, string>());
  const me = useMe();
  const has = (permission: string) =>
    me?.permissions.includes(permission) ?? false;
  const open = !isClosed(order.status);
  const canEstimate = has('estimates.manage');
  const canReadBilling = has('pricing.manage');
  const sectionTitle = tabs[section];
  const originalEstimateUrl =
    canEstimate && order.estimate
      ? '/presupuestos/' + encodeURIComponent(order.estimate.id)
      : null;
  const customer = useQuery(getCustomer, order.customerId);
  const vehicle = useQuery(getVehicle, order.vehicleId);
  const client =
    customer.result.status === 'success'
      ? customerName(customer.result.data)
      : undefined;
  const car =
    vehicle.result.status === 'success' ? vehicle.result.data : undefined;
  const vehicleUrl = `/vehiculos/${encodeURIComponent(order.vehicleId)}`;
  const customerUrl = `/clientes/${encodeURIComponent(order.customerId)}`;
  const canOpenPdf = canEstimate || canReadBilling;
  /* La cabecera es la misma en todas las pestañas, como en el artifact; la
     sección se anuncia solo para lectores de pantalla. */
  const heading = (
    <>
      {section !== 'summary' && (
        <span className="ot-hero-separator">{sectionTitle} · </span>
      )}
      <span className="ot-hero-number">{order.number}</span>
      {car && (
        <>
          <span className="ot-hero-separator"> · </span>
          <span className="ot-hero-vehicle">{vehicleName(car)}</span>
        </>
      )}
    </>
  );

  function saved(updated: WorkOrderDetail, message: string) {
    setOrder(updated);
    setRefreshError('');
    setFeedback(message);
  }

  async function refresh() {
    setBusy(true);
    try {
      setOrder(await getWorkOrder(order.id));
      setRefreshError('');
    } catch (error) {
      setRefreshError(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  }

  async function itemAdded(item: WorkOrderItem) {
    setOrder((current) => ({
      ...current,
      items: [...current.items.filter(({ id }) => id !== item.id), item],
    }));
    setFeedback('Carga guardada.');
    await refresh();
  }

  function photoAdded(photo: WorkOrderPhoto) {
    setOrder((current) => ({
      ...current,
      photos: [...(current.photos ?? []), photo],
    }));
  }

  function finishNavigation(next = nextSection) {
    setNextSection(undefined);
    if (next === 'edit') {
      setEditing(true);
    } else if (next) {
      setFeedback('');
      setSection(next);
    }
  }

  function showSection(next: Section | 'edit') {
    if (next === section) return;
    if (dirty) {
      setNextSection(next);
      return;
    }
    finishNavigation(next);
  }

  const draftForm =
    modalDraftForm ??
    (inspectionDirty
      ? 'order-inspection'
      : receptionDirty
        ? 'order-reception'
        : undefined);

  return (
    <main className="work-order-page work-order-details-page">
      <WorkOrderHeader
        className="ot-hero"
        outsideBack
        title={heading}
        back={
          back ??
          (originalEstimateUrl
            ? { to: originalEstimateUrl, label: 'Volver al presupuesto' }
            : ordersBack)
        }
      >
        <span className="ot-hero-code" aria-hidden="true">
          {order.number}
        </span>
        <div className="ot-hero-identity">
          {car && <VehiclePlate plate={car.plate} className="ot-hero-plate" />}
          <p>{[car?.year, client].filter(Boolean).join(' · ')}</p>
        </div>
        <WorkOrderProgress status={order.status} />
        {open && has('workOrders.open') && (
          <button
            className="secondary ot-edit-button"
            disabled={busy}
            onClick={() => showSection('edit')}
            aria-label="Editar orden"
            title="Editar orden"
          >
            <svg
              width="18"
              height="18"
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            >
              <path d="m15 5 4 4M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15Z" />
            </svg>
            <span>Editar orden</span>
          </button>
        )}
      </WorkOrderHeader>
      {section !== 'billing' && (
        <OrderRouteGuard dirty={dirty} busy={busy} formId={draftForm} />
      )}
      {nextSection && (
        <DiscardChangesDialog
          primaryFirst
          busy={busy}
          formId={draftForm}
          onKeepEditing={() => setNextSection(undefined)}
          onDiscard={() => {
            setInspectionDirty(false);
            setReceptionDirty(false);
            setBillingDirty(false);
            setModalDraftForm(undefined);
            if (nextSection === 'edit') setDraftReset((n) => n + 1);
            finishNavigation();
          }}
        />
      )}
      {editing && (
        <OrderEditor
          id={order.id}
          number={order.number}
          onDraftChange={setModalDraftForm}
          onPending={setBusy}
          onClose={() => {
            setModalDraftForm(undefined);
            setEditing(false);
          }}
          onSaved={(updated) => {
            setEditing(false);
            setModalDraftForm(undefined);
            saved(updated, 'Orden actualizada.');
            finishNavigation();
            if (updated.vehicleId === order.vehicleId) vehicle.retry();
          }}
        />
      )}
      {assigning && open && has('workOrders.assign') && (
        <Modal
          title="Asignar mecánico"
          dockedForm
          busy={busy}
          onDismiss={() => setAssigning(false)}
        >
          <WorkOrderMechanic
            order={order}
            onPending={setBusy}
            onCancel={() => setAssigning(false)}
            onSaved={(updated) => {
              setAssigning(false);
              saved(updated, 'Asignación guardada.');
            }}
          />
        </Modal>
      )}
      <div className="work-order-content work-order-detail-tools">
        <nav
          ref={selection}
          className="work-order-switch animated-selection"
          aria-label="Secciones de la orden"
        >
          {(Object.keys(tabs) as (keyof typeof tabs)[])
            .filter((tab) =>
              tab === 'pdf' ? canOpenPdf : tab !== 'billing' || canReadBilling,
            )
            .map((tab) => (
              <button
                type="button"
                key={tab}
                aria-pressed={section === tab}
                ref={(button) => {
                  // En el celular las pestañas se desplazan: la activa queda a la vista.
                  if (section === tab)
                    button?.scrollIntoView?.({
                      block: 'nearest',
                      inline: 'nearest',
                    });
                }}
                disabled={busy}
                onClick={() => showSection(tab)}
              >
                {tabs[tab]}
              </button>
            ))}
        </nav>
        {feedback && <Alert tone="success">{feedback}</Alert>}
        {refreshError && (
          <VehicleQueryError
            title="No pudimos actualizar toda la ficha."
            message={refreshError}
            retry={() => {
              void refresh();
            }}
          />
        )}
      </div>
      {section !== 'summary' && (
        <div
          key={`${section}-${draftReset}`}
          className={`work-order-content${section === 'billing' ? '' : ' work-order-detail-section'}`}
        >
          {section === 'reception' && (
            <WorkOrderReceptionPanel
              order={order}
              canEdit={open && has('workOrders.open')}
              canUpload={open && has('workOrders.diagnose')}
              busy={busy}
              onPending={setBusy}
              onDirty={setReceptionDirty}
              onSaved={(updated) => {
                setReceptionDirty(false);
                saved(updated, 'Recepción guardada.');
                finishNavigation();
              }}
              onPhotoAdded={photoAdded}
            />
          )}
          {section === 'pdf' && <WorkOrderPdf id={order.id} />}
          {section === 'diagnosis' && (
            <WorkOrderDiagnosis
              order={order}
              canEdit={open && has('workOrders.diagnose')}
              onPending={setBusy}
              onDraftChange={setModalDraftForm}
              onSaved={(updated) => {
                saved(updated, 'Diagnóstico guardado.');
                finishNavigation();
              }}
            />
          )}
          {section === 'items' && (
            <WorkOrderItems
              id={order.id}
              items={order.items ?? []}
              canAdd={open && has('inventory.consume')}
              canUseCatalog={has('products.read')}
              canReturn={has('inventory.consume')}
              canAllowNegative={has('inventory.allowNegative')}
              operations={stockOperations}
              onPending={setBusy}
              onDraftChange={setModalDraftForm}
              onAdded={async (item) => {
                await itemAdded(item);
                finishNavigation();
              }}
              onReturned={() => {
                setFeedback('');
                return refresh();
              }}
            />
          )}
          {section === 'billing' && canReadBilling && (
            <Suspense
              fallback={
                <RecordSkeleton
                  label="Cargando liquidación y cobros…"
                  variant="form"
                />
              }
            >
              <WorkOrderBillingPanel
                order={order}
                canRegisterPayment={has('payments.register')}
                canAdjustPayment={has('payments.adjust')}
                paymentOperations={paymentOperations}
                onPending={setBusy}
                onDraftChange={setBillingDirty}
              />
            </Suspense>
          )}
          {section === 'history' && (
            <WorkOrderHistory key={order.editVersion} id={order.id} />
          )}
        </div>
      )}
      {section === 'summary' && (
        <div className="work-order-content work-order-grid work-order-detail work-order-detail-section">
          <div className="work-order-main">
            {created && order.status === 'RECEIVED' && (
              <Alert tone="success">
                Ingreso registrado. La orden quedó en Ingresado.
              </Alert>
            )}
            {created?.warnings?.map((warning) => (
              <Alert key={warning.code} tone="info">
                Posible cliente duplicado. Revisá{' '}
                {warning.matches.map((match, index) => (
                  <span key={match.id}>
                    {index > 0 && ', '}
                    <Link to={`/clientes/${encodeURIComponent(match.id)}`}>
                      {match.name ?? 'Cliente sin nombre'}
                    </Link>
                  </span>
                ))}
                .
              </Alert>
            ))}
            {originalEstimateUrl && order.estimate && (
              <section className="work-order-panel work-order-estimate">
                <h2>Presupuesto de origen</h2>
                <Alert tone="info">
                  <strong>{order.estimate.number}</strong>
                </Alert>
                <Link
                  className="button-link secondary"
                  to={originalEstimateUrl}
                >
                  Ver cotización original
                </Link>
              </section>
            )}
            <section className="work-order-panel">
              <div className="work-order-status-heading">
                <h2 className="work-order-eyebrow">Estado operativo</h2>
              </div>
              <div className="work-order-issue">
                <h3>Descripción del problema</h3>
                <p>{order.reportedIssue}</p>
              </div>
              <dl className="work-order-reception">
                <div>
                  <dt>Fecha de ingreso</dt>
                  <dd>{formatDateTime(order.receivedAt)}</dd>
                </div>
                <div>
                  <dt>Kilometraje</dt>
                  <dd>{vehicleMileage(order.mileage)}</dd>
                </div>
                <div>
                  <dt>Mecánico responsable</dt>
                  <dd>{order.mechanic?.name ?? 'Sin asignar'}</dd>
                </div>
                {order.estimatedDeliveryAt && (
                  <div>
                    <dt>Entrega estimada</dt>
                    <dd>
                      {formatArgentinaDateTime(order.estimatedDeliveryAt)}
                    </dd>
                  </div>
                )}
                {order.finishedAt && (
                  <div>
                    <dt>Finalización</dt>
                    <dd>{formatDateTime(order.finishedAt)}</dd>
                  </div>
                )}
                {order.deliveredAt && (
                  <div>
                    <dt>Entrega</dt>
                    <dd>{formatDateTime(order.deliveredAt)}</dd>
                  </div>
                )}
                {order.cancelledAt && (
                  <div>
                    <dt>Cancelación</dt>
                    <dd>{formatDateTime(order.cancelledAt)}</dd>
                  </div>
                )}
              </dl>
              {created && open && has('workOrders.open') && (
                <button
                  type="button"
                  className="secondary work-order-next"
                  disabled={busy}
                  onClick={() => showSection('reception')}
                >
                  Completar checklist y fotos
                </button>
              )}
              {open &&
                (has('workOrders.assign') ||
                  (has('workOrders.diagnose') && !inspectionDirty)) && (
                  <WorkOrderStatusActions
                    key={order.statusVersion}
                    order={
                      inspectionDirty || !has('workOrders.diagnose')
                        ? { ...order, allowedTransitions: [] }
                        : order
                    }
                    summary
                    onAssign={
                      has('workOrders.assign')
                        ? () => setAssigning(true)
                        : undefined
                    }
                    onPending={setBusy}
                    onReload={reload}
                    onChanged={(updated) =>
                      saved(
                        updated,
                        `Estado actualizado a ${statusLabels[updated.status]}.`,
                      )
                    }
                  />
                )}
              {canEstimate && open && (
                <Link
                  className="button-link secondary work-order-next"
                  to={
                    '/presupuestos/desde-orden/' + encodeURIComponent(order.id)
                  }
                  state={{ orderState: state }}
                >
                  Presupuesto desde OT
                </Link>
              )}
            </section>
            <VehicleInspection
              key={
                order.vehicleId +
                '-' +
                draftReset +
                '-' +
                (order.inspection?.version ?? 0)
              }
              order={order}
              editable={
                open &&
                (me?.role === 'OWNER' ||
                  (me?.role === 'MECHANIC' &&
                    me.user.id === order.mechanic?.id))
              }
              busy={busy}
              onPending={setBusy}
              onDirty={setInspectionDirty}
              onSaved={(updated) => {
                setInspectionDirty(false);
                saved(updated, 'Control general guardado.');
                finishNavigation();
              }}
              reload={reload}
            />
            <section className="work-order-panel work-order-related">
              <h2>Cliente y vehículo</h2>
              <Link className="ot-related-record" to={customerUrl}>
                <span className="ot-related-avatar" aria-hidden="true">
                  {client ? initials(client) : '—'}
                </span>
                <span>
                  <small>Cliente</small>
                  <strong>{client ?? 'Ver cliente'}</strong>
                </span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link className="ot-related-record" to={vehicleUrl}>
                <span>
                  <small>Vehículo</small>
                  <strong>
                    {car ? vehicleName(car) : 'Ver vehículo e historial'}
                  </strong>
                </span>
                {car && <VehiclePlate plate={car.plate} />}
                <span aria-hidden="true">→</span>
              </Link>
              {customer.result.status === 'error' && (
                <VehicleQueryError
                  title="No pudimos cargar el cliente."
                  message={customer.result.message}
                  retry={customer.retry}
                />
              )}
              {vehicle.result.status === 'error' && (
                <VehicleQueryError
                  title="No pudimos cargar el vehículo."
                  message={vehicle.result.message}
                  retry={vehicle.retry}
                />
              )}
            </section>
            <WorkOrderSummaryCards
              order={order}
              canReadBilling={canReadBilling}
              onOpenBilling={() => showSection('billing')}
              onOpenItems={() => showSection('items')}
            />
            <section className="work-order-panel work-order-activity">
              <h2 className="work-order-eyebrow">Actividad de la orden</h2>
              <p>
                <strong>{formatDateTime(order.createdAt)}</strong>
              </p>
              <p>
                {me?.user.id === order.createdById
                  ? `${me.user.name} registró el ingreso.`
                  : 'Se registró el ingreso.'}
              </p>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}

function OrderRouteGuard({
  dirty,
  busy,
  formId,
}: Readonly<{ dirty: boolean; busy: boolean; formId?: string }>) {
  const blocker = useBlocker(dirty || busy);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!dirty && !busy && saving && blocker.state === 'blocked')
      blocker.proceed();
  }, [dirty, busy, saving, blocker]);

  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  if (blocker.state !== 'blocked') return null;
  return (
    <DiscardChangesDialog
      primaryFirst
      busy={busy}
      formId={formId}
      onSave={() => {
        setSaving(true);
        const form = formId && document.getElementById(formId);
        if (form instanceof HTMLFormElement) form.requestSubmit();
      }}
      onKeepEditing={() => {
        setSaving(false);
        blocker.reset();
      }}
      onDiscard={blocker.proceed}
    />
  );
}
