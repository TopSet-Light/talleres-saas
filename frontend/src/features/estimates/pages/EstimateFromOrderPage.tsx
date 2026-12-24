import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useUnsavedEstimate } from '../lib/useUnsavedEstimate';
import { recommendations } from '../../work-orders/lib/inspection';
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { TextAreaField } from '../../../shared/ui/TextAreaField';
import { getCustomer } from '../../customers/api/customers';
import { getVehicle } from '../../vehicles/api/vehicles';
import {
  getWorkOrder,
  orderPath,
  type WorkOrderDetail,
} from '../../work-orders/api/work-orders';
import { isClosed } from '../../work-orders/lib/status';
import { createEstimateFromOrder } from '../api/estimates';
import {
  EstimateError,
  EstimateLayout,
  EstimateLoadError,
  estimateUrl,
} from '../components/EstimateLayout';
import { vehicleLabel } from '../lib/format';
import { DiscardChangesDialog } from '../../../shared/ui/DiscardChangesDialog';

/** El popup se abre desde la orden: al cerrarlo se vuelve a ella. */
function FromOrderDialog({
  orderId,
  number,
  description,
  busy = false,
  children,
}: Readonly<{
  orderId: string;
  number?: string;
  description?: string;
  busy?: boolean;
  children: (dismiss: () => void) => ReactNode;
}>) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const back = orderPath(orderId);
  // La orden recupera el regreso al tablero o a la liquidación.
  const orderState: unknown = state?.orderState;
  const dismiss = () => void navigate(back, { state: orderState });
  return (
    <EstimateLayout
      title="Nuevo "
      accent="presupuesto"
      long
      eyebrow={number && 'Desde la ' + number}
      back={{ to: back, label: 'Volver a la orden', state: orderState }}
    >
      <Modal
        title="Presupuesto desde OT"
        eyebrow="Presupuestos"
        description={description}
        busy={busy}
        onDismiss={dismiss}
      >
        {children(dismiss)}
      </Modal>
    </EstimateLayout>
  );
}

export function EstimateFromOrderPage() {
  const { orderId = '' } = useParams();
  const { result, retry } = useQuery(getWorkOrder, orderId);
  if (result.status === 'success' && !isClosed(result.data.status)) {
    return <EstimateFromOrderForm key={orderId} order={result.data} />;
  }
  return (
    <FromOrderDialog orderId={orderId}>
      {(dismiss) => (
        <>
          {result.status === 'loading' && (
            <RecordSkeleton label="Cargando orden de trabajo…" variant="form" />
          )}
          {result.status === 'error' && (
            <EstimateLoadError
              card={false}
              title="No pudimos cargar la orden."
              message={result.message}
              retry={retry}
            />
          )}
          {result.status === 'success' && (
            <p className="workspace-modal-message">
              Para crear un presupuesto desde una OT, la orden tiene que estar
              abierta.
            </p>
          )}
          <div className="workspace-modal-actions">
            <button type="button" className="secondary" onClick={dismiss}>
              Volver a la orden
            </button>
          </div>
        </>
      )}
    </FromOrderDialog>
  );
}

function EstimateFromOrderForm({
  order,
}: Readonly<{ order: WorkOrderDetail }>) {
  const navigate = useNavigate();
  const formId = useId();
  const customer = useQuery(getCustomer, order.customerId);
  const vehicle = useQuery(getVehicle, order.vehicleId);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const client =
    customer.result.status === 'success'
      ? (customer.result.data.name ?? customer.result.data.phone)
      : '';
  const car =
    vehicle.result.status === 'success'
      ? vehicleLabel(vehicle.result.data)
      : '';
  const ready =
    customer.result.status === 'success' && vehicle.result.status === 'success';
  const baseNotes = (order.diagnosis?.trim() || order.reportedIssue).slice(
    0,
    2000,
  );
  const suggestions = recommendations(order.inspection);
  const [notes, setNotes] = useState(baseNotes);

  const { blocker, markSaved } = useUnsavedEstimate(notes !== baseNotes, busy);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || !ready) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    try {
      const draft = await createEstimateFromOrder(
        order.id,
        notes === baseNotes ? undefined : notes,
      );
      if (markSaved()) return;
      await navigate(estimateUrl(draft.id), {
        replace: true,
        state: { savedEstimateId: draft.id },
      });
    } catch (cause) {
      setMessage(toApiError(cause).message);
      blocker.reset?.();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <FromOrderDialog
      orderId={order.id}
      number={order.number}
      description={[order.number, car, client].filter(Boolean).join(' · ')}
      busy={busy}
    >
      {(dismiss) => (
        <>
          <form
            id={formId}
            className="quote-dialog-form"
            aria-busy={busy}
            onSubmit={(event) => void create(event)}
          >
            <p className="workspace-modal-message">
              El borrador conserva el cliente, el vehículo y el vínculo con la
              orden. Los conceptos se agregan después.
            </p>
            {customer.result.status === 'error' && (
              <EstimateLoadError
                card={false}
                title="No pudimos cargar el cliente."
                message={customer.result.message}
                retry={customer.retry}
              />
            )}
            {vehicle.result.status === 'error' && (
              <EstimateLoadError
                card={false}
                title="No pudimos cargar el vehículo."
                message={vehicle.result.message}
                retry={vehicle.retry}
              />
            )}
            {(customer.result.status === 'loading' ||
              vehicle.result.status === 'loading') && (
              <RecordSkeleton
                label="Cargando cliente y vehículo…"
                variant="compact"
              />
            )}
            {ready && (
              <>
                <div className="quote-fields">
                  <Field
                    label="Cliente"
                    name="linkedCustomer"
                    value={client}
                    readOnly
                  />
                  <Field
                    label="Vehículo"
                    name="linkedVehicle"
                    value={car}
                    readOnly
                  />
                </div>
                <TextAreaField
                  label="Observaciones del borrador"
                  name="notes"
                  rows={4}
                  maxLength={2000}
                  disabled={busy}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
                {suggestions.length > 0 && (
                  <div className="quote-suggestions">
                    <h3>Recomendaciones del control</h3>
                    {suggestions.map((line) => (
                      <button
                        key={line}
                        type="button"
                        className="secondary"
                        disabled={
                          busy ||
                          notes.includes(line) ||
                          notes.length + line.length + 1 > 2000
                        }
                        onClick={() =>
                          setNotes([notes, line].filter(Boolean).join('\n'))
                        }
                      >
                        + {line}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            {message && (
              <EstimateError
                title="No pudimos guardar el borrador."
                message={message}
              />
            )}
            <div className="workspace-modal-actions">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={dismiss}
              >
                Cancelar
              </button>
              <button type="submit" disabled={busy || !ready}>
                {busy ? 'Guardando…' : 'Guardar borrador'}
              </button>
            </div>
          </form>
          {blocker.state === 'blocked' && (
            <DiscardChangesDialog
              busy={busy}
              formId={formId}
              onKeepEditing={blocker.reset}
              onDiscard={blocker.proceed}
            />
          )}
        </>
      )}
    </FromOrderDialog>
  );
}
