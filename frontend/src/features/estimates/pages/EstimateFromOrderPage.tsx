import { useUnsavedEstimate } from '../lib/useUnsavedEstimate';
import { recommendations } from '../../work-orders/lib/inspection';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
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
  estimateUrl,
} from '../components/EstimateLayout';
import { vehicleLabel } from '../lib/format';
import { UnsavedEstimateDialog } from '../components/UnsavedEstimateDialog';

export function EstimateFromOrderPage() {
  const { orderId = '' } = useParams();
  const { result, retry } = useQuery(getWorkOrder, orderId);
  const back = { to: orderPath(orderId), label: 'Volver a la OT' };
  if (result.status === 'success' && !isClosed(result.data.status)) {
    return <EstimateFromOrderForm key={orderId} order={result.data} />;
  }
  return (
    <EstimateLayout
      title="Presupuesto desde OT"
      section="Cotizaciones / Nuevo desde orden"
      back={back}
    >
      {result.status === 'loading' && (
        <output>Cargando orden de trabajo…</output>
      )}
      {result.status === 'error' && (
        <EstimateError
          title="No pudimos cargar la orden."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <Alert tone="info">
          Para crear un presupuesto desde una OT, la orden tiene que estar
          abierta.
        </Alert>
      )}
    </EstimateLayout>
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
  const back = { to: orderPath(order.id), label: 'Volver a la OT' };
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
    <EstimateLayout
      title="Presupuesto desde OT"
      section="Cotizaciones / Nuevo desde orden"
      subtitle={[order.number, car, client].filter(Boolean).join(' · ')}
      back={back}
    >
      <div className="estimate-grid">
        <form
          id={formId}
          className="estimate-panel estimate-origin"
          aria-busy={busy}
          onSubmit={(event) => void create(event)}
        >
          <h2>Detalle</h2>
          <Alert tone="info">
            <strong>Presupuesto desde OT</strong>
            <p>
              El borrador conserva el cliente, el vehículo y el vínculo con la
              orden de origen. Podés agregar los conceptos después de guardarlo.
            </p>
          </Alert>
          {customer.result.status === 'error' && (
            <EstimateError
              title="No pudimos cargar el cliente."
              message={customer.result.message}
              retry={customer.retry}
            />
          )}
          {vehicle.result.status === 'error' && (
            <EstimateError
              title="No pudimos cargar el vehículo."
              message={vehicle.result.message}
              retry={vehicle.retry}
            />
          )}
          {(customer.result.status === 'loading' ||
            vehicle.result.status === 'loading') && (
            <output>Cargando cliente y vehículo…</output>
          )}
          {ready && (
            <>
              <Field
                label="Contacto vinculado"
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
              <div className="estimate-origin-notes">
                <h3>Observaciones del borrador</h3>
                {suggestions.length ? (
                  <>
                    <textarea
                      aria-label="Observaciones del borrador"
                      rows={5}
                      maxLength={2000}
                      disabled={busy}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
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
                        Agregar recomendación · {line}
                      </button>
                    ))}
                  </>
                ) : (
                  <p className="estimate-multiline">{notes}</p>
                )}
              </div>
            </>
          )}
          {message && (
            <EstimateError
              title="No pudimos guardar el borrador."
              message={message}
            />
          )}
          <div className="estimate-actions">
            <button type="submit" disabled={busy || !ready}>
              {busy ? 'Guardando…' : 'Guardar borrador'}
            </button>
            <Link
              className="button-link"
              to={back.to}
              aria-disabled={busy}
              onClick={(event) => {
                if (busy) event.preventDefault();
              }}
            >
              Cancelar
            </Link>
          </div>
        </form>
      </div>
      {blocker.state === 'blocked' && (
        <UnsavedEstimateDialog
          busy={busy}
          formId={formId}
          onKeepEditing={blocker.reset}
          onDiscard={blocker.proceed}
        />
      )}
    </EstimateLayout>
  );
}
