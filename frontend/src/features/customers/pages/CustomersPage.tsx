import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import {
  archiveCustomer,
  deleteCustomer,
  type Customer,
  type CustomerSummary,
} from '../api/customers';
import { BackButton } from '../../../shared/ui/BackButton';
import { CustomerQueryError } from '../components/CustomerQueryError';
import { CustomerStatus } from '../components/CustomerStatus';
import { useDirectory } from '../../../shared/ui/DirectoryPager';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import { Modal } from '../../../shared/ui/Modal';
import { RecordListControls } from '../../../shared/ui/RecordListControls';
import {
  RecordActions,
  type RecordAction,
} from '../../../shared/ui/RecordActions';
import { CustomerEditor, CustomerForm } from './CustomerFormPage';
import { CUSTOMER_TYPE_LABEL, customerName } from '../lib/format';

const SEARCH_LABEL = 'Buscar nombre, teléfono o DNI/CUIT';

export function CustomersPage() {
  const me = useMe();
  const { hash, search } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const status = params.get('estado') || 'activos';
  const canWrite = me?.permissions.includes('customers.write') ?? false;
  const [dialog, setDialog] = useState<
    { kind: 'create' } | { kind: RecordAction; customer: CustomerSummary }
  >();
  const [saving, setSaving] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [notice, setNotice] = useState<{ message: string; detail?: string }>();
  const {
    result,
    retry,
    items: customers,
    pager,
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
    <main className="customers-page customer-list-page">
      <header className="customer-heading">
        <div className={desktop ? undefined : 'heading-with-back'}>
          {!desktop && <BackButton to="/mas" label="Volver al menú" />}
          <div>
            <p className="customer-eyebrow">Contactos</p>
            <h1>Clientes</h1>
          </div>
        </div>
      </header>
      <RecordListControls
        searchId="buscar-clientes"
        searchRef={input}
        searchLabel={SEARCH_LABEL}
        placeholder="Nombre, teléfono o DNI/CUIT"
        searchValue={searchText.value}
        onSearchChange={searchText.onChange}
        statusLabel="Estado del cliente"
        status={status}
        onStatusChange={(value) => setFilter('estado', value)}
        create={
          canWrite
            ? {
                label: 'Nuevo cliente',
                onClick: () => setDialog({ kind: 'create' }),
              }
            : undefined
        }
      />
      {notice && (
        <Alert tone="success">
          {notice.message}{' '}
          {notice.detail && <Link to={notice.detail}>Ver ficha</Link>}
        </Alert>
      )}
      {result.status === 'loading' && <output>Cargando clientes…</output>}
      {result.status === 'error' && (
        <CustomerQueryError
          title="No pudimos cargar los clientes."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' &&
        (customers.length ? (
          <CustomerResults
            customers={customers}
            search={search}
            onAction={
              canWrite
                ? (kind, customer) => setDialog({ kind, customer })
                : undefined
            }
          />
        ) : (
          <div className="customer-empty">
            <output>
              {query.trim()
                ? 'No encontramos clientes que coincidan con la búsqueda.'
                : status === 'archivados'
                  ? 'No hay clientes archivados.'
                  : 'No hay clientes activos.'}
            </output>
            {query.trim() && (
              <>
                {' '}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setFilter('q', '')}
                >
                  Limpiar búsqueda
                </button>
              </>
            )}
            {!query.trim() && status === 'archivados' && (
              <>
                {' '}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setFilter('estado', 'activos')}
                >
                  Ver activos
                </button>
              </>
            )}
          </div>
        ))}
      {pager}
      {dialog &&
        dialog.kind !== 'archive' &&
        dialog.kind !== 'delete' &&
        canWrite && (
          <Modal
            title={dialog.kind === 'edit' ? 'Editar cliente' : 'Nuevo cliente'}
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

function CustomerResults({
  customers,
  search,
  onAction,
}: Readonly<{
  customers: CustomerSummary[];
  search: string;
  onAction?: (kind: RecordAction, customer: CustomerSummary) => void;
}>) {
  return (
    <div className="customer-results">
      <table aria-label="Clientes">
        <thead>
          <tr>
            <th scope="col">Cliente</th>
            <th scope="col">Tipo</th>
            <th scope="col">Teléfono</th>
            <th scope="col">Vehículos</th>
            <th scope="col">Estado</th>
            {onAction && (
              <th className="record-actions-heading" scope="col">
                Acciones
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => {
            const to = `/clientes/${customer.id}${search}`;
            return (
              <tr key={customer.id}>
                <td className="customer-result-name">
                  <Link to={to}>
                    {customerName(customer)}
                    <span className="customer-chevron" aria-hidden="true">
                      ›
                    </span>
                  </Link>
                </td>
                <td className="customer-result-type">
                  {CUSTOMER_TYPE_LABEL[customer.type]}
                </td>
                <td className="customer-result-phone">{customer.phone}</td>
                <td className="customer-result-vehicles">
                  <Link to={`${to}#vehiculos`}>Ver vehículos</Link>
                </td>
                <td className="customer-result-status">
                  <CustomerStatus active={customer.active} />
                </td>
                {onAction && (
                  <td className="record-actions-cell">
                    <RecordActions
                      iconOnly
                      label={`cliente ${customerName(customer)}`}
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
    </div>
  );
}
