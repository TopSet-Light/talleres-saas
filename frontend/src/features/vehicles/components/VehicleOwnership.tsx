import { type SubmitEvent, useState } from 'react';
import { Link } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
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
import { VehicleQueryError } from './VehicleQueryError';

const periodDate = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Argentina/Buenos_Aires',
});

export function VehicleOwnership({
  vehicleId,
  customerId,
  canWrite,
}: Readonly<{ vehicleId: string; customerId: string; canWrite: boolean }>) {
  const [changedOwner, setChangedOwner] = useState<CustomerSummary>();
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
    <section
      className="vehicle-panel vehicle-owner vehicle-evidence"
      aria-labelledby="vehicle-owner-title"
    >
      <h2 id="vehicle-owner-title">Titularidad</h2>
      {owner ? (
        <div>
          <Link
            className="vehicle-card-link"
            to={`/clientes/${encodeURIComponent(owner.id)}#vehiculos`}
          >
            {customerName(owner)}
            <span className="vehicle-mobile vehicle-chevron" aria-hidden="true">
              ›
            </span>
          </Link>
          <p className="vehicle-caption">
            Titular actual
            {current && (
              <>
                {' '}
                desde <PeriodDate date={current.startedAt} />
              </>
            )}
          </p>
        </div>
      ) : loadedOwner.status === 'error' ? (
        <VehicleQueryError
          title="No pudimos cargar el titular."
          message={loadedOwner.message}
          retry={retryOwner}
        />
      ) : (
        <output>Cargando titular…</output>
      )}

      {periods.status === 'loading' && (
        <output>Cargando períodos de titularidad…</output>
      )}
      {periods.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar los períodos de titularidad."
          message={periods.message}
          retry={retryPeriods}
        />
      )}
      {periods.status === 'success' &&
        (previous.length ? (
          <PreviousOwnership periods={previous} />
        ) : (
          <p className="vehicle-caption">Sin titulares anteriores.</p>
        ))}

      {canWrite &&
        owner &&
        (editing ? (
          <ChangeOwnerForm
            vehicleId={vehicleId}
            owner={owner}
            onCancel={() => setEditing(false)}
            onChanged={(customer) => {
              setChangedOwner(customer);
              setEditing(false);
              retryPeriods();
            }}
          />
        ) : (
          <button
            className="secondary"
            type="button"
            onClick={() => setEditing(true)}
          >
            Cambiar titular
          </button>
        ))}
      {changedOwner && !editing && (
        <Alert tone="success">Titular actualizado.</Alert>
      )}
    </section>
  );
}

function ChangeOwnerForm({
  vehicleId,
  owner,
  onCancel,
  onChanged,
}: Readonly<{
  vehicleId: string;
  owner: CustomerSummary;
  onCancel: () => void;
  onChanged: (customer: CustomerSummary) => void;
}>) {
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

  return (
    <form className="vehicle-detail-form" onSubmit={confirm}>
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
        {selected && (
          <div className="vehicle-transfer-summary">
            <p>
              Titular actual: <strong>{customerName(owner)}</strong>
            </p>
            <p>
              Nuevo titular: <strong>{customerName(selected)}</strong>
            </p>
          </div>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="vehicle-actions">
          <button type="submit" disabled={!selected}>
            {saving ? 'Cambiando…' : 'Confirmar cambio'}
          </button>
          <button className="secondary" type="button" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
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
      <h3 className="visually-hidden">Titulares anteriores</h3>
      {result.status === 'error' && (
        <VehicleQueryError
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
              <p className="vehicle-caption">
                Titular anterior · Desde <PeriodDate date={startedAt} />
                {endedAt && (
                  <>
                    {' hasta '}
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
