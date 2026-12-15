import { useId, useState } from 'react';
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
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<CustomerSummary>();
  const query = search.trim();
  const { result, retry } = useQuery(listCustomers, query, query ? 250 : 0);
  const options =
    result.status === 'success'
      ? result.data.filter(
          (customer) => customer.active && customer.id !== excludeCustomerId,
        )
      : [];
  const visibleOptions =
    selected?.id === value && !options.some(({ id }) => id === value)
      ? [selected, ...options]
      : options;

  return (
    <div className="field">
      <label htmlFor={`${id}-search`}>
        Buscar cliente por nombre o teléfono
      </label>
      <input
        id={`${id}-search`}
        type="search"
        value={search}
        maxLength={160}
        autoComplete="off"
        onChange={(event) => setSearch(event.target.value)}
      />
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        name="customerId"
        required
        value={value}
        onChange={(event) => {
          const customer = visibleOptions.find(
            ({ id }) => id === event.target.value,
          );
          setSelected(customer);
          onChange(customer?.id ?? '', customer);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        <option value="">Elegí un cliente</option>
        {visibleOptions.map((customer) => (
          <option key={customer.id} value={customer.id}>
            {customerName(customer)} · {customer.phone}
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
          {query
            ? 'No encontramos clientes activos para esta búsqueda.'
            : excludeCustomerId
              ? 'No hay otro cliente activo para seleccionar.'
              : 'Registrá un cliente activo para asociarle el vehículo.'}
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
