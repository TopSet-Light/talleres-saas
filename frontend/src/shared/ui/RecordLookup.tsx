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
  draft,
}: Readonly<{
  label: string;
  placeholder: string;
  selected?: T;
  onSelect: (item: T | undefined) => void;
  search: ((query: string) => Promise<T[]>) | undefined;
  display: (item: T) => string;
  error?: string;
  draft?: {
    value: string;
    onChange: (value: string) => void;
    maxLength: number;
  };
}>) {
  const [localQuery, setLocalQuery] = useState('');
  const query = draft?.value ?? localQuery;
  const setQuery = draft?.onChange ?? setLocalQuery;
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
    <div
      className="record-lookup"
      onBlur={(event) => {
        if (draft && !event.currentTarget.contains(event.relatedTarget))
          setOpen(false);
      }}
    >
      <Field
        label={label}
        name={label}
        type="search"
        placeholder={placeholder}
        value={query}
        maxLength={draft?.maxLength}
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
      {search && open && query.trim() && (
        <LookupResults
          search={search}
          query={query.trim()}
          freeText={Boolean(draft)}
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
  freeText,
  search,
  query,
  label,
  display,
  onSelect,
}: Readonly<{
  search: (query: string) => Promise<T[]>;
  freeText: boolean;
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
  if (freeText && !result.data.length) return null;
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
