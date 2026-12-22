import useAutocomplete from '@mui/material/useAutocomplete';
import { useId, useState } from 'react';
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
  variant = 'dropdown',
  excludeCustomerId,
}: Readonly<{
  value: string;
  onChange: (id: string, customer?: CustomerSummary) => void;
  error?: string;
  label?: string;
  variant?: 'dropdown' | 'rows';
  excludeCustomerId?: string;
}>) {
  const id = useId();
  const rows = variant === 'rows';
  const display = (customer: CustomerSummary) =>
    rows && customer.name
      ? customer.name
      : customerName(customer) + ' · ' + customer.phone;
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<CustomerSummary>();
  const current = selected?.id === value ? selected : null;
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
  const {
    getRootProps,
    getInputProps,
    getListboxProps,
    getOptionProps,
    popupOpen,
  } = useAutocomplete<CustomerSummary>({
    id,
    options,
    value: current,
    inputValue: search,
    openOnFocus: true,
    clearOnBlur: false,
    selectOnFocus: true,
    filterOptions: (items) => items,
    getOptionKey: (customer) => customer.id,
    getOptionLabel: display,
    isOptionEqualToValue: (a, b) => a.id === b.id,
    onInputChange: (_, text, reason) => {
      setSearch(text);
      if (reason === 'input' && current) {
        setSelected(undefined);
        onChange('');
      }
    },
    onChange: (_, customer) => {
      setSelected(customer ?? undefined);
      onChange(customer?.id ?? '', customer ?? undefined);
    },
  });
  return (
    <div className="field vehicle-owner-picker" {...getRootProps()}>
      <label htmlFor={id}>{label}</label>
      <input
        {...getInputProps()}
        type={rows ? 'search' : 'text'}
        placeholder="Buscar por nombre o teléfono"
        maxLength={160}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + '-error' : undefined}
      />
      {popupOpen && options.length > 0 && (
        <ul
          {...getListboxProps()}
          aria-label="Clientes activos"
          className={rows ? 'record-lookup-results' : 'vehicle-owner-options'}
        >
          {options.map((option, index) => {
            const { key, ...props } = getOptionProps({ option, index });
            return (
              <li key={key} {...props}>
                {display(option)}
                {rows &&
                  option.name &&
                  options.some(
                    (other) =>
                      other.id !== option.id && other.name === option.name,
                  ) &&
                  ' · ' + option.phone}
              </li>
            );
          })}
          {result.status === 'success' && result.data.hasNext && (
            <li role="presentation" className="vehicle-owner-hint">
              Hay más resultados. Precisá el nombre o teléfono.
            </li>
          )}
        </ul>
      )}
      {popupOpen && result.status === 'loading' && (
        <output>Cargando clientes…</output>
      )}
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar los clientes."
          message={result.message}
          retry={retry}
        />
      )}
      {popupOpen && result.status === 'success' && !options.length && (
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
