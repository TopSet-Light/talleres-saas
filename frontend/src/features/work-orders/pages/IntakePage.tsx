import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useId, useRef, useState, type SubmitEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { FuelLevelField, readFuelLevel } from '../components/FuelLevelField';
import { Field } from '../../../shared/ui/Field';
import { groupMileage, normalizeMileage } from '../../../shared/lib/mileage';
import {
  getCustomer,
  listCustomers,
  listCustomerVehicles,
} from '../../customers/api/customers';
import {
  CustomerNameField,
  CustomerPhoneField,
} from '../../customers/components/CustomerContactFields';
import { customerName } from '../../customers/lib/format';
import { getVehicle, type Vehicle } from '../../vehicles/api/vehicles';
import {
  VehiclePlateField,
  VehicleVinField,
} from '../../vehicles/components/VehicleIdentifierFields';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  vehicleMileage,
  vehicleName,
  vehiclePlate,
} from '../../vehicles/lib/format';
import {
  createWorkOrder,
  orderPath,
  type CreatedWorkOrder,
  type WorkOrderIntake,
} from '../api/work-orders';
import { RecordLookup } from '../../../shared/ui/RecordLookup';
import { RecordCombo } from '../../../shared/ui/RecordCombo';
import {
  WorkOrderStatusBadge,
  WorkOrderHeader,
} from '../components/WorkOrderHeader';
import '../styles/work-orders.css';

import {
  customerLabel,
  vehicleLabel,
  listActiveVehicles,
  type IntakeCustomer,
  type IntakeVehicle,
} from '../lib/intake';
function localDateTime() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function IntakePage() {
  const { id } = useParams();
  const { state } = useLocation();
  const fromOrder =
    typeof state?.fromOrder === 'string' ? state.fromOrder : undefined;
  return id ? (
    <VehicleIntake key={id} id={id} />
  ) : (
    <IntakeForm back={fromOrder ? orderPath(fromOrder) : '/'} />
  );
}

function VehicleIntake({ id }: Readonly<{ id: string }>) {
  const { search } = useLocation();
  const { result, retry } = useQuery(getVehicle, id);
  const back = `/vehiculos/${encodeURIComponent(id)}${search}`;
  if (result.status === 'success' && result.data.active) {
    return <PrefilledIntake vehicle={result.data} back={back} />;
  }
  return (
    <main className="work-order-page work-order-intake">
      <WorkOrderHeader
        title="Nuevo ingreso"
        back={{ to: back, label: 'Volver al vehículo' }}
      />
      <div className="work-order-content">
        {result.status === 'loading' ? (
          <RecordSkeleton label="Cargando vehículo…" variant="form" />
        ) : result.status === 'success' ? (
          <Alert tone="error">
            El vehículo está archivado. Elegí un vehículo activo para registrar
            el ingreso.
          </Alert>
        ) : (
          <VehicleQueryError
            title="No pudimos cargar el vehículo."
            message={result.message}
            retry={retry}
          />
        )}
      </div>
    </main>
  );
}

function PrefilledIntake({
  vehicle,
  back,
}: Readonly<{ vehicle: Vehicle; back: string }>) {
  const { result } = useQuery(getCustomer, vehicle.customerId);
  if (result.status === 'loading')
    return (
      <main className="work-order-page work-order-intake">
        <WorkOrderHeader
          title="Nuevo ingreso"
          back={{ to: back, label: 'Volver al vehículo' }}
        />
        <div className="work-order-content">
          <RecordSkeleton label="Cargando cliente…" variant="form" />
        </div>
      </main>
    );
  return (
    <IntakeForm
      initialVehicle={vehicle}
      initialCustomer={result.status === 'success' ? result.data : undefined}
      customerLoadError={result.status === 'error' ? result.message : undefined}
      back={back}
    />
  );
}

export function IntakeModal({
  busy,
  onDismiss,
  onPending,
  onCreated,
}: Readonly<{
  busy: boolean;
  onDismiss: () => void;
  onPending: (pending: boolean) => void;
  onCreated: (order: CreatedWorkOrder) => void;
}>) {
  return (
    <Modal
      title="Nuevo ingreso"
      size="wide"
      dockedForm
      busy={busy}
      onDismiss={onDismiss}
    >
      <IntakeForm modal={{ onPending, onCreated }} />
    </Modal>
  );
}

export function IntakeForm({
  initialVehicle,
  initialCustomer,
  customerLoadError,
  back = '/',
  modal,
  appointment,
  conversion,
}: Readonly<{
  appointment?: {
    id: string;
    reason: string;
    contactName?: string | null;
    contactPhone?: string | null;
    vehicleDescription?: string | null;
    vehicleBrand?: string | null;
    vehicleModel?: string | null;
    vehiclePlate?: string | null;
  };
  initialVehicle?: IntakeVehicle;
  initialCustomer?: IntakeCustomer;
  conversion?: {
    contact?: {
      name: string;
      phone: string | null;
      email: string | null;
    } | null;
    vehicleDescription?: string | null;
    vehicleBrand?: string | null;
    vehicleModel?: string | null;
    vehicleYear?: number | null;
    vehiclePlate?: string | null;
    create: (body: WorkOrderIntake) => Promise<CreatedWorkOrder>;
  };
  customerLoadError?: string;
  back?: string;
  modal?: {
    onCreated: (order: CreatedWorkOrder) => void;
    onPending: (pending: boolean) => void;
    onCancel?: () => void;
  };
}>) {
  const navigate = useNavigate();
  const issueId = useId();
  const [selectedCustomer, setCustomer] = useState(initialCustomer);
  const [customerSearch, setCustomerSearch] = useState('');
  const [vehicle, setVehicle] = useState(initialVehicle);
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [newCustomer, setNewCustomer] = useState(
    Boolean(
      (conversion?.contact ||
        appointment?.contactName ||
        appointment?.contactPhone) &&
      !initialCustomer,
    ),
  );
  const description =
    conversion?.vehicleDescription ?? appointment?.vehicleDescription;
  const brand = conversion?.vehicleBrand ?? appointment?.vehicleBrand;
  const model = conversion?.vehicleModel ?? appointment?.vehicleModel;
  const year = conversion?.vehicleYear;
  const plate = conversion?.vehiclePlate ?? appointment?.vehiclePlate;
  const legacyDescription = !plate && !brand && !model ? description : null;
  const legacyPlate = legacyDescription?.match(
    /\b(?:[a-z]{2}[ -]?\d{3}[ -]?[a-z]{2}|[a-z]{3}[ -]?\d{3})\b/i,
  )?.[0];
  const legacyModel = legacyPlate
    ? legacyDescription
        ?.replace(legacyPlate, '')
        .replace(/^[\s·-]+|[\s·-]+$/g, '')
    : legacyDescription;
  const [newVehicle, setNewVehicle] = useState(
    Boolean(
      !initialVehicle && (description || plate || brand || model || year),
    ),
  );
  const [customerDraft, setCustomerDraft] = useState({
    name: conversion?.contact?.name ?? appointment?.contactName ?? '',
    phone: conversion?.contact?.phone ?? appointment?.contactPhone ?? '',
    taxId: '',
    email: conversion?.contact?.email ?? '',
  });
  const [vehicleDraft, setVehicleDraft] = useState({
    plate: plate ?? legacyPlate ?? '',
    brand: brand ?? '',
    model: model ?? (appointment ? legacyModel?.slice(0, 100) : '') ?? '',
    year: year?.toString() ?? '',
    vin: '',
  });
  const [receivedAt, setReceivedAt] = useState(localDateTime);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const lockedCustomer =
    conversion || appointment ? initialCustomer : undefined;
  const lockedVehicle = conversion || appointment ? initialVehicle : undefined;
  const ownerId =
    !selectedCustomer && !newCustomer ? vehicle?.customerId : undefined;
  const owner = useQuery(getCustomer, ownerId ?? null);
  const ownerLoading = Boolean(ownerId) && owner.result.status === 'loading';
  const customer =
    selectedCustomer ??
    (owner.result.status === 'success' ? owner.result.data : undefined);
  const customerQuery = customerSearch.trim();
  const customerMatches = useQuery(
    listCustomers,
    !lockedCustomer && !newCustomer && customerQuery ? customerQuery : null,
    250,
  );
  const customerVehicles = useQuery(
    listCustomerVehicles,
    !newCustomer && !newVehicle && !lockedVehicle
      ? (customer?.id ?? null)
      : null,
  );
  const normalizedSearch = vehicleSearch
    .trim()
    .toLowerCase()
    .replace(/[\s-]/g, '');
  const vehicleOptions =
    customerVehicles.result.status === 'success'
      ? customerVehicles.result.data.filter(
          (v) =>
            v.active &&
            (vehicleLabel(v) + ' ' + (v.vin ?? ''))
              .toLowerCase()
              .replace(/[\s-]/g, '')
              .includes(normalizedSearch),
        )
      : [];

  function chooseCustomer(next?: IntakeCustomer) {
    if (customer?.id !== next?.id) {
      setVehicleSearch('');
      if (
        !lockedVehicle &&
        vehicle &&
        (!next || vehicle.customerId !== next.id)
      )
        setVehicle(undefined);
    }
    setCustomer(next);
    if (next) clearReferenceErrors('customerId');
  }

  function clearReferenceErrors(...keys: string[]) {
    setFields((previous) => {
      const next = { ...previous };
      for (const key of keys) delete next[key];
      return next;
    });
  }

  function chooseVehicle(next?: IntakeVehicle) {
    setVehicle(next);
    if (next) {
      setNewCustomer(false);
      setCustomerSearch('');
      clearReferenceErrors('vehicleId', 'customerId');
    }
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || ownerLoading) return;
    const form = new FormData(event.currentTarget);
    const fuelLevel = readFuelLevel(form);
    const mileageValue = form.get('mileage');
    const mileage =
      typeof mileageValue === 'string' ? normalizeMileage(mileageValue) : '';
    const reportedIssueValue = form.get('reportedIssue');
    const reportedIssue =
      typeof reportedIssueValue === 'string' ? reportedIssueValue.trim() : '';
    const date = new Date(receivedAt);
    const invalid: Record<string, string> = {};
    const plate = vehicleDraft.plate.trim().replace(/[\s-]/g, '').toUpperCase();
    const year = vehicleDraft.year.trim();
    if (newCustomer) {
      if (!/^\+?(?=[\d ().-]*\d)[\d ().-]+$/.test(customerDraft.phone.trim()))
        invalid['customer.phone'] = 'Ingresá un teléfono válido.';
    } else if (!customer)
      invalid.customerId = 'Elegí un cliente o cargá uno nuevo.';
    if (newVehicle) {
      if (!/^[A-Z0-9]{0,20}$/.test(plate))
        invalid['vehicle.plate'] =
          'Ingresá una patente alfanumérica de hasta 20 caracteres.';
      if (
        year &&
        (!/^\d+$/.test(year) || Number(year) < 1886 || Number(year) > 9999)
      )
        invalid['vehicle.year'] = 'Ingresá un año entero entre 1886 y 9999.';
    } else if (!vehicle)
      invalid.vehicleId = 'Elegí un vehículo o cargá uno nuevo.';
    if (!receivedAt || !Number.isFinite(date.getTime()))
      invalid.receivedAt = 'Ingresá una fecha y hora válidas.';
    if (!/^\d+$/.test(mileage) || Number(mileage) > 2_147_483_647)
      invalid.mileage = 'Ingresá un kilometraje entero entre 0 y 2147483647.';
    if (!reportedIssue)
      invalid.reportedIssue = 'Ingresá el problema informado por el cliente.';
    setFields(invalid);
    setError('');
    if (
      Object.keys(invalid).length ||
      (!newCustomer && !customer) ||
      (!newVehicle && !vehicle)
    )
      return;

    inFlight.current = true;
    setSaving(true);
    modal?.onPending(true);
    try {
      const create = conversion?.create ?? createWorkOrder;
      const order = await create({
        ...(appointment && { appointmentId: appointment.id }),
        ...(newCustomer
          ? {
              customer: {
                name: customerDraft.name.trim() || null,
                phone: customerDraft.phone.trim(),
                taxId: customerDraft.taxId.trim() || null,
                email: customerDraft.email.trim() || null,
              },
            }
          : { customerId: customer!.id }),
        ...(newVehicle
          ? {
              vehicle: {
                plate: plate || null,
                brand: vehicleDraft.brand.trim() || null,
                model: vehicleDraft.model.trim() || null,
                vin: vehicleDraft.vin.trim() || null,
                year: year ? Number(year) : null,
              },
            }
          : { vehicleId: vehicle!.id }),
        receivedAt: date.toISOString(),
        mileage: Number(mileage),
        ...(fuelLevel && { fuelLevel }),
        reportedIssue,
      });
      if (modal) {
        modal.onCreated(order);
      } else {
        await navigate(orderPath(order.id), {
          replace: true,
          state: { createdOrder: order },
        });
      }
    } catch (cause) {
      const api = toApiError(cause);
      setFields({
        ...api.fields,
        ...(api.fields.plate ? { 'vehicle.plate': api.fields.plate } : {}),
        ...(api.code === 'CUSTOMER_NOT_FOUND'
          ? { customerId: api.message }
          : {}),
        ...(api.code === 'VEHICLE_NOT_FOUND' ? { vehicleId: api.message } : {}),
      });
      setError(api.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
      modal?.onPending(false);
    }
  }

  const previewVehicle = newVehicle
    ? vehicleName(vehicleDraft)
    : vehicle && vehicleName(vehicle);
  const previewPlate = newVehicle
    ? vehicleDraft.plate.trim()
    : vehicle && vehiclePlate(vehicle.plate);
  const previewCustomer = newCustomer
    ? customerDraft.name.trim() || customerDraft.phone.trim()
    : customer && customerName(customer);

  const cancelButton = modal?.onCancel && (
    <button
      type="button"
      className="secondary intake-cancel"
      disabled={saving}
      onClick={modal.onCancel}
    >
      Cancelar
    </button>
  );
  const { state } = useLocation();
  const Container = modal ? 'div' : 'main';
  return (
    <Container
      className={
        modal ? 'work-order-intake-modal' : 'work-order-page work-order-intake'
      }
    >
      {!modal && (
        <WorkOrderHeader
          title="Nuevo ingreso"
          back={{
            to: back,
            label: initialVehicle
              ? 'Volver al vehículo'
              : back === '/'
                ? 'Volver al inicio'
                : 'Volver a la orden',
            state: { board: state?.board },
          }}
        >
          <p>Buscá o registrá al cliente y su vehículo.</p>
        </WorkOrderHeader>
      )}
      <form
        className="work-order-content work-order-grid"
        noValidate
        onSubmit={submit}
      >
        <fieldset className="work-order-main" disabled={saving}>
          <section className="work-order-panel">
            <div className="work-order-section-title">
              <h2>Cliente y vehículo</h2>
              {appointment?.vehicleDescription && !initialVehicle && (
                <p>Vehículo informado: {appointment.vehicleDescription}</p>
              )}
              <p>Identificá el vehículo y registrá un teléfono de contacto.</p>
            </div>
            <div className="intake-identification">
              <div className="intake-party">
                {lockedCustomer ? (
                  <Field
                    label="Cliente vinculado"
                    name="linkedCustomer"
                    value={customerLabel(lockedCustomer)}
                    readOnly
                    error={fields.customerId}
                  />
                ) : newCustomer ? (
                  <>
                    <CustomerNameField
                      name="customerName"
                      value={customerDraft.name}
                      error={fields['customer.name']}
                      onChange={(e) =>
                        setCustomerDraft({
                          ...customerDraft,
                          name: e.target.value,
                        })
                      }
                    />
                    <CustomerPhoneField
                      name="customerPhone"
                      value={customerDraft.phone}
                      error={fields['customer.phone']}
                      onChange={(e) =>
                        setCustomerDraft({
                          ...customerDraft,
                          phone: e.target.value,
                        })
                      }
                    />
                    <Field
                      label="DNI / CUIT"
                      name="customerTaxId"
                      maxLength={20}
                      value={customerDraft.taxId}
                      error={fields['customer.taxId']}
                      onChange={(e) =>
                        setCustomerDraft({
                          ...customerDraft,
                          taxId: e.target.value,
                        })
                      }
                    />
                    <Field
                      label="Email"
                      name="customerEmail"
                      type="email"
                      maxLength={254}
                      value={customerDraft.email}
                      error={fields['customer.email']}
                      onChange={(e) =>
                        setCustomerDraft({
                          ...customerDraft,
                          email: e.target.value,
                        })
                      }
                    />
                  </>
                ) : (
                  <>
                    <RecordCombo
                      label="Cliente"
                      placeholder="Buscá por nombre, teléfono o DNI"
                      maxLength={160}
                      required
                      options={
                        customerMatches.result.status === 'success'
                          ? customerMatches.result.data
                          : []
                      }
                      selected={customer}
                      onSelect={chooseCustomer}
                      search={customerSearch}
                      onSearch={setCustomerSearch}
                      display={customerName}
                      renderOption={customerLabel}
                      error={fields.customerId}
                      loading={
                        customerQuery &&
                        customerMatches.result.status === 'loading'
                          ? 'Buscando clientes…'
                          : undefined
                      }
                      empty={
                        customerMatches.result.status === 'success'
                          ? 'No encontramos clientes para esta búsqueda.'
                          : undefined
                      }
                    />
                    {ownerLoading && (
                      <output>Cargando titular del vehículo…</output>
                    )}
                    {ownerId && owner.result.status === 'error' && (
                      <VehicleQueryError
                        title="No pudimos cargar el titular del vehículo."
                        message={owner.result.message}
                        retry={owner.retry}
                      />
                    )}
                    {customerMatches.result.status === 'error' && (
                      <VehicleQueryError
                        title="No pudimos buscar clientes."
                        message={customerMatches.result.message}
                        retry={customerMatches.retry}
                      />
                    )}
                    {customerLoadError && !customer && (
                      <Alert tone="error">{customerLoadError}</Alert>
                    )}
                    {customer && (
                      <div className="work-order-desktop">
                        <Field
                          label="Teléfono de contacto"
                          name="contactPhone"
                          value={customer.phone}
                          readOnly
                        />
                      </div>
                    )}
                  </>
                )}
                {!lockedCustomer && (
                  <button
                    className={
                      customer && !newCustomer
                        ? 'secondary work-order-desktop'
                        : 'secondary'
                    }
                    type="button"
                    onClick={() => {
                      setNewCustomer(!newCustomer);
                      setVehicleSearch('');
                      if (!lockedVehicle) setVehicle(undefined);
                    }}
                  >
                    {newCustomer
                      ? 'Elegir cliente existente'
                      : '+ Crear cliente'}
                  </button>
                )}
              </div>
              <div className="intake-party">
                {lockedVehicle ? (
                  <Field
                    label="Vehículo vinculado"
                    name="linkedVehicle"
                    value={vehicleLabel(lockedVehicle)}
                    readOnly
                    error={fields.vehicleId}
                  />
                ) : newVehicle ? (
                  <>
                    <VehiclePlateField
                      name="plate"
                      value={vehicleDraft.plate}
                      error={fields['vehicle.plate']}
                      onChange={(e) =>
                        setVehicleDraft({
                          ...vehicleDraft,
                          plate: e.target.value,
                        })
                      }
                    />
                    <div className="intake-vehicle-fields">
                      <Field
                        label="Marca"
                        name="brand"
                        maxLength={80}
                        value={vehicleDraft.brand}
                        error={fields['vehicle.brand']}
                        onChange={(e) =>
                          setVehicleDraft({
                            ...vehicleDraft,
                            brand: e.target.value,
                          })
                        }
                      />
                      <Field
                        label="Modelo"
                        name="model"
                        maxLength={100}
                        value={vehicleDraft.model}
                        error={fields['vehicle.model']}
                        onChange={(e) =>
                          setVehicleDraft({
                            ...vehicleDraft,
                            model: e.target.value,
                          })
                        }
                      />
                      <Field
                        label="Año"
                        name="year"
                        inputMode="numeric"
                        value={vehicleDraft.year}
                        error={fields['vehicle.year']}
                        onChange={(e) =>
                          setVehicleDraft({
                            ...vehicleDraft,
                            year: e.target.value,
                          })
                        }
                      />
                    </div>
                    <VehicleVinField
                      label="N.º de chasis (VIN)"
                      name="vin"
                      value={vehicleDraft.vin}
                      error={fields['vehicle.vin']}
                      onChange={(e) =>
                        setVehicleDraft({
                          ...vehicleDraft,
                          vin: e.target.value,
                        })
                      }
                    />
                  </>
                ) : (
                  <>
                    {customer && !newCustomer ? (
                      <>
                        <RecordCombo
                          key={customer.id}
                          label="Vehículo"
                          placeholder="Seleccioná un vehículo del cliente"
                          maxLength={100}
                          options={vehicleOptions}
                          selected={vehicle}
                          onSelect={chooseVehicle}
                          search={vehicleSearch}
                          onSearch={setVehicleSearch}
                          display={vehicleLabel}
                          loading={
                            customerVehicles.result.status === 'loading'
                              ? 'Cargando vehículos…'
                              : undefined
                          }
                          empty={
                            customerVehicles.result.status === 'success'
                              ? 'No hay vehículos activos que coincidan.'
                              : undefined
                          }
                          error={fields.vehicleId}
                        />
                        {customerVehicles.result.status === 'error' && (
                          <VehicleQueryError
                            title="No pudimos cargar los vehículos del cliente."
                            message={customerVehicles.result.message}
                            retry={customerVehicles.retry}
                          />
                        )}
                      </>
                    ) : (
                      <RecordLookup
                        label="Vehículo"
                        placeholder="Buscá por patente, VIN, marca o modelo"
                        selected={vehicle}
                        onSelect={chooseVehicle}
                        search={listActiveVehicles}
                        display={vehicleLabel}
                        error={fields.vehicleId}
                      />
                    )}
                    {vehicle && (
                      <div className="intake-vehicle-fields work-order-desktop">
                        <Field
                          label="Patente"
                          name="selectedPlate"
                          value={vehiclePlate(vehicle.plate)}
                          readOnly
                        />
                        <Field
                          label="N.º de chasis (VIN)"
                          name="selectedVin"
                          value={vehicle.vin || 'Sin informar'}
                          readOnly
                        />
                      </div>
                    )}
                  </>
                )}
                {!lockedVehicle && (
                  <button
                    className={
                      vehicle && !newVehicle
                        ? 'secondary work-order-desktop'
                        : 'secondary'
                    }
                    type="button"
                    onClick={() => {
                      setVehicleSearch('');
                      setNewVehicle(!newVehicle);
                    }}
                  >
                    {newVehicle
                      ? 'Elegir vehículo existente'
                      : '+ Crear vehículo'}
                  </button>
                )}
              </div>
            </div>
          </section>
          <section className="work-order-panel">
            <div className="work-order-section-title">
              <h2>Recepción</h2>
              <p>Registrá qué pasó y en qué condiciones ingresó.</p>
            </div>
            <div className="intake-reception-fields">
              <Field
                name="receivedAt"
                label="Fecha de ingreso"
                type="datetime-local"
                value={receivedAt}
                onChange={(e) => setReceivedAt(e.target.value)}
                required
                error={fields.receivedAt}
              />
              <Field
                name="mileage"
                label="Kilometraje de la visita"
                inputMode="numeric"
                onChange={(event) =>
                  groupMileage(event.currentTarget, event.nativeEvent)
                }
                required
                error={fields.mileage}
                hint={
                  !newVehicle && vehicle?.mileage != null
                    ? `Último kilometraje registrado: ${vehicleMileage(vehicle.mileage)}.`
                    : undefined
                }
              />
              <FuelLevelField error={fields.fuelLevel} />
            </div>
            <div className="field">
              <label htmlFor={issueId}>Motivo del ingreso</label>
              <textarea
                id={issueId}
                name="reportedIssue"
                defaultValue={appointment?.reason}
                required
                rows={2}
                maxLength={2000}
                placeholder="Describí el problema informado por el cliente"
                aria-invalid={fields.reportedIssue ? true : undefined}
                aria-describedby={
                  fields.reportedIssue ? `${issueId}-error` : undefined
                }
              />
              {fields.reportedIssue && (
                <p id={`${issueId}-error`} className="field-error">
                  {fields.reportedIssue}
                </p>
              )}
            </div>
            {(error || Object.keys(fields).length > 0) && (
              <Alert tone="error">
                {error || 'Revisá los campos indicados.'}
              </Alert>
            )}
          </section>
        </fieldset>
        <aside className="work-order-panel intake-preview">
          <h2 className="work-order-eyebrow">Vista previa</h2>
          <div className="intake-preview-data">
            <strong>{previewVehicle || 'Elegí un vehículo'}</strong>
            {(previewPlate || previewCustomer) && (
              <p>
                {[previewPlate, previewCustomer].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <WorkOrderStatusBadge status="RECEIVED" />
          <p className="work-order-rule">
            El número se asigna al confirmar el ingreso.
          </p>
          <div className="intake-actions">
            <button
              type="submit"
              className="intake-confirm"
              disabled={saving || ownerLoading}
            >
              {saving
                ? 'Confirmando…'
                : conversion
                  ? 'Crear orden'
                  : 'Confirmar ingreso'}
            </button>
            {cancelButton}
          </div>
        </aside>
      </form>
    </Container>
  );
}
