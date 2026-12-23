import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import {
  useCallback,
  useEffect,
  useId,
  useState,
  type SubmitEvent,
} from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { DiscardChangesDialog } from '../../../shared/ui/DiscardChangesDialog';
import { Modal } from '../../../shared/ui/Modal';
import { Field } from '../../../shared/ui/Field';
import { RecordLookup } from '../../../shared/ui/RecordLookup';
import { Alert } from '../../../shared/ui/Alert';
import { getCustomer, listCustomers } from '../../customers/api/customers';
import { getVehicle } from '../../vehicles/api/vehicles';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  editWorkOrder,
  getWorkOrder,
  listMechanics,
  type WorkOrderDetail,
  type OrderEdit,
} from '../api/work-orders';
import {
  customerLabel,
  vehicleLabel,
  listActiveVehicles,
  type IntakeCustomer,
  type IntakeVehicle,
} from '../lib/intake';
import { toLocalInput, orderInstant } from '../lib/orderTime';
import { isClosed } from '../lib/status';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderMutationError } from './WorkOrderMutationError';
import { WorkOrderStatusBadge } from './WorkOrderHeader';
import '../styles/editor.css';

type Props = {
  id: string;
  number: string;
  onClose: () => void;
  onDraftChange?: (formId: string | undefined) => void;
  onPending?: (busy: boolean) => void;
  onSaved: (order: WorkOrderDetail) => void;
};
async function loadEditor(id: string) {
  const order = await getWorkOrder(id);
  const [customer, vehicle, mechanics] = await Promise.all([
    getCustomer(order.customerId),
    getVehicle(order.vehicleId),
    listMechanics(),
  ]);
  return { order, customer, vehicle, mechanics };
}

export function OrderEditor(props: Readonly<Props>) {
  const { result, retry } = useQuery(loadEditor, props.id);
  const title = 'Editar orden · ' + props.number;
  if (result.status === 'success' && !isClosed(result.data.order.status))
    return (
      <EditForm
        initial={result.data}
        title={title}
        onClose={props.onClose}
        onSaved={props.onSaved}
        onDraftChange={props.onDraftChange}
        onPending={props.onPending}
      />
    );
  return (
    <Modal
      title={title}
      size="form"
      dockedForm
      busy={false}
      onDismiss={props.onClose}
    >
      {result.status === 'loading' ? (
        <RecordSkeleton label="Cargando orden…" variant="form" />
      ) : result.status === 'error' ? (
        <VehicleQueryError
          title="No pudimos cargar la orden."
          message={result.message}
          retry={retry}
        />
      ) : (
        <Alert tone="error">La orden ya está cerrada.</Alert>
      )}
    </Modal>
  );
}

async function activeCustomers(q: string) {
  return (await listCustomers(q)).filter((c) => c.active);
}

function EditForm({
  initial,
  title,
  onClose,
  onSaved,
  onDraftChange,
  onPending,
}: Readonly<
  Pick<Props, 'onClose' | 'onSaved' | 'onDraftChange' | 'onPending'> & {
    title: string;
    initial: Awaited<ReturnType<typeof loadEditor>>;
  }
>) {
  const { order, mechanics } = initial;
  const formId = useId();
  const [confirming, setConfirming] = useState(false);
  const [customer, setCustomer] = useState<IntakeCustomer | undefined>(
    initial.customer,
  );
  const [vehicle, setVehicle] = useState<IntakeVehicle | undefined>(
    initial.vehicle,
  );
  const [mileage, setMileage] = useState(String(order.mileage));
  const [issue, setIssue] = useState(order.reportedIssue);
  const [received, setReceived] = useState(toLocalInput(order.receivedAt));
  const [delivery, setDelivery] = useState(
    order.estimatedDeliveryAt ? toLocalInput(order.estimatedDeliveryAt) : '',
  );
  const [mechanicId, setMechanic] = useState(order.mechanic?.id ?? '');
  const [reason, setReason] = useState('');
  const { run, pending, error } = useWorkOrderMutation(onPending);
  const ready = order.status === 'READY_FOR_DELIVERY';
  const locked = !!order.identityLock || order.status !== 'RECEIVED';
  const searchVehicles = useCallback(
    async (q: string) =>
      (await listActiveVehicles(q)).filter(
        (v) => v.customerId === customer?.id,
      ),
    [customer?.id],
  );
  const changes: Partial<OrderEdit> = {};
  if (customer?.id !== order.customerId) changes.customerId = customer?.id;
  if (vehicle?.id !== order.vehicleId) changes.vehicleId = vehicle?.id;
  if (!mileage || Number(mileage) !== order.mileage)
    changes.mileage = Number(mileage);
  if (issue.trim() !== order.reportedIssue)
    changes.reportedIssue = issue.trim();
  const receivedAt = orderInstant(received, order.receivedAt);
  const estimated = orderInstant(delivery, order.estimatedDeliveryAt);
  if (receivedAt !== order.receivedAt)
    changes.receivedAt = receivedAt ?? undefined;
  if (estimated !== order.estimatedDeliveryAt)
    changes.estimatedDeliveryAt = estimated;
  if (mechanicId !== (order.mechanic?.id ?? ''))
    changes.mechanicId = mechanicId || null;
  const changed = Object.keys(changes).length > 0;
  const dirty = changed || Boolean(reason);
  useEffect(() => {
    onDraftChange?.(dirty ? formId : undefined);
  }, [dirty, formId, onDraftChange]);
  const dateError =
    receivedAt && estimated && Date.parse(estimated) < Date.parse(receivedAt)
      ? 'La entrega estimada no puede ser anterior al ingreso.'
      : undefined;
  const valid =
    changed &&
    customer &&
    vehicle &&
    issue.trim() &&
    mileage &&
    receivedAt &&
    !dateError &&
    reason.trim();
  function dismiss() {
    if (pending) return;
    if (changed || reason) setConfirming(true);
    else onClose();
  }
  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const version = order.editVersion;
    if (!valid || version === undefined) return;
    void run(async () =>
      onSaved(
        await editWorkOrder(order.id, {
          ...changes,
          version,
          reason: reason.trim(),
        }),
      ),
    );
  }
  return (
    <>
      <Modal
        title={title}
        size="form"
        dockedForm
        busy={pending}
        onDismiss={dismiss}
      >
        <form id={formId} className="ot-editor" onSubmit={submit}>
          <fieldset disabled={pending}>
            <div className="ot-editor-wide ot-edit-meta">
              <WorkOrderStatusBadge status={order.status} />
              <span>Horarios de Argentina</span>
            </div>
            {ready && (
              <p className="ot-editor-wide">
                En esta etapa solo podés cambiar el mecánico y la entrega
                estimada.
              </p>
            )}
            {customer ? (
              <Selection
                label="Cliente"
                value={customerLabel(customer)}
                onChange={
                  locked
                    ? undefined
                    : () => {
                        setCustomer(undefined);
                        setVehicle(undefined);
                      }
                }
              />
            ) : (
              <RecordLookup
                label="Cliente"
                display={customerLabel}
                search={activeCustomers}
                placeholder="Nombre, teléfono o DNI"
                onSelect={setCustomer}
              />
            )}
            {vehicle ? (
              <Selection
                label="Vehículo"
                value={vehicleLabel(vehicle)}
                onChange={locked ? undefined : () => setVehicle(undefined)}
              />
            ) : customer ? (
              <RecordLookup
                label="Vehículo"
                display={vehicleLabel}
                search={searchVehicles}
                placeholder="Patente, VIN, marca o modelo"
                onSelect={setVehicle}
              />
            ) : (
              <Field
                name="vehicle"
                label="Vehículo"
                disabled
                placeholder="Elegí primero un cliente"
              />
            )}
            {locked && !ready && (
              <p className="ot-editor-wide">
                Cliente y vehículo bloqueados. {order.identityLock}
              </p>
            )}
            <Field
              label="Fecha de ingreso"
              name="receivedAt"
              type="datetime-local"
              required
              readOnly={ready}
              value={received}
              onChange={(e) => setReceived(e.target.value)}
            />
            <Field
              label="Entrega estimada"
              name="estimatedDeliveryAt"
              type="datetime-local"
              value={delivery}
              min={received}
              onChange={(e) => setDelivery(e.target.value)}
              error={dateError}
            />
            <Field
              label="Kilometraje de la visita"
              name="mileage"
              type="number"
              required
              min={0}
              max={2147483647}
              step={1}
              readOnly={ready}
              value={mileage}
              onChange={(e) => setMileage(e.target.value)}
            />
            <label className="field">
              Mecánico responsable
              <select
                value={mechanicId}
                onChange={(e) => setMechanic(e.target.value)}
              >
                <option value="">Sin asignar</option>
                {order.mechanic &&
                  !mechanics.some((m) => m.id === order.mechanic?.id) && (
                    <option value={order.mechanic.id} disabled>
                      {order.mechanic.name} (inactivo)
                    </option>
                  )}
                {mechanics.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field ot-editor-wide">
              Problema informado
              <textarea
                required
                readOnly={ready}
                rows={3}
                maxLength={2000}
                value={issue}
                onChange={(e) => setIssue(e.target.value)}
              />
            </label>
            <label className="field ot-editor-wide">
              Motivo de la modificación
              <textarea
                required
                rows={2}
                maxLength={500}
                value={reason}
                placeholder="Explicá el cambio para el historial"
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          </fieldset>
          <WorkOrderMutationError error={error} />
          <footer>
            <button
              type="submit"
              className="primary"
              disabled={pending || !valid || order.editVersion === undefined}
            >
              {pending ? 'Guardando…' : 'Guardar cambios'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={dismiss}
            >
              Cancelar
            </button>
          </footer>
        </form>
      </Modal>
      {confirming && (
        <DiscardChangesDialog
          primaryFirst
          busy={pending}
          formId={formId}
          onKeepEditing={() => setConfirming(false)}
          onDiscard={onClose}
        />
      )}
    </>
  );
}

function Selection({
  label,
  value,
  onChange,
}: Readonly<{ label: string; value: string; onChange?: () => void }>) {
  return (
    <div className="ot-edit-selection">
      <div>
        <strong>{label}</strong>
        <span>{value}</span>
      </div>
      {onChange && (
        <button
          type="button"
          className="secondary"
          aria-label={'Cambiar ' + label.toLowerCase()}
          onClick={onChange}
        >
          Cambiar
        </button>
      )}
    </div>
  );
}
