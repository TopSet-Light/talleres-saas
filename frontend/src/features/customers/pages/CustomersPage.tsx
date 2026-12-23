import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import {
  DirectoryCount,
  DirectoryFilters,
  DirectoryMoreButton,
  DirectoryPages,
  RecordActionsSheet,
} from '../../../shared/ui/DirectoryControls';
import { useDirectory } from '../../../shared/ui/DirectoryPager';
import { Modal } from '../../../shared/ui/Modal';
import {
  RecordActions,
  type RecordAction,
} from '../../../shared/ui/RecordActions';
import { RecordHeading } from '../../../shared/ui/RecordHeading';
import { RecordIcon } from '../../../shared/ui/RecordIcon';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';
import { RecordStatus } from '../../../shared/ui/RecordStatus';
import { useMe } from '../../auth/providers/session';
import {
  archiveCustomer,
  deleteCustomer,
  type Customer,
  type CustomerSummary,
} from '../api/customers';
import { CustomerAvatar } from '../components/CustomerAvatar';
import {
  CUSTOMER_TYPE_LABEL,
  customerName,
  customerTaxLabel,
} from '../lib/format';
import {
  CustomerEditor,
  CustomerForm,
  NEW_CUSTOMER_HINT,
} from './CustomerFormPage';

const SEARCH_LABEL = 'Buscar nombre, teléfono o DNI/CUIT';

const emptyMessages = {
  activos: 'No hay clientes activos.',
  archivados: 'No hay clientes archivados.',
  todos: 'No hay clientes registrados.',
};

export function CustomersPage() {
  const me = useMe();
  // La tabla necesita más lugar que el resto del diseño de escritorio.
  const wide = useMediaQuery('(min-width: 1360px)');
  const { hash, search } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const stateFilter = params.get('estado');
  const status =
    stateFilter === 'archivados' || stateFilter === 'todos'
      ? stateFilter
      : 'activos';
  const canWrite = me?.permissions.includes('customers.write') ?? false;
  const [dialog, setDialog] = useState<
    | { kind: 'create' }
    | { kind: RecordAction | 'more'; customer: CustomerSummary }
  >();
  const [saving, setSaving] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [notice, setNotice] = useState<{ message: string; detail?: string }>();
  const {
    result,
    retry,
    items: customers,
    pager,
    paging,
    desktop,
  } = useDirectory<CustomerSummary>('customers', query, status);
  const input = useRef<HTMLInputElement>(null);
  const searchText = useSearchDraft(query, (text) => setFilter('q', text));

  useEffect(() => {
    if (hash === '#buscar-clientes') input.current?.focus();
  }, [hash]);

  function setFilter(key: 'q' | 'estado', value: string) {
    const next = new URLSearchParams(params);
    next.delete('pagina');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const cancelTo = `/clientes${search}`;
  const formModal = {
    onPending: setSaving,
    onDraftChange: setHasDraft,
    onSaved: (saved: Customer, reviewing: boolean) => {
      setHasDraft(false);
      setNotice({
        message:
          dialog?.kind === 'edit'
            ? 'Cambios guardados correctamente.'
            : 'Cliente guardado correctamente.',
        detail: `/clientes/${encodeURIComponent(saved.id)}${search}`,
      });
      if (!reviewing) setDialog(undefined);
      retry();
    },
  };

  return (
    <main className="record-page customer-page">
      <RecordHeading
        title="Clientes"
        eyebrow={desktop && 'Contactos'}
        back={desktop ? undefined : { to: '/mas', label: 'Volver al menú' }}
      >
        {canWrite && (
          <button
            type="button"
            className="record-strong"
            aria-haspopup="dialog"
            aria-label="Nuevo cliente"
            onClick={() => setDialog({ kind: 'create' })}
          >
            <RecordIcon name="add" />
            {desktop ? 'Nuevo cliente' : 'Nuevo'}
          </button>
        )}
      </RecordHeading>
      <DirectoryFilters
        search={{
          id: 'buscar-clientes',
          ref: input,
          label: SEARCH_LABEL,
          placeholder: desktop ? SEARCH_LABEL : 'Nombre, teléfono o DNI/CUIT',
          value: searchText.value,
          onChange: searchText.onChange,
        }}
        statusLabel="Estado del cliente"
        status={status}
        onStatusChange={(value) => setFilter('estado', value)}
      />
      {notice && (
        <Alert tone="success">
          {notice.message}{' '}
          {notice.detail && <Link to={notice.detail}>Ver ficha</Link>}
        </Alert>
      )}
      {result.status === 'loading' && (
        <RecordSkeleton
          label="Cargando clientes…"
          variant={wide ? 'table' : 'cards'}
        />
      )}
      {result.status === 'error' && (
        <RecordLoadError
          card
          title="No pudimos cargar los clientes."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' && !customers.length && (
        <div className="record-card record-message">
          <output>
            <strong>
              {query.trim()
                ? 'No encontramos clientes que coincidan con la búsqueda.'
                : emptyMessages[status]}
            </strong>
          </output>
          {query.trim() ? (
            <button
              type="button"
              className="secondary"
              onClick={() => setFilter('q', '')}
            >
              Limpiar búsqueda
            </button>
          ) : (
            status !== 'archivados' &&
            canWrite && (
              <button
                type="button"
                className="secondary"
                aria-haspopup="dialog"
                onClick={() => setDialog({ kind: 'create' })}
              >
                Nuevo cliente
              </button>
            )
          )}
        </div>
      )}
      {!desktop && paging && (
        <DirectoryCount paging={paging} singular="cliente" plural="clientes" />
      )}
      {customers.length > 0 &&
        (wide ? (
          <CustomerTable
            customers={customers}
            search={search}
            onAction={
              canWrite
                ? (kind, customer) => setDialog({ kind, customer })
                : undefined
            }
          />
        ) : (
          <CustomerCards
            customers={customers}
            search={search}
            onMore={
              canWrite
                ? (customer) => setDialog({ kind: 'more', customer })
                : undefined
            }
          />
        ))}
      {desktop
        ? pager
        : paging && <DirectoryPages paging={paging} plural="clientes" />}
      {dialog?.kind === 'more' && canWrite && (
        <RecordActionsSheet
          title={customerName(dialog.customer)}
          eyebrow="Clientes"
          description={`${dialog.customer.phone} · ${CUSTOMER_TYPE_LABEL[dialog.customer.type]}`}
          edit={{
            label: 'Editar cliente',
            detail: 'Contacto, dirección y notas',
          }}
          active={dialog.customer.active}
          onAction={(kind) => setDialog({ kind, customer: dialog.customer })}
          onDismiss={() => setDialog(undefined)}
        />
      )}
      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && canWrite && (
        <Modal
          title={dialog.kind === 'edit' ? 'Editar cliente' : 'Nuevo cliente'}
          eyebrow="Clientes"
          description={
            dialog.kind === 'edit'
              ? `${customerName(dialog.customer)} · ${dialog.customer.phone}`
              : NEW_CUSTOMER_HINT
          }
          size="form"
          dockedForm
          busy={saving}
          hasDraft={hasDraft}
          onDismiss={() => {
            setHasDraft(false);
            setDialog(undefined);
          }}
        >
          {(onCancel) =>
            dialog.kind === 'edit' ? (
              <CustomerEditor
                id={dialog.customer.id}
                cancelTo={cancelTo}
                modal={{ ...formModal, onCancel }}
              />
            ) : (
              <CustomerForm
                cancelTo={cancelTo}
                modal={{ ...formModal, onCancel }}
              />
            )
          }
        </Modal>
      )}
      {(dialog?.kind === 'archive' || dialog?.kind === 'delete') &&
        canWrite && (
          <ArchiveDialog
            permanent={dialog.kind === 'delete'}
            record="cliente"
            label={customerName(dialog.customer)}
            message={
              dialog.kind === 'delete'
                ? 'Esta acción es definitiva y no se puede deshacer. Para conservar la ficha, elegí Archivar.'
                : 'La ficha quedará disponible en Archivados, junto con sus vehículos e historial.'
            }
            archive={() =>
              dialog.kind === 'delete'
                ? deleteCustomer(dialog.customer.id)
                : archiveCustomer(dialog.customer.id)
            }
            onDismiss={() => setDialog(undefined)}
            onArchived={() => {
              setDialog(undefined);
              setNotice({
                message:
                  dialog.kind === 'delete'
                    ? 'Cliente eliminado.'
                    : 'Cliente archivado.',
              });
              retry();
            }}
          />
        )}
    </main>
  );
}

function CustomerTable({
  customers,
  search,
  onAction,
}: Readonly<{
  customers: CustomerSummary[];
  search: string;
  onAction?: (kind: RecordAction, customer: CustomerSummary) => void;
}>) {
  return (
    <table className="record-table customer-table" aria-label="Clientes">
      <thead>
        <tr>
          <th scope="col">Cliente</th>
          <th scope="col">Tipo</th>
          <th scope="col">Teléfono</th>
          <th scope="col">Vehículos</th>
          <th scope="col">Estado</th>
          {onAction && <th scope="col">Acciones</th>}
        </tr>
      </thead>
      <tbody>
        {customers.map((customer) => {
          const name = customerName(customer);
          const to = `/clientes/${customer.id}${search}`;
          return (
            <tr key={customer.id}>
              <th scope="row">
                <Link
                  viewTransition
                  className="customer-link"
                  to={to}
                  aria-label={name}
                >
                  <CustomerAvatar name={customer.name} />
                  <span>
                    <strong>{name}</strong>
                    <small>{customerTaxLabel(customer.taxId)}</small>
                  </span>
                </Link>
              </th>
              <td>{CUSTOMER_TYPE_LABEL[customer.type]}</td>
              <td>{customer.phone}</td>
              <td>
                <Link viewTransition to={`${to}#vehiculos`}>
                  Ver vehículos
                  <span className="visually-hidden"> de {name}</span>
                </Link>
              </td>
              <td>
                <RecordStatus active={customer.active} />
              </td>
              {onAction && (
                <td>
                  <RecordActions
                    iconOnly
                    label={`cliente ${name}`}
                    onEdit={() => onAction('edit', customer)}
                    onDelete={() => onAction('delete', customer)}
                    onArchive={
                      customer.active
                        ? () => onAction('archive', customer)
                        : undefined
                    }
                  />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function CustomerCards({
  customers,
  search,
  onMore,
}: Readonly<{
  customers: CustomerSummary[];
  search: string;
  onMore?: (customer: CustomerSummary) => void;
}>) {
  return (
    <ul className="record-cards" aria-label="Clientes">
      {customers.map((customer) => {
        const name = customerName(customer);
        return (
          <li key={customer.id}>
            <Link
              viewTransition
              className="customer-link"
              to={`/clientes/${customer.id}${search}`}
              aria-label={name}
            >
              <CustomerAvatar name={customer.name} />
              <span>
                <strong>{name}</strong>
                <small>{customer.phone}</small>
                <small>
                  {CUSTOMER_TYPE_LABEL[customer.type]} ·{' '}
                  {customerTaxLabel(customer.taxId)}
                </small>
                {!customer.active && <RecordStatus active={false} />}
              </span>
            </Link>
            {onMore && (
              <DirectoryMoreButton
                label={name}
                onClick={() => onMore(customer)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
