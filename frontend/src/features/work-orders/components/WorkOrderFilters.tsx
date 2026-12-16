import { useQuery } from '../../../shared/api/useQuery';
import { listMechanics } from '../api/work-orders';

/** HIS-05 · Filtros que se suman al de estado. Las fechas son de ingreso, en hora argentina. */
export type WorkOrderFilterValues = {
  receivedFrom: string;
  receivedTo: string;
  mechanicId: string;
};

export const noFilters: WorkOrderFilterValues = {
  receivedFrom: '',
  receivedTo: '',
  mechanicId: '',
};

export function invalidRange({
  receivedFrom,
  receivedTo,
}: WorkOrderFilterValues) {
  return Boolean(receivedFrom && receivedTo && receivedFrom > receivedTo);
}

/** Parámetros para `GET /api/work-orders`. Un rango invertido no se envía. */
export function filterParams(values: WorkOrderFilterValues) {
  const params: Record<string, string> = {};
  if (!invalidRange(values)) {
    if (values.receivedFrom) params.receivedFrom = values.receivedFrom;
    if (values.receivedTo) params.receivedTo = values.receivedTo;
  }
  if (values.mechanicId) params.mechanicId = values.mechanicId;
  return params;
}

export function WorkOrderFilters({
  history = false,
  custom = true,
  values,
  onChange,
  canFilterMechanic,
  disabled,
}: Readonly<{
  history?: boolean;
  custom?: boolean;
  values: WorkOrderFilterValues;
  onChange: (values: WorkOrderFilterValues) => void;
  canFilterMechanic: boolean;
  disabled: boolean;
}>) {
  const set =
    (field: keyof WorkOrderFilterValues) =>
    (event: { currentTarget: { value: string } }) =>
      onChange({ ...values, [field]: event.currentTarget.value });
  const inverted = invalidRange(values);

  return (
    <fieldset className="work-order-filters" disabled={disabled}>
      <legend className="visually-hidden">Filtros de órdenes</legend>
      {custom && (
        <>
          <label className="field">
            <span>{history ? 'Cierre' : 'Ingreso'} desde</span>
            <input
              type="date"
              value={values.receivedFrom}
              max={values.receivedTo || undefined}
              onChange={set('receivedFrom')}
            />
          </label>
          <label className="field">
            <span>{history ? 'Cierre' : 'Ingreso'} hasta</span>
            <input
              type="date"
              value={values.receivedTo}
              min={values.receivedFrom || undefined}
              aria-invalid={inverted || undefined}
              aria-describedby={inverted ? 'work-order-range-error' : undefined}
              onChange={set('receivedTo')}
            />
          </label>
        </>
      )}{' '}
      {canFilterMechanic && (
        <MechanicFilter
          value={values.mechanicId}
          onChange={set('mechanicId')}
        />
      )}
      {inverted && (
        <p id="work-order-range-error" className="field-error" role="alert">
          La fecha final no puede ser anterior a la inicial.
        </p>
      )}
    </fieldset>
  );
}

function MechanicFilter({
  value,
  onChange,
}: Readonly<{
  value: string;
  onChange: (event: { currentTarget: { value: string } }) => void;
}>) {
  const { result, retry } = useQuery(listMechanics, 'mechanics');
  return (
    <label className="field">
      <span>Mecánico</span>
      <select value={value} onChange={onChange}>
        <option value="">Todos</option>
        <option value="unassigned">Sin asignar</option>
        {result.status === 'success' &&
          result.data.map((mechanic) => (
            <option key={mechanic.id} value={mechanic.id}>
              {mechanic.name}
            </option>
          ))}
      </select>
      {result.status === 'error' && (
        <small>
          No pudimos cargar los mecánicos.{' '}
          <button type="button" className="link-button" onClick={retry}>
            Reintentar
          </button>
        </small>
      )}
    </label>
  );
}
