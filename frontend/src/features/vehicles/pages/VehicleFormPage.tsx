import { type SubmitEvent, useState } from 'react';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { listCustomers } from '../../customers/api/customers';
import { CustomerBack } from '../../customers/components/CustomerBack';
import { customerName } from '../../customers/lib/format';
import {
  createVehicle,
  getVehicle,
  updateVehicle,
  type Vehicle,
} from '../api/vehicles';
import { VehicleQueryError } from '../components/VehicleQueryError';
import { CurrentVehicleOwner } from '../components/CurrentVehicleOwner';
import { vehicleName, vehiclePlate } from '../lib/format';

const maxMileage = 2_147_483_647;

export function NewVehiclePage() {
  const [params] = useSearchParams();
  const customerId = params.get('cliente') ?? '';
  return <VehicleForm key={customerId} initialCustomerId={customerId} />;
}

export function EditVehiclePage() {
  const { id = '' } = useParams();
  const { search, state } = useLocation();
  const { result, retry } = useQuery(getVehicle, id);

  if (result.status === 'success') {
    return (
      <VehicleForm
        key={id}
        vehicle={result.data}
        initialCustomerId={result.data.customerId}
      />
    );
  }

  return (
    <main className="vehicle-page">
      <Link to={`/vehiculos/${id}${search}`} state={state}>
        Volver al vehículo
      </Link>
      {result.status === 'loading' ? (
        <output>Cargando ficha…</output>
      ) : (
        <VehicleQueryError
          title="No pudimos cargar el vehículo."
          message={result.message}
          retry={retry}
        />
      )}
    </main>
  );
}

function VehicleForm({
  vehicle,
  initialCustomerId,
}: {
  readonly vehicle?: Vehicle;
  readonly initialCustomerId: string;
}) {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const query = new URLSearchParams(search);
  query.delete('cliente');
  const searchSuffix = query.size ? `?${query}` : '';
  let cancel: string;
  if (vehicle) {
    cancel = `/vehiculos/${vehicle.id}${searchSuffix}`;
  } else if (state?.sourceCustomerId) {
    cancel = `/clientes/${encodeURIComponent(state.sourceCustomerId)}${state.customerSearch ?? ''}#vehiculos`;
  } else {
    cancel = `/vehiculos${searchSuffix}`;
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const form = new FormData(event.currentTarget);
    const read = (key: string) => {
      const value = form.get(key);
      return typeof value === 'string' ? value.trim() : '';
    };
    const plate = read('plate').replace(/[\s-]/g, '').toUpperCase();
    const year = read('year');
    const mileage = read('mileage');
    const invalid: Record<string, string> = {};
    if (!vehicle && !customerId)
      invalid.customerId = 'Elegí un cliente del taller.';
    if (!/^[A-Z0-9]*$/.test(plate))
      invalid.plate = 'Ingresá una patente alfanumérica.';
    else if (plate.length > 20)
      invalid.plate = 'La patente admite hasta 20 caracteres.';
    if (
      year &&
      (!/^\d+$/.test(year) || Number(year) < 1886 || Number(year) > 9999)
    )
      invalid.year = 'Ingresá un año entero entre 1886 y 9999.';
    if (mileage && (!/^\d+$/.test(mileage) || Number(mileage) > maxMileage))
      invalid.mileage = 'Ingresá un kilometraje entero entre 0 y 2147483647.';
    setFields(invalid);
    setError('');
    if (Object.keys(invalid).length) return;

    const body = {
      plate: plate || null,
      brand: read('brand') || null,
      model: read('model') || null,
      year: year ? Number(year) : null,
      vin: read('vin') || null,
      mileage: mileage ? Number(mileage) : null,
    };
    setSaving(true);
    try {
      const saved = vehicle
        ? await updateVehicle(vehicle.id, body)
        : await createVehicle({ ...body, customerId });
      await navigate(`/vehiculos/${saved.id}${searchSuffix}`, {
        replace: true,
        state: { ...state, vehicleSaved: vehicle ? 'updated' : 'created' },
      });
    } catch (error_) {
      const api = toApiError(error_);
      setFields(api.fields);
      setError(api.fields.body ?? api.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="vehicle-page">
      <div className="vehicle-mobile">
        <CustomerBack to={cancel} state={state}>
          {(() => {
            if (vehicle) return 'Vehículo';
            if (state?.sourceCustomerId) return 'Cliente';
            return 'Vehículos';
          })()}
        </CustomerBack>
      </div>
      <header className="vehicle-heading">
        <div>
          <p className="vehicle-eyebrow">Gestión / Formulario</p>
          <h1>{vehicle ? 'Editar vehículo' : 'Nuevo vehículo'}</h1>
          {vehicle ? (
            <p>
              {vehicleName(vehicle)} · {vehiclePlate(vehicle.plate)}
            </p>
          ) : (
            <p>
              <span className="vehicle-mobile">
                Vinculalo con un cliente del taller.
              </span>
              <span className="vehicle-desktop">
                Podés registrar un vehículo sin patente ni VIN.
              </span>
            </p>
          )}
        </div>
      </header>
      <form
        className={`vehicle-panel vehicle-form${vehicle ? ' vehicle-form-edit' : ''}`}
        onSubmit={submit}
        noValidate
      >
        <h2>Datos del vehículo</h2>
        <fieldset disabled={saving}>
          <div className="vehicle-form-owner">
            {vehicle ? (
              <CurrentVehicleOwner id={vehicle.customerId} />
            ) : (
              <OwnerSelect
                value={customerId}
                onChange={setCustomerId}
                error={fields.customerId}
              />
            )}
          </div>
          <div className="vehicle-form-plate">
            <Field
              label="Patente"
              name="plate"
              defaultValue={vehicle?.plate ? vehiclePlate(vehicle.plate) : ''}
              autoCapitalize="characters"
              error={fields.plate}
              hint={
                vehicle ? undefined : (
                  <span className="vehicle-mobile">
                    Podés guardar el vehículo sin patente.
                  </span>
                )
              }
            />
          </div>
          <div className="vehicle-form-identification">
            <Field
              label="Marca"
              name="brand"
              defaultValue={vehicle?.brand ?? ''}
              maxLength={80}
              error={fields.brand}
            />
            <Field
              label="Modelo"
              name="model"
              defaultValue={vehicle?.model ?? ''}
              maxLength={100}
              error={fields.model}
            />
            <Field
              label="Año"
              name="year"
              inputMode="numeric"
              defaultValue={vehicle?.year ?? ''}
              error={fields.year}
            />
          </div>
          <div className="vehicle-form-vin">
            <Field
              label="VIN o chasis"
              name="vin"
              defaultValue={vehicle?.vin ?? ''}
              autoCapitalize="characters"
              maxLength={30}
              error={fields.vin}
            />
          </div>
          <div className="vehicle-form-mileage">
            <Field
              label="Kilometraje"
              name="mileage"
              inputMode="numeric"
              defaultValue={vehicle?.mileage ?? ''}
              error={fields.mileage}
            />
          </div>
        </fieldset>
        {error && <Alert tone="error">{error}</Alert>}
        {Object.keys(fields).length > 0 && !error && (
          <Alert tone="error">Revisá los campos indicados.</Alert>
        )}
        <div className="vehicle-actions">
          <button type="submit" disabled={saving}>
            {(() => {
              let submitLabel = 'Guardar vehículo';
              if (saving) {
                submitLabel = 'Guardando…';
              } else if (vehicle) {
                submitLabel = 'Guardar cambios';
              }
              return submitLabel;
            })()}
          </button>
          <Link
            className="button-link vehicle-desktop"
            to={cancel}
            state={state}
          >
            Cancelar
          </Link>
        </div>
      </form>
    </main>
  );
}

function OwnerSelect({
  value,
  onChange,
  error,
}: {
  readonly value: string;
  readonly onChange: (id: string) => void;
  readonly error?: string;
}) {
  const { result, retry } = useQuery(listCustomers, '');
  return (
    <div className="field">
      <label htmlFor="vehicle-owner-select">Titular</label>
      <select
        id="vehicle-owner-select"
        name="customerId"
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'vehicle-owner-error' : undefined}
      >
        <option value="">Elegí un cliente</option>
        {result.status === 'success' &&
          result.data.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customerName(customer)} · {customer.phone}
              {customer.active ? '' : ' · Archivado'}
            </option>
          ))}
      </select>
      {result.status === 'loading' && <output>Cargando clientes…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar los clientes."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && !result.data.length && (
        <output>Registrá un cliente para asociarle el vehículo.</output>
      )}
      {error && (
        <p id="vehicle-owner-error" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
