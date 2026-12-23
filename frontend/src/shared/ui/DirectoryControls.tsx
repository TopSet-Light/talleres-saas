import type { ReactNode, Ref } from 'react';
import { useSegmentDirection } from './useSegmentDirection';
import { Modal } from './Modal';
import type { RecordAction } from './RecordActions';
import { RecordIcon } from './RecordIcon';

const states = [
  { value: 'activos', label: 'Activos' },
  { value: 'archivados', label: 'Archivados' },
  { value: 'todos', label: 'Todos' },
] as const;

/** Búsqueda y estado de un listado de fichas. */
export function DirectoryFilters({
  search,
  statusLabel,
  status,
  onStatusChange,
}: Readonly<{
  search: {
    label: string;
    placeholder: string;
    value: string;
    onChange: (value: string) => void;
    id?: string;
    ref?: Ref<HTMLInputElement>;
  };
  statusLabel: string;
  status: (typeof states)[number]['value'];
  onStatusChange: (value: string) => void;
}>) {
  const activeIndex = states.findIndex(({ value }) => value === status);
  const direction = useSegmentDirection(activeIndex);

  return (
    <div className="record-filters">
      <label className="record-search">
        <RecordIcon name="search" />
        <input
          id={search.id}
          ref={search.ref}
          type="search"
          aria-label={search.label}
          placeholder={search.placeholder}
          value={search.value}
          maxLength={160}
          autoComplete="off"
          onChange={(event) => search.onChange(event.target.value)}
        />
      </label>
      <div
        className="record-segments record-rubber"
        role="group"
        aria-label={statusLabel}
        data-direction={direction}
      >
        {states.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => onStatusChange(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Botón «⋯» de cada tarjeta. */
export function DirectoryMoreButton({
  label,
  onClick,
}: Readonly<{ label: string; onClick: () => void }>) {
  return (
    <button
      type="button"
      className="record-more"
      aria-haspopup="dialog"
      aria-label={`Más acciones de ${label}`}
      onClick={onClick}
    >
      <RecordIcon name="more" />
    </button>
  );
}

type Paging = {
  page: number;
  pages: number;
  first: number;
  last: number;
  total: number;
  goToPage: (page: number) => void;
};

/** «Mostrando 1–10 de 50», arriba de las tarjetas en el celular. */
export function DirectoryCount({
  paging,
  singular,
  plural,
}: Readonly<{ paging: Paging; singular: string; plural: string }>) {
  return (
    <p className="record-count">
      Mostrando {paging.first}–{paging.last} de{' '}
      {paging.total.toLocaleString('es-AR')}{' '}
      {paging.total === 1 ? singular : plural}
    </p>
  );
}

/** Paginación del celular: Anterior y Siguiente. */
export function DirectoryPages({
  paging,
  plural,
}: Readonly<{ paging: Paging; plural: string }>) {
  if (paging.pages <= 1) return null;
  return (
    <nav className="record-pages" aria-label={`Páginas de ${plural}`}>
      <button
        type="button"
        className="secondary"
        disabled={paging.page === 1}
        onClick={() => paging.goToPage(paging.page - 1)}
      >
        Anterior
      </button>
      <span>
        Página {paging.page} de {paging.pages}
      </span>
      <button
        type="button"
        className="secondary"
        disabled={paging.page === paging.pages}
        onClick={() => paging.goToPage(paging.page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}

/** Hoja con las acciones de una ficha del listado. */
export function RecordActionsSheet({
  title,
  eyebrow,
  description,
  edit,
  active,
  onAction,
  onDismiss,
}: Readonly<{
  title: string;
  eyebrow: string;
  description: ReactNode;
  edit: { label: string; detail: string };
  /** Una ficha archivada no se vuelve a archivar. */
  active: boolean;
  onAction: (kind: RecordAction) => void;
  onDismiss: () => void;
}>) {
  return (
    <Modal
      title={title}
      eyebrow={eyebrow}
      description={description}
      busy={false}
      onDismiss={onDismiss}
    >
      <div className="record-sheet-actions">
        <button type="button" onClick={() => onAction('edit')}>
          <RecordIcon name="edit" />
          <span>
            <strong>{edit.label}</strong>
            <small>{edit.detail}</small>
          </span>
        </button>
        {active && (
          <button type="button" onClick={() => onAction('archive')}>
            <RecordIcon name="archive" />
            <span>
              <strong>Archivar</strong>
              <small>Queda en Archivados, con su historial</small>
            </span>
          </button>
        )}
        <button type="button" data-danger onClick={() => onAction('delete')}>
          <RecordIcon name="delete" />
          <span>
            <strong>Eliminar</strong>
            <small>Definitivo; pide confirmación</small>
          </span>
        </button>
      </div>
    </Modal>
  );
}
