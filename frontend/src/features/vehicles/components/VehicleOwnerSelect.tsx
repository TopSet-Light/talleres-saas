import { useId } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import {
  listCustomers,
  type CustomerSummary,
} from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { VehicleQueryError } from './VehicleQueryError';

export function VehicleOwnerSelect({
  value,
  onChange,
  error,
  label = 'Titular',
  excludeCustomerId,
}: Readonly<{
  value: string;
  onChange: (id: string, customer?: CustomerSummary) => void;
  error?: string;
  label?: string;
  excludeCustomerId?: string;
}>) {
  const id = useId();
  const { result, retry } = useQuery(listCustomers, '');
  const options =
    result.status === 'success'
      ? result.data.filter((customer) => customer.id !== excludeCustomerId)
      : [];

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        name="customerId"
        required
        value={value}
        onChange={(event) => {
          const selected = event.target.value;
          onChange(
            selected,
            options.find((customer) => customer.id === selected),
          );
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        <option value="">Elegí un cliente</option>
        {options.map((customer) => (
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
      {result.status === 'success' && !options.length && (
        <output>
          {excludeCustomerId
            ? 'No hay otro cliente del taller para seleccionar.'
            : 'Registrá un cliente para asociarle el vehículo.'}
        </output>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
