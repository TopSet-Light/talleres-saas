import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { type SubmitEvent, useId, useState } from 'react';
import { Link } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { initials } from '../../../shared/lib/format';
import { useSuccessNotice } from '../../../shared/ui/Alert';
import { DraftFormModal } from '../../../shared/ui/DraftFormModal';
import {
  getCustomer,
  listCustomers,
  type CustomerSummary,
} from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import {
  changeVehicleOwner,
  getVehicleOwnership,
  type VehicleOwnershipPeriod,
} from '../api/vehicles';
import { VehicleOwnerSelect } from './VehicleOwnerSelect';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';

const periodDate = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Argentina/Buenos_Aires',
});

export function VehicleOwnership({
  vehicleId,
  vehicleLabel,
  customerId,
  canWrite,
}: Readonly<{
  vehicleId: string;
  vehicleLabel: string;
  customerId: string;
  canWrite: boolean;
}>) {
  const [changedOwner, setChangedOwner] = useState<CustomerSummary>();
  const notify = useSuccessNotice();
  const [editing, setEditing] = useState(false);
  const { result: loadedOwner, retry: retryOwner } = useQuery(
    getCustomer,
    customerId,
  );
  const { result: periods, retry: retryPeriods } = useQuery(
    getVehicleOwnership,
    vehicleId,
  );
  const owner =
    changedOwner ??
    (loadedOwner.status === 'success' ? loadedOwner.data : undefined);
  const previous =
    periods.status === 'success'
      ? periods.data.filter((period) => period.endedAt !== null)
      : [];
  const current =
    periods.status === 'success'
      ? periods.data.find(
          (period) =>
            period.endedAt === null && period.customerId === owner?.id,
        )
      : undefined;

  return (
    <>
      <section
        className="record-card vehicle-owner"
        aria-labelledby="vehicle-owner-title"
      >
        <h2 id="vehicle-owner-title">Titularidad</h2>
        {owner ? (
          <div className="vehicle-owner-current">
            <span className="record-avatar" aria-hidden="true">
              {initials(customerName(owner))}
            </span>
            <div>
              <Link to={`/clientes/${encodeURIComponent(owner.id)}#vehiculos`}>
                {customerName(owner)}
              </Link>
              <p className="record-caption">
                {current ? (
                  <>
                    Titular desde el <PeriodDate date={current.startedAt} />
                  </>
                ) : (
                  'Titular actual'
                )}
              </p>
            </div>
          </div>
        ) : loadedOwner.status === 'error' ? (
          <RecordLoadError
            title="No pudimos cargar el titular."
            message={loadedOwner.message}
            retry={retryOwner}
          />
        ) : (
          <RecordSkeleton label="Cargando titular…" variant="compact" />
        )}
        {canWrite && owner && (
          <button
            className="secondary"
            type="button"
            aria-haspopup="dialog"
            onClick={() => setEditing(true)}
          >
            Cambiar titular
          </button>
        )}

        {periods.status === 'loading' && (
          <RecordSkeleton
            label="Cargando períodos de titularidad…"
            variant="compact"
          />
        )}
        {periods.status === 'error' && (
          <RecordLoadError
            title="No pudimos cargar los períodos de titularidad."
            message={periods.message}
            retry={retryPeriods}
          />
        )}
        {periods.status === 'success' &&
          (previous.length ? (
            <PreviousOwnership periods={previous} />
          ) : (
            <p className="record-caption">Sin titulares anteriores.</p>
          ))}
      </section>
      {editing && owner && (
        <ChangeOwnerDialog
          vehicleId={vehicleId}
          vehicleLabel={vehicleLabel}
          owner={owner}
          since={current?.startedAt}
          onDismiss={() => setEditing(false)}
          onChanged={(customer) => {
            setChangedOwner(customer);
            setEditing(false);
            notify('Titular actualizado.');
            retryPeriods();
          }}
        />
      )}
    </>
  );
}

function ChangeOwnerDialog({
  vehicleId,
  vehicleLabel,
  owner,
  since,
  onDismiss,
  onChanged,
}: Readonly<{
  vehicleId: string;
  vehicleLabel: string;
  owner: CustomerSummary;
  since?: string;
  onDismiss: () => void;
  onChanged: (customer: CustomerSummary) => void;
}>) {
  const formId = useId();
  const [selected, setSelected] = useState<CustomerSummary>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function confirm(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || saving) return;
    setSaving(true);
    setError('');
    try {
      await changeVehicleOwner(vehicleId, selected.id);
      onChanged(selected);
    } catch (failure) {
      const api = toApiError(failure);
      setError(api.fields.customerId ?? api.message);
      setSaving(false);
    }
  }

  const currentOwner = (
    <div className="vehicle-transfer-party">
      <span>Titular actual</span>
      <strong>{customerName(owner)}</strong>
      {since && (
        <small>
          Desde el <PeriodDate date={since} />
        </small>
      )}
    </div>
  );

  return (
    <DraftFormModal
      formId={formId}
      title="Cambiar titular"
      eyebrow="Vehículos"
      description={vehicleLabel}
      busy={saving}
      hasDraft={Boolean(selected)}
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form
          id={formId}
          className="vehicle-dialog-form"
          onSubmit={confirm}
          noValidate
        >
          {!selected && currentOwner}
          <fieldset disabled={saving}>
            <VehicleOwnerSelect
              label="Nuevo titular"
              value={selected?.id ?? ''}
              excludeCustomerId={owner.id}
              onChange={(_id, customer) => {
                setSelected(customer);
                setError('');
              }}
            />
          </fieldset>
          {!selected && (
            <p className="field-hint">
              Buscá por nombre o teléfono entre los clientes activos.
            </p>
          )}
          {selected && (
            <>
              <div className="vehicle-transfer">
                {currentOwner}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  width="22"
                  height="22"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
                <div className="vehicle-transfer-party" data-next>
                  <span>Nuevo titular</span>
                  <strong>{customerName(selected)}</strong>
                  <small>{selected.phone}</small>
                </div>
              </div>
              <p className="workspace-modal-message">
                Las órdenes ya cargadas conservan su cliente.{' '}
                {customerName(owner)} queda en «Titulares anteriores».
              </p>
            </>
          )}
          {error && (
            <p role="alert" className="alert alert-error">
              {error}
            </p>
          )}
          <div className="workspace-modal-actions">
            <button
              className="secondary"
              type="button"
              disabled={saving}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            <button type="submit" disabled={!selected || saving}>
              {saving ? 'Cambiando…' : 'Confirmar cambio'}
            </button>
          </div>
        </form>
      )}
    </DraftFormModal>
  );
}

function PreviousOwnership({
  periods,
}: Readonly<{ periods: VehicleOwnershipPeriod[] }>) {
  const { result, retry } = useQuery(listCustomers, '');
  const customers =
    result.status === 'success'
      ? new Map(result.data.map((customer) => [customer.id, customer]))
      : undefined;
  return (
    <div className="vehicle-ownership-periods">
      <h3>Titulares anteriores</h3>
      {result.status === 'error' && (
        <RecordLoadError
          title="No pudimos cargar los nombres de los titulares."
          message={result.message}
          retry={retry}
        />
      )}
      <ul>
        {periods.map(({ id, customerId, startedAt, endedAt }) => {
          const customer = customers?.get(customerId);
          return (
            <li key={id}>
              <Link
                to={`/clientes/${encodeURIComponent(customerId)}#vehiculos`}
              >
                {customer ? customerName(customer) : 'Ver cliente'}
              </Link>
              <p className="record-caption">
                Del <PeriodDate date={startedAt} />
                {endedAt && (
                  <>
                    {' al '}
                    <PeriodDate date={endedAt} />
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PeriodDate({ date }: Readonly<{ date: string }>) {
  return <time dateTime={date}>{periodDate.format(new Date(date))}</time>;
}
