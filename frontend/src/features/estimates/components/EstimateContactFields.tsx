import { useAnimatedSelection } from '../../../shared/ui/useAnimatedSelection';
import { useId } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { RecordLookup } from '../../../shared/ui/RecordLookup';
import { TextAreaField } from '../../../shared/ui/TextAreaField';
import {
  listCustomers,
  listCustomerVehicles,
} from '../../customers/api/customers';
import { listVehicles } from '../../vehicles/api/vehicles';
import type { DraftHeader } from '../lib/editor';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import type { EstimateVehicle } from '../api/estimates';
import { localDate } from '../lib/format';
import { EstimateIcon } from './EstimateIcons';
import { useDesktop } from './EstimateLayout';

type Props = Readonly<{
  form: DraftHeader;
  change: (patch: Partial<DraftHeader>) => void;
  fields: Record<string, string>;
}>;

async function activeCustomers(query: string) {
  return (await listCustomers(query)).filter((customer) => customer.active);
}

async function activeVehicles(query: string) {
  return (await listVehicles(query)).filter((vehicle) => vehicle.active);
}

function vehicleLabel({ year, ...vehicle }: EstimateVehicle) {
  return (
    [vehicleName(vehicle), year].filter(Boolean).join(' ') +
    (vehicle.plate ? ' · ' + vehiclePlate(vehicle.plate) : '')
  );
}

function CustomerVehicleSelect({
  customerId,
  selected,
  onSelect,
  error,
}: Readonly<{
  customerId: string;
  selected?: EstimateVehicle;
  onSelect: (vehicle?: EstimateVehicle) => void;
  error?: string;
}>) {
  const id = useId();
  const { result, retry } = useQuery(listCustomerVehicles, customerId);
  const vehicles: EstimateVehicle[] =
    result.status === 'success'
      ? result.data.filter((vehicle) => vehicle.active)
      : [];
  // Conservar el vínculo histórico si el vehículo cambió de titular o se archivó.
  if (selected && !vehicles.some((vehicle) => vehicle.id === selected.id)) {
    vehicles.unshift(selected);
  }
  return (
    <div className="field">
      <label htmlFor={id}>Vehículo (opcional)</label>
      <select
        id={id}
        value={selected?.id ?? ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + '-error' : undefined}
        onChange={(event) =>
          onSelect(
            vehicles.find((vehicle) => vehicle.id === event.target.value),
          )
        }
      >
        <option value="">
          {result.status === 'loading'
            ? 'Cargando vehículos…'
            : result.status === 'success' && !vehicles.length
              ? 'Sin vehículos activos'
              : 'Seleccionar vehículo'}
        </option>
        {vehicles.map((vehicle) => (
          <option key={vehicle.id} value={vehicle.id}>
            {vehicleLabel(vehicle)}
          </option>
        ))}
      </select>
      {error && (
        <p className="field-error" id={id + '-error'}>
          {error}
        </p>
      )}
      {result.status === 'error' && (
        <Alert tone="error">
          {result.message}{' '}
          <button type="button" className="secondary" onClick={retry}>
            Reintentar
          </button>
        </Alert>
      )}
    </div>
  );
}

export function EstimateContactFields({
  form,
  change,
  fields,
  hasSource,
}: Props & Readonly<{ hasSource: boolean }>) {
  const selection = useAnimatedSelection<HTMLDivElement>();
  const desktop = useDesktop();
  const manual = form.vehicleMode === 'text';

  function setRecipient(recipient: DraftHeader['recipient']) {
    // El vehículo acompaña al destinatario mientras no haya nada cargado.
    const untouched = manual
      ? !(
          form.vehicleDescription ||
          form.vehicleBrand ||
          form.vehicleModel ||
          form.vehicleYear ||
          form.vehiclePlate
        )
      : !form.vehicle;
    change({
      recipient,
      ...(recipient === 'customer' &&
        form.recipient !== recipient && { vehicle: undefined }),
      ...(untouched && {
        vehicleMode: recipient === 'customer' ? 'registered' : 'text',
      }),
    });
  }

  return (
    <section className="quote-card">
      <fieldset className="quote-contact-fields" disabled={hasSource}>
        <div className="quote-card-head">
          <h2>Contacto y vehículo</h2>
          <div
            ref={selection}
            className="quote-segments animated-selection"
            role="group"
            aria-label="Tipo de destinatario"
          >
            <button
              type="button"
              aria-pressed={form.recipient === 'contact'}
              onClick={() => setRecipient('contact')}
            >
              {desktop ? 'Contacto sin ficha' : 'Sin ficha'}
            </button>
            <button
              type="button"
              aria-pressed={form.recipient === 'customer'}
              onClick={() => setRecipient('customer')}
            >
              Cliente registrado
            </button>
          </div>
        </div>
        <div className="quote-fields">
          {form.recipient === 'contact' ? (
            <>
              <Field
                label="Nombre"
                name="contactName"
                autoComplete="name"
                required
                maxLength={160}
                value={form.contact.name}
                error={fields['contact.name'] ?? fields.customerId}
                onChange={(event) =>
                  change({
                    contact: { ...form.contact, name: event.target.value },
                  })
                }
              />
              <Field
                label="Teléfono"
                name="contactPhone"
                type="tel"
                autoComplete="tel"
                placeholder="Ej. 351 555 0123"
                maxLength={40}
                value={form.contact.phone ?? ''}
                error={fields['contact.phone']}
                onChange={(event) =>
                  change({
                    contact: { ...form.contact, phone: event.target.value },
                  })
                }
              />
            </>
          ) : (
            <RecordLookup
              label="Cliente"
              placeholder="Buscar por nombre o teléfono"
              selected={form.customer}
              onSelect={(customer) => change({ customer, vehicle: undefined })}
              search={activeCustomers}
              display={(customer) => customer.name ?? customer.phone}
              error={fields.customerId}
            />
          )}
          {manual ? (
            <>
              {form.vehicleDescription && (
                <p className="quote-muted">
                  Descripción anterior: {form.vehicleDescription}
                </p>
              )}
              <Field
                label="Marca"
                name="vehicleBrand"
                maxLength={80}
                placeholder="Ej. Fiat"
                value={form.vehicleBrand}
                error={fields.vehicleBrand ?? fields.vehicleId}
                onChange={(event) =>
                  change({ vehicleBrand: event.target.value })
                }
              />
              <Field
                label="Modelo"
                name="vehicleModel"
                maxLength={100}
                placeholder="Ej. Cronos"
                value={form.vehicleModel}
                error={fields.vehicleModel}
                onChange={(event) =>
                  change({ vehicleModel: event.target.value })
                }
              />
              <Field
                label="Patente"
                name="vehiclePlate"
                autoCapitalize="characters"
                maxLength={20}
                placeholder="Ej. AB123CD"
                value={form.vehiclePlate}
                error={fields.vehiclePlate}
                onChange={(event) =>
                  change({ vehiclePlate: event.target.value.toUpperCase() })
                }
              />
              <Field
                label="Año (opcional)"
                name="vehicleYear"
                inputMode="numeric"
                maxLength={4}
                placeholder="Ej. 2023"
                value={form.vehicleYear}
                error={fields.vehicleYear}
                onChange={(event) =>
                  change({ vehicleYear: event.target.value })
                }
              />
            </>
          ) : form.recipient === 'customer' && form.customer && !hasSource ? (
            <CustomerVehicleSelect
              customerId={form.customer.id}
              selected={form.vehicle}
              onSelect={(vehicle) => change({ vehicle })}
              error={fields.vehicleId}
            />
          ) : (
            <RecordLookup
              label="Vehículo (opcional)"
              placeholder="Buscar por patente o VIN"
              selected={form.vehicle}
              onSelect={(vehicle) => change({ vehicle })}
              search={activeVehicles}
              display={vehicleLabel}
              error={fields.vehicleId}
            />
          )}
        </div>
        {!hasSource && (
          <button
            type="button"
            className="quote-link"
            onClick={() =>
              change({ vehicleMode: manual ? 'registered' : 'text' })
            }
          >
            {manual
              ? 'Buscar vehículo registrado'
              : 'Cargar vehículo manualmente'}
          </button>
        )}
      </fieldset>
    </section>
  );
}

export function EstimateTermsFields({
  form,
  change,
  fields,
  editing,
}: Props & Readonly<{ editing: boolean }>) {
  const contact = form.recipient === 'contact';
  return (
    <section className="quote-card">
      <h2>Vigencia y condiciones</h2>
      <div className="quote-validity-field">
        <Field
          label="Vigencia"
          name="validUntil"
          type="date"
          min={localDate()}
          required={editing}
          value={form.validUntil}
          error={fields.validUntil}
          hint={
            editing
              ? undefined
              : 'Si la dejás vacía, se usa la vigencia del taller.'
          }
          onChange={(event) => change({ validUntil: event.target.value })}
        />
      </div>
      <details
        className="quote-extra"
        open={
          fields['contact.email'] || fields.terms || fields.notes
            ? true
            : undefined
        }
      >
        <summary>
          <span>
            <strong>Más datos y condiciones</strong>
            <small>
              {contact
                ? 'Email, condiciones y observaciones'
                : 'Condiciones y observaciones'}
            </small>
          </span>
          <EstimateIcon name="expand" />
        </summary>
        <div>
          {contact && (
            <Field
              label="Email (opcional)"
              name="contactEmail"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={form.contact.email ?? ''}
              error={fields['contact.email']}
              onChange={(event) =>
                change({
                  contact: { ...form.contact, email: event.target.value },
                })
              }
            />
          )}
          <TextAreaField
            label="Condiciones"
            name="terms"
            rows={3}
            maxLength={2000}
            value={form.terms ?? ''}
            error={fields.terms}
            onChange={(event) => change({ terms: event.target.value })}
          />
          <TextAreaField
            label="Observaciones"
            name="notes"
            rows={3}
            maxLength={2000}
            value={form.notes}
            error={fields.notes}
            onChange={(event) => change({ notes: event.target.value })}
          />
        </div>
      </details>
    </section>
  );
}
