import { useId, useState, type FormEvent } from 'react';
import { VehicleOwnerSelect } from '../../vehicles/components/VehicleOwnerSelect';
import { RecordCombo } from '../../../shared/ui/RecordCombo';
import { RecordLookup } from '../../../shared/ui/RecordLookup';
import { Alert } from '../../../shared/ui/Alert';
import { DraftFormModal } from '../../../shared/ui/DraftFormModal';
import { useQuery } from '../../../shared/api/useQuery';
import { toApiError } from '../../../shared/api/http';
import {
  listCustomers,
  listCustomerVehicles,
  type CustomerSummary,
} from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import {
  listVehicles,
  searchActiveVehicles,
  type Vehicle,
} from '../../vehicles/api/vehicles';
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

type VehicleDraft = { vehicle: string; setVehicle: (value: string) => void };

function BookingVehicle({
  records,
  draft,
}: Readonly<{ records: ReturnType<typeof useRecords>; draft: VehicleDraft }>) {
  const { customer, active, vehicle, setVehicle, query } = records;
  const term = draft.vehicle.trim();
  const directory = useQuery(
    searchActiveVehicles,
    customer ? null : term,
    term ? 250 : 0,
  );
  const result = customer ? query.result : directory.result;
  const normalized = term.toLowerCase().replace(/\s/g, '');
  const options = customer
    ? active.filter((v) =>
        (vehicleLabel(v) + ' ' + (v.vin ?? ''))
          .toLowerCase()
          .replace(/\s/g, '')
          .includes(normalized),
      )
    : directory.result.status === 'success'
      ? directory.result.data.items.filter((v) => v.active)
      : [];
  return (
    <>
      <RecordCombo
        label="Vehículo"
        placeholder={
          customer ? 'Buscar o escribir vehículo' : 'Buscar por patente o VIN'
        }
        maxLength={100}
        selected={vehicle}
        onSelect={setVehicle}
        search={draft.vehicle}
        onSearch={draft.setVehicle}
        display={vehicleLabel}
        options={options}
        loading={
          result.status === 'loading' ? 'Cargando vehículos…' : undefined
        }
        empty={
          result.status === 'success'
            ? 'No hay vehículos activos que coincidan.'
            : undefined
        }
        hint={
          !customer &&
          directory.result.status === 'success' &&
          directory.result.data.hasNext
            ? 'Hay más resultados. Precisá la patente o el VIN.'
            : undefined
        }
      />
      {!customer && directory.result.status === 'error' && (
        <Alert tone="error">
          {directory.result.message}{' '}
          <button type="button" onClick={directory.retry}>
            Reintentar
          </button>
        </Alert>
      )}
    </>
  );
}

export function RecordFields({
  records,
  draft,
}: Readonly<{
  records: ReturnType<typeof useRecords>;
  draft?: VehicleDraft;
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
            required={false}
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
          {draft ? (
            <BookingVehicle records={records} draft={draft} />
          ) : (
            <RecordLookup
              label="Vehículo"
              placeholder="Buscar vehículo por patente o VIN"
              search={vehicles}
              selected={vehicle}
              display={vehicleLabel}
              onSelect={setVehicle}
            />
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
  const formId = useId();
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
    <DraftFormModal
      formId={formId}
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
        <form id={formId} onSubmit={submit} className="agenda-dialog-form">
          <fieldset disabled={busy} className="agenda-form">
            <RecordFields records={records} />
            {error && <Alert tone="error">{error}</Alert>}
          </fieldset>
          <div className="workspace-modal-actions workspace-modal-actions-primary-first">
            <button type="submit" disabled={busy} className="agenda-strong">
              {busy ? 'Guardando…' : 'Guardar vínculo'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={requestDismiss}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </DraftFormModal>
  );
}
