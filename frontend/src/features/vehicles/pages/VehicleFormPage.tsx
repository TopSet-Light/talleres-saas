import { type SubmitEvent, useRef, useState } from 'react';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Field } from '../../../shared/ui/Field';
import { BackButton } from '../../../shared/ui/BackButton';
import {
  createVehicle,
  getVehicle,
  updateVehicle,
  type Vehicle,
} from '../api/vehicles';
import { RecordHeading } from '../../../shared/ui/RecordHeading';
import { VehicleQueryError } from '../components/VehicleQueryError';
import { CurrentVehicleOwner } from '../components/CurrentVehicleOwner';
import {
  VehiclePlateField,
  VehicleVinField,
} from '../components/VehicleIdentifierFields';
import { VehicleOwnerSelect } from '../components/VehicleOwnerSelect';
import { vehicleName, vehiclePlate } from '../lib/format';
import '../../../shared/ui/record-form.css';
import { useFormViewport } from '../../../shared/ui/useFormViewport';

const maxMileage = 2_147_483_647;

function formatMileage(value: string) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

const groupedMileage = /^\d{1,3}(?:\.\d{3})+$/;

function groupMileage(input: HTMLInputElement, event: Event) {
  const value = input.value;
  if (!/^[\d.]+$/.test(value) || value.length > 14) return;
  const editingDigits =
    event instanceof InputEvent &&
    (event.inputType.startsWith('delete') || /^\d+$/.test(event.data ?? ''));
  if (value.includes('.') && !editingDigits && !groupedMileage.test(value))
    return;
  const cursor = input.selectionStart ?? value.length;
  const trailing = value.slice(cursor).replaceAll('.', '').length;
  const digits = value.replaceAll('.', '');
  input.value = formatMileage(digits);
  const position = input.value.length - trailing - Math.floor(trailing / 3);
  input.setSelectionRange(Math.max(0, position), Math.max(0, position));
}

type VehicleFormModal = {
  formId?: string;
  onSaved: (vehicle: Vehicle) => void;
  onPending: (pending: boolean) => void;
  onDraftChange: (hasDraft: boolean) => void;
  onCancel: () => void;
};

export function NewVehiclePage() {
  const [params] = useSearchParams();
  const customerId = params.get('cliente') ?? '';
  return <VehicleForm key={customerId} initialCustomerId={customerId} />;
}

export function EditVehiclePage() {
  const { id = '' } = useParams();
  return <VehicleEditor id={id} />;
}

export function VehicleEditor({
  id,
  modal,
}: Readonly<{ id: string; modal?: VehicleFormModal }>) {
  const { search, state } = useLocation();
  const { result, retry } = useQuery(getVehicle, id);

  if (result.status === 'success') {
    return (
      <VehicleForm
        key={id}
        vehicle={result.data}
        initialCustomerId={result.data.customerId}
        modal={modal}
      />
    );
  }

  const Container = modal ? 'div' : 'main';
  return (
    <Container className={modal ? undefined : 'record-page'}>
      {!modal && (
        <div className="heading-with-back">
          <BackButton
            to={`/vehiculos/${id}${search}`}
            state={state}
            label="Volver al vehículo"
          />
        </div>
      )}
      {result.status === 'loading' ? (
        <output>Cargando ficha…</output>
      ) : (
        <VehicleQueryError
          title="No pudimos cargar el vehículo."
          message={result.message}
          retry={retry}
        />
      )}
    </Container>
  );
}

export function VehicleForm({
  vehicle,
  initialCustomerId = '',
  modal,
}: {
  readonly vehicle?: Vehicle;
  readonly initialCustomerId?: string;
  readonly modal?: VehicleFormModal;
}) {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [duplicatePlate, setDuplicatePlate] = useState('');
  const form = useRef<HTMLFormElement>(null);
  useFormViewport(form, !modal);
  const fixedOwnerId = !vehicle ? initialCustomerId : '';
  const sourceCustomerId = state?.sourceCustomerId ?? fixedOwnerId;
  const query = new URLSearchParams(search);
  query.delete('cliente');
  const searchSuffix = query.size ? `?${query}` : '';
  let cancel: string;
  if (vehicle) {
    cancel = `/vehiculos/${vehicle.id}${searchSuffix}`;
  } else if (sourceCustomerId) {
    cancel = `/clientes/${encodeURIComponent(sourceCustomerId)}${state?.customerSearch ?? ''}#vehiculos`;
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
    const enteredMileage = read('mileage');
    const mileage = groupedMileage.test(enteredMileage)
      ? enteredMileage.replaceAll('.', '')
      : enteredMileage;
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
    setDuplicatePlate('');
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
    modal?.onPending(true);
    try {
      const saved = vehicle
        ? await updateVehicle(vehicle.id, body)
        : await createVehicle({ ...body, customerId });
      if (modal) {
        modal.onSaved(saved);
      } else {
        await navigate(`/vehiculos/${saved.id}${searchSuffix}`, {
          replace: true,
          state: {
            ...state,
            sourceCustomerId,
            vehicleSaved: vehicle ? 'updated' : 'created',
          },
        });
      }
    } catch (error_) {
      const api = toApiError(error_);
      setFields(api.fields);
      setError(api.fields.body ?? api.message);
      if (api.code === 'VEHICLE_PLATE_IN_USE' && plate)
        setDuplicatePlate(plate);
    } finally {
      setSaving(false);
      modal?.onPending(false);
    }
  }

  function updateDraft(element: HTMLFormElement, owner: string) {
    const data = new FormData(element);
    const initial = {
      plate: vehicle?.plate ? vehiclePlate(vehicle.plate) : '',
      brand: vehicle?.brand ?? '',
      model: vehicle?.model ?? '',
      year: String(vehicle?.year ?? ''),
      vin: vehicle?.vin ?? '',
      mileage: formatMileage(String(vehicle?.mileage ?? '')),
    };
    modal?.onDraftChange(
      owner !== initialCustomerId ||
        Object.entries(initial).some(([key, value]) => data.get(key) !== value),
    );
  }
  const Container = modal ? 'div' : 'main';
  return (
    <Container className={modal ? 'record-form-shell' : 'record-page'}>
      {!modal && (
        <RecordHeading
          title={vehicle ? 'Editar' : 'Nuevo'}
          accent="vehículo"
          eyebrow={
            vehicle
              ? `${vehicleName(vehicle)} · ${vehiclePlate(vehicle.plate)}`
              : 'Vinculalo con un cliente del taller.'
          }
          back={{
            to: cancel,
            state,
            label: vehicle
              ? 'Volver al vehículo'
              : sourceCustomerId
                ? 'Volver al cliente'
                : 'Volver a vehículos',
          }}
        />
      )}
      <form
        id={modal?.formId}
        ref={form}
        className={`vehicle-form record-form${modal ? ' record-form-modal' : ' record-card'}`}
        onSubmit={submit}
        onChange={(event) => {
          const target = event.target;
          if (
            (target instanceof HTMLInputElement ||
              target instanceof HTMLSelectElement) &&
            target.name
          ) {
            if (target.name === 'plate') setDuplicatePlate('');
            updateDraft(event.currentTarget, customerId);
          }
        }}
        noValidate
      >
        <div className="record-form-content">
          {!modal && <h2>Datos del vehículo</h2>}
          <fieldset disabled={saving}>
            <div className="vehicle-form-owner">
              {vehicle || fixedOwnerId ? (
                <CurrentVehicleOwner id={vehicle?.customerId ?? fixedOwnerId} />
              ) : (
                <VehicleOwnerSelect
                  value={customerId}
                  onChange={(id) => {
                    setCustomerId(id);
                    if (form.current) updateDraft(form.current, id);
                    if (id)
                      setFields((previous) => ({
                        ...previous,
                        customerId: '',
                      }));
                  }}
                  error={fields.customerId}
                />
              )}
              {fixedOwnerId && fields.customerId && (
                <p className="field-error">{fields.customerId}</p>
              )}
            </div>
            <div className="vehicle-form-plate">
              <VehiclePlateField
                name="plate"
                defaultValue={vehicle?.plate ? vehiclePlate(vehicle.plate) : ''}
                error={fields.plate}
                hint={
                  vehicle ? undefined : 'Podés guardar el vehículo sin patente.'
                }
              />
            </div>
            <div className="vehicle-form-vin">
              <VehicleVinField
                name="vin"
                defaultValue={vehicle?.vin ?? ''}
                error={fields.vin}
              />
            </div>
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
            <Field
              label="Kilometraje"
              name="mileage"
              inputMode="numeric"
              defaultValue={formatMileage(String(vehicle?.mileage ?? ''))}
              onChange={(event) =>
                groupMileage(event.currentTarget, event.nativeEvent)
              }
              error={fields.mileage}
            />
          </fieldset>
          {(error || Object.values(fields).some(Boolean)) && (
            <div role="alert" className="alert alert-error">
              {error || 'Revisá los campos indicados.'}
              {duplicatePlate && (
                <>
                  {' '}
                  <Link
                    to={`/vehiculos?${new URLSearchParams({ q: duplicatePlate, estado: 'activos' })}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Buscar vehículo existente (abre otra pestaña)
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
        <div className="record-form-actions">
          <button type="submit" disabled={saving}>
            {saving
              ? 'Guardando…'
              : vehicle
                ? 'Guardar cambios'
                : 'Guardar vehículo'}
          </button>
          {modal ? (
            <button
              type="button"
              className="secondary"
              disabled={saving}
              onClick={modal.onCancel}
            >
              Cancelar
            </button>
          ) : (
            <Link className="button-link" to={cancel} state={state}>
              Cancelar
            </Link>
          )}
        </div>
      </form>
    </Container>
  );
}
