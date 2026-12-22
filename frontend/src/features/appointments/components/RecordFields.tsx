import { useState, type FormEvent } from 'react';
import { VehicleOwnerSelect } from '../../vehicles/components/VehicleOwnerSelect';
import { RecordLookup } from '../../../shared/ui/RecordLookup';
import { Alert } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { useQuery } from '../../../shared/api/useQuery';
import { toApiError } from '../../../shared/api/http';
import {
  listCustomers,
  listCustomerVehicles,
  type CustomerSummary,
} from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { listVehicles, type Vehicle } from '../../vehicles/api/vehicles';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { linkRecords, type Appointment } from '../api/appointments';

async function customers(query: string) {
  return (await listCustomers(query)).filter((c) => c.active);
}
async function vehicles(query: string) {
  return (await listVehicles(query)).filter((v) => v.active);
}
function vehicleLabel(v: Vehicle) {
  return vehicleName(v) + ' · ' + vehiclePlate(v.plate);
}
export function useRecords(fixed?: Appointment['customer']) {
  const [selected, setSelected] = useState<CustomerSummary>();
  const [vehicle, setVehicle] = useState<Vehicle>();
  const customer = fixed ?? selected;
  const query = useQuery(listCustomerVehicles, customer?.id ?? null);
  const active =
    query.result.status === 'success'
      ? query.result.data.filter((v) => v.active)
      : [];
  return {
    fixed,
    customer,
    selected,
    setSelected,
    vehicle,
    setVehicle,
    query,
    active,
  };
}

export function RecordFields({
  records,
  draft,
}: Readonly<{
  records: ReturnType<typeof useRecords>;
  draft?: {
    vehicle: string;
    setVehicle: (value: string) => void;
  };
}>) {
  const {
    fixed,
    selected,
    setSelected,
    customer,
    vehicle,
    setVehicle,
    query,
    active,
  } = records;
  return (
    <>
      {draft ? (
        (!vehicle || selected) && (
          <VehicleOwnerSelect
            variant="rows"
            label="Cliente"
            value={selected?.id ?? ''}
            onChange={(_, next) => {
              setSelected(next);
              setVehicle(undefined);
              draft.setVehicle('');
            }}
          />
        )
      ) : fixed ? (
        <strong>
          {customerName(fixed)} · {fixed.phone}
        </strong>
      ) : (
        (selected || !vehicle) && (
          <RecordLookup
            label="Cliente"
            placeholder="Buscar cliente"
            search={customers}
            selected={selected}
            display={(c) => customerName(c) + ' · ' + c.phone}
            onSelect={(c) => {
              setSelected(c);
              setVehicle(undefined);
            }}
          />
        )
      )}
      {!customer || draft ? (
        <>
          <RecordLookup
            label="Vehículo"
            placeholder={
              draft ? 'Ej. Ford Ka' : 'Buscar vehículo por patente o VIN'
            }
            draft={
              draft && {
                value: draft.vehicle,
                onChange: draft.setVehicle,
                maxLength: 100,
              }
            }
            search={customer ? undefined : vehicles}
            selected={vehicle}
            display={vehicleLabel}
            onSelect={setVehicle}
          />
          {customer && !vehicle && active.length > 0 && (
            <ul
              className="record-lookup-results"
              aria-label="Vehículos del cliente"
            >
              {active
                .filter((v) =>
                  vehicleLabel(v)
                    .toLowerCase()
                    .includes(draft?.vehicle.trim().toLowerCase() ?? ''),
                )
                .map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setVehicle(v)}
                    >
                      {vehicleLabel(v)}
                    </button>
                  </li>
                ))}
            </ul>
          )}
          {!customer && vehicle && (
            <p>Se vinculará también al titular actual del vehículo.</p>
          )}
        </>
      ) : (
        <label>
          Vehículo
          <select
            value={vehicle?.id ?? ''}
            onChange={(e) =>
              setVehicle(active.find((v) => v.id === e.target.value))
            }
            disabled={!active.length}
          >
            <option value="">
              {query.result.status === 'loading'
                ? 'Cargando…'
                : active.length
                  ? 'Vincular después'
                  : 'Sin vehículos activos'}
            </option>
            {active.map((v) => (
              <option key={v.id} value={v.id}>
                {vehicleLabel(v)}
              </option>
            ))}
          </select>
        </label>
      )}
      {query.result.status === 'error' && (
        <Alert tone="error">
          {query.result.message}{' '}
          <button type="button" onClick={query.retry}>
            Reintentar
          </button>
        </Alert>
      )}
    </>
  );
}
export function LinkRecords({
  item,
  close,
  refresh,
}: Readonly<{ item: Appointment; close: () => void; refresh: () => void }>) {
  const records = useRecords(item.customer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!records.selected && !records.vehicle) {
      setError('Elegí una ficha para vincular.');
      return;
    }
    setBusy(true);
    try {
      await linkRecords(item.id, {
        customerId: records.customer?.id,
        vehicleId: records.vehicle?.id,
      });
      refresh();
    } catch (err) {
      setError(toApiError(err).message);
      setBusy(false);
    }
  }
  return (
    <Modal
      size="form"
      eyebrow="Turnos"
      title={item.customer ? 'Vincular vehículo' : 'Vincular fichas'}
      description={
        [item.contactName, item.contactPhone, item.vehicleDescription]
          .filter(Boolean)
          .join(' · ') || item.reason
      }
      busy={busy}
      hasDraft={Boolean(records.selected || records.vehicle)}
      onDismiss={close}
    >
      {(requestDismiss) => (
        <form onSubmit={submit} className="agenda-dialog-form">
          <fieldset disabled={busy} className="agenda-form">
            <RecordFields records={records} />
            {error && <Alert tone="error">{error}</Alert>}
          </fieldset>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            <button type="submit" disabled={busy} className="agenda-strong">
              {busy ? 'Guardando…' : 'Guardar vínculo'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
