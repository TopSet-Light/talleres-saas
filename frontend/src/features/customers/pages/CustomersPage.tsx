import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useMe } from '../../auth/providers/session';
import {
  archiveCustomer,
  listCustomers,
  type Customer,
  type CustomerSummary,
} from '../api/customers';
import { CustomerBack } from '../components/CustomerBack';
import { CustomerQueryError } from '../components/CustomerQueryError';
import { CustomerStatus } from '../components/CustomerStatus';
import { useQuery } from '../../../shared/api/useQuery';
import { useSearchDraft } from '../../../shared/lib/useSearchDraft';
import { Alert } from '../../../shared/ui/Alert';
import { ArchiveDialog } from '../../../shared/ui/ArchiveDialog';
import { Modal } from '../../../shared/ui/Modal';
import {
  RecordActions,
  type RecordAction,
} from '../../../shared/ui/RecordActions';
import { CustomerEditor, CustomerForm } from './CustomerFormPage';
import { CUSTOMER_TYPE_LABEL, customerName } from '../lib/format';

const SEARCH_LABEL = 'Buscar por nombre, teléfono, DNI o CUIT';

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
  const { result, retry } = useQuery(listCustomers, query.trim(), 250);
  const input = useRef<HTMLInputElement>(null);
  const searchText = useSearchDraft(query, (text) => setFilter('q', text));

  useEffect(() => {
    if (hash === '#buscar-clientes') input.current?.focus();
  }, [hash]);

  function setFilter(key: 'q' | 'estado', value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const customers =
    result.status === 'success'
      ? result.data.filter(({ active }) => {
          if (status === 'activos') return active;
          if (status === 'archivados') return !active;
          return true;
        })
      : [];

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
      <CustomerBack to="/mas">Menú</CustomerBack>
      <header className="customer-heading">
        <div>
          <p className="customer-eyebrow">Contactos</p>
          <h1>Clientes</h1>
          <p>Buscá por nombre, teléfono, DNI o CUIT.</p>
        </div>
      </header>
      <div className="customer-filters">
        <label className="customer-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">{SEARCH_LABEL}</span>
          <input
            id="buscar-clientes"
            ref={input}
            type="search"
            value={searchText.value}
            maxLength={160}
            placeholder={SEARCH_LABEL}
            autoComplete="off"
            onChange={(event) => searchText.onChange(event.target.value)}
          />
        </label>
        <label
          className={`customer-filter${status ? ' customer-filter-active' : ''}`}
        >
          <span className="visually-hidden">Estado del cliente</span>
          <select
            value={status}
            onChange={(event) => setFilter('estado', event.target.value)}
          >
            <option value="activos">Activos</option>
            <option value="archivados">Archivados</option>
            <option value="todos">Todos</option>
          </select>
        </label>
      </div>
      {canWrite && (
        <button
          type="button"
          className="primary customer-new"
          aria-haspopup="dialog"
          onClick={() => setDialog({ kind: 'create' })}
        >
          + Nuevo cliente
        </button>
      )}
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
                  : result.data.length
                    ? 'No hay clientes activos.'
                    : 'Todavía no hay clientes registrados.'}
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
      {dialog && dialog.kind !== 'archive' && canWrite && (
        <Modal
          title={dialog.kind === 'edit' ? 'Editar cliente' : 'Nuevo cliente'}
          size="form"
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
      {dialog?.kind === 'archive' && canWrite && (
        <ArchiveDialog
          title="Archivar cliente"
          label={customerName(dialog.customer)}
          message="La ficha quedará disponible en Archivados, junto con sus vehículos e historial."
          archive={() => archiveCustomer(dialog.customer.id)}
          onDismiss={() => setDialog(undefined)}
          onArchived={() => {
            setDialog(undefined);
            setNotice({ message: 'Cliente archivado.' });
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
                      label={`cliente ${customerName(customer)}`}
                      onEdit={() => onAction('edit', customer)}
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
