import type { Ref } from 'react';
import './record-list-controls.css';

export function RecordListControls({
  searchId,
  searchRef,
  searchLabel,
  placeholder = searchLabel,
  searchValue,
  onSearchChange,
  statusLabel,
  status,
  onStatusChange,
  create,
}: Readonly<{
  searchId: string;
  searchRef: Ref<HTMLInputElement>;
  searchLabel: string;
  placeholder?: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  statusLabel: string;
  status: string;
  onStatusChange: (value: string) => void;
  create?: { label: string; onClick: () => void };
}>) {
  return (
    <div className="record-list-controls">
      <label className="record-list-search">
        <span aria-hidden="true">⌕</span>
        <span className="visually-hidden">{searchLabel}</span>
        <input
          id={searchId}
          ref={searchRef}
          type="search"
          value={searchValue}
          maxLength={160}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </label>
      <select
        className="record-list-status"
        aria-label={statusLabel}
        value={status}
        onChange={(event) => onStatusChange(event.target.value)}
      >
        <option value="activos">Activos</option>
        <option value="archivados">Archivados</option>
        <option value="todos">Todos</option>
      </select>
      {create && (
        <button
          type="button"
          className="primary record-list-create"
          aria-haspopup="dialog"
          onClick={create.onClick}
        >
          + {create.label}
        </button>
      )}
    </div>
  );
}
