import { Field } from '../../../shared/ui/Field';
import { listCustomers } from '../../customers/api/customers';
import { listVehicles } from '../../vehicles/api/vehicles';
import { RecordLookup } from '../../../shared/ui/RecordLookup';
import type { DraftHeader } from '../lib/editor';
import { localDate, vehicleLabel } from '../lib/format';

async function activeCustomers(query: string) {
  return (await listCustomers(query)).filter((customer) => customer.active);
}

async function activeVehicles(query: string) {
  return (await listVehicles(query)).filter((vehicle) => vehicle.active);
}

export function EstimateContactFields({
  form,
  change,
  fields,
  hasSource,
  editing,
}: Readonly<{
  form: DraftHeader;
  change: (patch: Partial<DraftHeader>) => void;
  fields: Record<string, string>;
  hasSource: boolean;
  editing: boolean;
}>) {
  const selected = form.vehicleMode === 'registered' ? form.vehicle : undefined;
  return (
    <section className="estimate-panel" aria-labelledby="estimate-contact">
      <h2 id="estimate-contact" className="estimate-form-section-title">
        Contacto y condiciones
      </h2>
      <fieldset className="estimate-fields" disabled={hasSource}>
        <div
          className="estimate-choice"
          role="group"
          aria-label="Tipo de destinatario"
        >
          <button
            type="button"
            aria-pressed={form.recipient === 'contact'}
            onClick={() => change({ recipient: 'contact' })}
          >
            Contacto sin ficha
          </button>
          <button
            type="button"
            aria-pressed={form.recipient === 'customer'}
            onClick={() => change({ recipient: 'customer' })}
          >
            Cliente registrado
          </button>
        </div>
        {form.recipient === 'contact' ? (
          <div className="estimate-fields-pair">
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
          </div>
        ) : (
          <RecordLookup
            label="Cliente"
            placeholder="Buscar por nombre o teléfono"
            selected={form.customer}
            onSelect={(customer) => change({ customer })}
            search={activeCustomers}
            display={(customer) => customer.name ?? customer.phone}
            error={fields.customerId}
          />
        )}
        <div className="estimate-fields">
          {form.vehicleMode === 'registered' && (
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
          {form.vehicleMode === 'text' && form.vehicleDescription && (
            <p className="estimate-muted">
              Descripción anterior: {form.vehicleDescription}
            </p>
          )}
          {(form.vehicleMode === 'text' || selected) && (
            <div className="estimate-fields-pair estimate-vehicle-fields">
              <Field
                label="Marca (opcional)"
                name="vehicleBrand"
                maxLength={80}
                placeholder={selected ? 'Sin informar' : 'Ej. Fiat'}
                readOnly={Boolean(selected)}
                value={selected ? (selected.brand ?? '') : form.vehicleBrand}
                error={fields.vehicleBrand ?? fields.vehicleId}
                onChange={(event) =>
                  change({ vehicleBrand: event.target.value })
                }
              />
              <Field
                label="Modelo (opcional)"
                name="vehicleModel"
                maxLength={100}
                placeholder={selected ? 'Sin informar' : 'Ej. Cronos'}
                readOnly={Boolean(selected)}
                value={selected ? (selected.model ?? '') : form.vehicleModel}
                error={fields.vehicleModel}
                onChange={(event) =>
                  change({ vehicleModel: event.target.value })
                }
              />
              <Field
                label="Patente (opcional)"
                name="vehiclePlate"
                autoCapitalize="characters"
                maxLength={20}
                placeholder={selected ? 'Sin informar' : 'Ej. AB123CD'}
                readOnly={Boolean(selected)}
                value={selected ? (selected.plate ?? '') : form.vehiclePlate}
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
                placeholder={selected ? 'Sin informar' : 'Ej. 2023'}
                readOnly={Boolean(selected)}
                value={selected ? (selected.year ?? '') : form.vehicleYear}
                error={fields.vehicleYear}
                onChange={(event) =>
                  change({ vehicleYear: event.target.value })
                }
              />
            </div>
          )}
          {!hasSource && (
            <button
              type="button"
              className="estimate-text-button"
              onClick={() =>
                change({
                  vehicleMode:
                    form.vehicleMode === 'text' ? 'registered' : 'text',
                })
              }
            >
              {form.vehicleMode === 'text'
                ? 'Buscar vehículo registrado'
                : 'Cargar vehículo manualmente'}
            </button>
          )}
        </div>
      </fieldset>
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
      <details
        className="estimate-extra"
        open={
          fields['contact.email'] || fields.terms || fields.notes
            ? true
            : undefined
        }
      >
        <summary>Más datos y condiciones</summary>
        <div className="estimate-fields">
          {form.recipient === 'contact' && (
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
          <label className="field">
            <span>Condiciones</span>
            <textarea
              name="terms"
              maxLength={2000}
              value={form.terms ?? ''}
              onChange={(event) => change({ terms: event.target.value })}
            />
            {fields.terms && (
              <span className="field-error">{fields.terms}</span>
            )}
          </label>
          <label className="field">
            <span>Observaciones</span>
            <textarea
              name="notes"
              maxLength={2000}
              value={form.notes}
              onChange={(event) => change({ notes: event.target.value })}
            />
            {fields.notes && (
              <span className="field-error">{fields.notes}</span>
            )}
          </label>
        </div>
      </details>
    </section>
  );
}
