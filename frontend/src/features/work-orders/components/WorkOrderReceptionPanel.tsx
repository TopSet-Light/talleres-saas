import type { SubmitEvent } from 'react';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { Field } from '../../../shared/ui/Field';
import {
  maxPhotoKb,
  PhotoPreview,
  PhotoUpload,
} from '../../../shared/ui/PhotoEvidence';
import {
  addWorkOrderPhoto,
  saveWorkOrderReception,
  workOrderPhotoUrl,
  type WorkOrderDetail,
  type WorkOrderPhoto,
  type WorkOrderReception,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderMutationError } from './WorkOrderMutationError';

const fuelLabels = {
  EMPTY: 'Vacío',
  QUARTER: '¼ tanque',
  HALF: '½ tanque',
  THREE_QUARTERS: '¾ tanque',
  FULL: 'Lleno',
} satisfies Record<NonNullable<WorkOrderReception['fuelLevel']>, string>;

const timeZone = 'America/Argentina/Buenos_Aires';
const receptionTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone,
  dateStyle: 'short',
  timeStyle: 'short',
});
const receptionOffset = new Intl.DateTimeFormat('en', {
  timeZone,
  timeZoneName: 'longOffset',
});

const toLocalInput = (instant: string) =>
  receptionTime.format(new Date(instant)).replace(' ', 'T');

function estimatedDelivery(value: string, savedValue: string | null) {
  if (!value) return null;
  if (savedValue && value === toLocalInput(savedValue)) return savedValue;
  const local = `${value}:00`;
  const offset = receptionOffset
    .formatToParts(new Date(`${local}Z`))
    .find(({ type }) => type === 'timeZoneName')
    ?.value.slice(3);
  return `${local}${offset || 'Z'}`;
}

export function WorkOrderReceptionPanel({
  order,
  canEdit,
  canUpload,
  busy,
  onPending,
  onSaved,
  onPhotoAdded,
}: Readonly<{
  order: WorkOrderDetail;
  canEdit: boolean;
  canUpload: boolean;
  busy: boolean;
  onPending: (pending: boolean) => void;
  onSaved: (order: WorkOrderDetail) => void;
  onPhotoAdded: (photo: WorkOrderPhoto) => void;
}>) {
  const photos = order.photos ?? [];
  return (
    <div className="work-order-main work-order-edit-panel">
      <section className="work-order-panel">
        <h2>Checklist de recepción</h2>
        {canEdit ? (
          <ReceptionForm
            order={order}
            busy={busy}
            onPending={onPending}
            onSaved={onSaved}
          />
        ) : (
          <dl className="work-order-checklist">
            <div>
              <dt>Entrega estimada</dt>
              <dd>
                {order.estimatedDeliveryAt
                  ? formatArgentinaDateTime(order.estimatedDeliveryAt)
                  : 'Sin informar'}
              </dd>
            </div>
            <div>
              <dt>Combustible</dt>
              <dd>
                {order.fuelLevel ? fuelLabels[order.fuelLevel] : 'Sin informar'}
              </dd>
            </div>
            <div>
              <dt>Daños y accesorios</dt>
              <dd>{order.damages ?? 'Sin informar'}</dd>
            </div>
            <div>
              <dt>Pertenencias</dt>
              <dd>{order.belongings ?? 'Sin informar'}</dd>
            </div>
          </dl>
        )}
      </section>
      <section className="work-order-panel">
        <h2>Fotos de la orden</h2>
        {photos.length ? (
          <ul className="work-order-photo-grid">
            {photos.map(({ id }, index) => (
              <li key={id}>
                <PhotoPreview
                  url={workOrderPhotoUrl(order.id, id)}
                  label={`Foto ${index + 1} de la orden`}
                  errorClassName="work-order-photo-error"
                />
              </li>
            ))}
          </ul>
        ) : (
          <p>Sin fotos adjuntas.</p>
        )}
        {canUpload &&
          (photos.length >= 20 ? (
            <p>La orden llegó al límite de 20 fotos.</p>
          ) : (
            <>
              <p className="muted">
                JPEG, PNG o WebP, hasta {maxPhotoKb} KB por foto. Máximo 20
                fotos por orden.
              </p>
              <PhotoUpload
                className="work-order-main"
                actionsClassName="work-order-actions"
                disabled={busy}
                onPending={onPending}
                upload={async (photo) =>
                  onPhotoAdded(await addWorkOrderPhoto(order.id, photo))
                }
              />
            </>
          ))}
      </section>
    </div>
  );
}

function ReceptionForm({
  order,
  busy,
  onPending,
  onSaved,
}: Readonly<{
  order: WorkOrderDetail;
  busy: boolean;
  onPending: (pending: boolean) => void;
  onSaved: (order: WorkOrderDetail) => void;
}>) {
  const { run, pending, error } = useWorkOrderMutation(onPending);
  const savedEstimate = order.estimatedDeliveryAt;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const delivery = String(data.get('estimatedDeliveryAt'));
    const fuel = data.get('fuelLevel') as WorkOrderReception['fuelLevel'];
    const damages = String(data.get('damages')).trim();
    const belongings = String(data.get('belongings')).trim();
    void run(async () => {
      const updated = await saveWorkOrderReception(order.id, {
        estimatedDeliveryAt: estimatedDelivery(delivery, savedEstimate),
        fuelLevel: fuel || null,
        damages: damages || null,
        belongings: belongings || null,
      });
      onSaved(updated);
    });
  }

  return (
    <form onSubmit={submit}>
      <fieldset
        className="work-order-main"
        disabled={busy}
        key={order.receptionUpdatedAt}
      >
        <Field
          name="estimatedDeliveryAt"
          label="Fecha estimada de entrega"
          type="datetime-local"
          min={toLocalInput(order.receivedAt)}
          defaultValue={savedEstimate ? toLocalInput(savedEstimate) : ''}
          hint="Hora de Argentina."
        />
        <label className="field">
          Combustible
          <select name="fuelLevel" defaultValue={order.fuelLevel ?? ''}>
            <option value="">Sin informar</option>
            {Object.entries(fuelLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Daños y accesorios
          <textarea
            name="damages"
            rows={2}
            maxLength={1000}
            defaultValue={order.damages ?? ''}
          />
        </label>
        <label className="field">
          Pertenencias
          <textarea
            name="belongings"
            rows={2}
            maxLength={1000}
            defaultValue={order.belongings ?? ''}
          />
        </label>
        <WorkOrderMutationError error={error} />
        <button className="work-order-next" type="submit">
          {pending ? 'Guardando…' : 'Guardar recepción'}
        </button>
      </fieldset>
    </form>
  );
}
