import { useLocation, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { Field } from '../../../shared/ui/Field';
import { CustomerBack } from '../../customers/components/CustomerBack';
import { getVehicle, type Vehicle } from '../api/vehicles';
import { CurrentVehicleOwner } from '../components/CurrentVehicleOwner';
import { VehicleQueryError } from '../components/VehicleQueryError';
import { vehicleMileage, vehicleName, vehiclePlate } from '../lib/format';

export function VehicleIntakePage() {
  const { id = '' } = useParams();
  const { search, state } = useLocation();
  const { result, retry } = useQuery(getVehicle, id);

  return (
    <main className="vehicle-page">
      <header className="vehicle-heading">
        <div>
          <p className="vehicle-eyebrow">Orden de trabajo / Alta</p>
          <h1>Nuevo ingreso</h1>
          <p>Registrá la lectura de la visita.</p>
        </div>
      </header>
      {result.status === 'loading' && <output>Cargando vehículo…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar el vehículo."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && (
        <IntakeForm key={id} vehicle={result.data} />
      )}
      <CustomerBack to={`/vehiculos/${id}${search}`} state={state}>
        Volver al vehículo
      </CustomerBack>
    </main>
  );
}

function IntakeForm({ vehicle }: Readonly<{ vehicle: Vehicle }>) {
  return (
    <form
      className="vehicle-intake"
      onSubmit={(event) => event.preventDefault()}
    >
      <section className="vehicle-panel vehicle-form">
        <h2>Cliente y vehículo</h2>
        <CurrentVehicleOwner id={vehicle.customerId} label="Cliente" />
        <Field
          name="vehicle"
          label="Vehículo"
          readOnly
          value={`${vehicleName(vehicle)} · ${vehiclePlate(vehicle.plate)}`}
        />
      </section>
      <section className="vehicle-panel vehicle-form">
        <h2>Recepción</h2>
        <Field
          name="mileage"
          label="Kilometraje de la visita"
          type="number"
          min={0}
          max={2_147_483_647}
          step={1}
          required
          hint={
            vehicle.mileage === null
              ? 'Todavía no hay un kilometraje registrado.'
              : `Último kilometraje registrado: ${vehicleMileage(vehicle.mileage)}.`
          }
        />
        <p className="vehicle-caption" id="intake-availability">
          La confirmación del ingreso estará disponible al integrar Órdenes de
          trabajo.
        </p>
        <button type="submit" disabled aria-describedby="intake-availability">
          Confirmar ingreso
        </button>
      </section>
    </form>
  );
}
