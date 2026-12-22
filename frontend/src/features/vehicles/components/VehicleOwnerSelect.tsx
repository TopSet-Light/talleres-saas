import { RecordCombo } from '../../../shared/ui/RecordCombo';
import { useState } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import {
  searchActiveCustomers,
  type CustomerSummary,
} from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { VehicleQueryError } from './VehicleQueryError';

export function VehicleOwnerSelect({
  value,
  onChange,
  error,
  label = 'Titular',
  required = true,
  excludeCustomerId,
}: Readonly<{
  value: string;
  onChange: (id: string, customer?: CustomerSummary) => void;
  error?: string;
  label?: string;
  required?: boolean;
  excludeCustomerId?: string;
}>) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<CustomerSummary>();
  const current = selected?.id === value ? selected : undefined;
  const query = current ? '' : search.trim();
  const { result, retry } = useQuery(
    searchActiveCustomers,
    query,
    query ? 250 : 0,
  );
  const options =
    result.status === 'success'
      ? result.data.items.filter(
          (customer) => customer.active && customer.id !== excludeCustomerId,
        )
      : [];

  return (
    <>
      <RecordCombo
        label={label}
        placeholder="Buscar por nombre o teléfono"
        maxLength={160}
        required={required}
        error={error}
        options={options}
        selected={current}
        display={(customer) => customerName(customer) + ' · ' + customer.phone}
        renderOption={(customer) => (
          <span className="vehicle-owner-option">
            <b>{customerName(customer)}</b> <i>·</i>{' '}
            <span>{customer.phone}</span>
          </span>
        )}
        search={search}
        onSearch={setSearch}
        onSelect={(customer) => {
          setSelected(customer);
          onChange(customer?.id ?? '', customer);
        }}
        hint={
          result.status === 'success' && result.data.hasNext
            ? 'Hay más resultados. Precisá el nombre o teléfono.'
            : undefined
        }
        loading={result.status === 'loading' ? 'Cargando clientes…' : undefined}
        empty={
          result.status !== 'success'
            ? undefined
            : query
              ? 'No encontramos clientes activos para esta búsqueda.'
              : excludeCustomerId
                ? 'No hay otro cliente activo para seleccionar.'
                : required
                  ? 'Registrá un cliente activo para asociarle el vehículo.'
                  : 'No hay clientes activos.'
        }
      />
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar los clientes."
          message={result.message}
          retry={retry}
        />
      )}
    </>
  );
}
