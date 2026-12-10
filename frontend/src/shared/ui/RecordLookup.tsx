import { useState } from 'react';
import { useQuery } from '../api/useQuery';
import { Alert } from './Alert';
import { Field } from './Field';
import './record-lookup.css';

export function RecordLookup<T extends { id: string }>({
  label,
  placeholder,
  selected,
  onSelect,
  search,
  display,
  error,
}: Readonly<{
  label: string;
  placeholder: string;
  selected?: T;
  onSelect: (item: T | undefined) => void;
  search: (query: string) => Promise<T[]>;
  display: (item: T) => string;
  error?: string;
}>) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  if (selected) {
    return (
      <div className="record-lookup-selection">
        <Field
          label={label}
          name={label}
          readOnly
          value={display(selected)}
          error={error}
        />
        <button
          type="button"
          className="secondary"
          aria-label={`Cambiar ${label.toLowerCase()}`}
          onClick={() => {
            onSelect(undefined);
            setQuery('');
            setOpen(true);
          }}
        >
          Cambiar
        </button>
      </div>
    );
  }

  return (
    <div className="record-lookup">
      <Field
        label={label}
        name={label}
        type="search"
        placeholder={placeholder}
        value={query}
        error={error}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
          if (event.key === 'Enter') {
            event.preventDefault();
            setOpen(true);
          }
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
      />
      {open && query.trim() && (
        <LookupResults
          search={search}
          query={query.trim()}
          label={label}
          display={display}
          onSelect={(item) => {
            onSelect(item);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function LookupResults<T extends { id: string }>({
  search,
  query,
  label,
  display,
  onSelect,
}: Readonly<{
  search: (query: string) => Promise<T[]>;
  query: string;
  label: string;
  display: (item: T) => string;
  onSelect: (item: T) => void;
}>) {
  const { result, retry } = useQuery(search, query, 250);
  if (result.status === 'loading') return <output>Buscando…</output>;
  if (result.status === 'error')
    return (
      <Alert tone="error">
        {result.message}{' '}
        <button className="secondary" type="button" onClick={retry}>
          Reintentar búsqueda
        </button>
      </Alert>
    );
  if (!result.data.length)
    return <output>No encontramos coincidencias.</output>;
  return (
    <ul
      className="record-lookup-results"
      aria-label={`Resultados de ${label.toLowerCase()}`}
    >
      {result.data.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="secondary"
            onClick={() => onSelect(item)}
          >
            {display(item)}
          </button>
        </li>
      ))}
    </ul>
  );
}
