import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import useMediaQuery from '@mui/material/useMediaQuery';
import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { RecordHeading } from '../../../shared/ui/RecordHeading';
import { RecordIcon } from '../../../shared/ui/RecordIcon';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';
import { TextAreaField } from '../../../shared/ui/TextAreaField';
import {
  createCustomer,
  getCustomer,
  updateCustomer,
  type Customer,
  type CustomerType,
  type DuplicateMatch,
} from '../api/customers';
import {
  CustomerNameField,
  CustomerPhoneField,
} from '../components/CustomerContactFields';
import { BackButton } from '../../../shared/ui/BackButton';
import { CustomerDuplicateReview } from '../components/CustomerDuplicateReview';
import { useQuery } from '../../../shared/api/useQuery';
import { useSegmentDirection } from '../../../shared/ui/useSegmentDirection';
import { CUSTOMER_TYPE_LABEL, customerName } from '../lib/format';
import '../../../shared/ui/record-form.css';
import { useFormViewport } from '../../../shared/ui/useFormViewport';

function formValues(customer?: Customer) {
  return {
    type: customer?.type ?? 'INDIVIDUAL',
    name: customer?.name ?? '',
    phone: customer?.phone ?? '',
    taxId: customer?.taxId ?? '',
    email: customer?.email ?? '',
    address: customer?.address ?? '',
    notes: customer?.notes ?? '',
  };
}

const customerTypes: readonly CustomerType[] = ['INDIVIDUAL', 'COMPANY'];

export const NEW_CUSTOMER_HINT =
  'Con el teléfono alcanza para registrar el contacto.';

type FormValues = ReturnType<typeof formValues>;
const textFields = ['name', 'taxId', 'email', 'address', 'notes'] as const;
const extraFields = ['taxId', 'email', 'address', 'notes'] as const;

type CustomerFormModal = {
  onSaved: (customer: Customer, reviewing: boolean) => void;
  onPending: (pending: boolean) => void;
  onDraftChange: (hasDraft: boolean) => void;
  onCancel: () => void;
};

export function CustomerForm({
  customer,
  cancelTo,
  modal,
}: Readonly<{
  customer?: Customer;
  cancelTo: string;
  modal?: CustomerFormModal;
}>) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const controlId = useId();
  const [initial, setInitial] = useState(() => formValues(customer));
  const [values, setValues] = useState(initial);
  const [stored, setStored] = useState(customer);
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const mounted = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const savedNotice = useRef<HTMLDivElement>(null);
  const desktop = useMediaQuery('(min-width: 900px)');
  useFormViewport(form, !modal);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!reviewing && matches.length) savedNotice.current?.focus();
  }, [reviewing, matches]);
  const changed = (field: keyof FormValues) =>
    values[field].trim() !== initial[field].trim();
  const hasChanges =
    values.type !== initial.type ||
    changed('phone') ||
    textFields.some(changed);

  function setField<K extends keyof FormValues>(
    field: K,
    value: FormValues[K],
  ) {
    const next = { ...values, [field]: value };
    setValues(next);
    modal?.onDraftChange(
      next.type !== initial.type ||
        next.phone.trim() !== initial.phone.trim() ||
        textFields.some((key) => next[key].trim() !== initial[key].trim()),
    );
    setErrors((current) => ({ ...current, [field]: '' }));
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || (stored && !hasChanges)) return;
    setMessage('');
    setErrors({});
    const phone = values.phone.trim();
    if (!phone) {
      setErrors({ phone: 'Ingresá un teléfono.' });
      event.currentTarget
        .querySelector<HTMLInputElement>('[name="phone"]')
        ?.focus();
      return;
    }

    const optional = Object.fromEntries(
      textFields
        .filter((field) =>
          stored ? changed(field) : Boolean(values[field].trim()),
        )
        .map((field) => [field, values[field].trim() || null]),
    );
    const type = values.type !== initial.type ? { type: values.type } : {};
    setSaving(true);
    modal?.onPending(true);
    try {
      const saved = stored
        ? await updateCustomer(stored.id, {
            ...optional,
            ...type,
            ...(changed('phone') ? { phone } : {}),
          })
        : await createCustomer({ ...optional, ...type, phone });
      if (!mounted.current) return;
      const warnings = saved.warnings?.flatMap(({ matches }) => matches) ?? [];
      if (warnings.length) {
        setStored(saved);
        setInitial(values);
        setMatches(warnings);
        setReviewing(true);
        modal?.onSaved(saved, true);
        return;
      }
      if (modal) {
        modal.onSaved(saved, false);
        return;
      }
      void navigate(`/clientes/${saved.id}${search}`, {
        replace: true,
        state: { customerSaved: stored ? 'updated' : 'created' },
      });
    } catch (error) {
      if (!mounted.current) return;
      const apiError = toApiError(error);
      if (extraFields.some((field) => apiError.fields[field]))
        setExpanded(true);
      setErrors(apiError.fields);
      setMessage(apiError.message);
    } finally {
      if (mounted.current) setSaving(false);
      modal?.onPending(false);
    }
  }

  const savedTo = stored ? `/clientes/${stored.id}${search}` : cancelTo;
  function viewSaved() {
    modal?.onCancel();
    void navigate(savedTo, { replace: true });
  }

  const typeDirection = useSegmentDirection(customerTypes.indexOf(values.type));
  const typeField = (
    <div
      key="type"
      className="field"
      role="radiogroup"
      aria-labelledby={`${controlId}-type`}
      aria-describedby={errors.type ? `${controlId}-type-error` : undefined}
    >
      <span className="customer-form-label" id={`${controlId}-type`}>
        Tipo de cliente
      </span>
      <div
        className="record-segments record-rubber customer-type-segments"
        data-direction={typeDirection}
      >
        {customerTypes.map((type) => (
          <label key={type}>
            <input
              type="radio"
              name="type"
              value={type}
              checked={values.type === type}
              onChange={() => setField('type', type)}
            />
            {CUSTOMER_TYPE_LABEL[type]}
          </label>
        ))}
      </div>
      {errors.type && (
        <p className="field-error" id={`${controlId}-type-error`}>
          {errors.type}
        </p>
      )}
    </div>
  );
  const phoneField = (
    <div className="customer-form-wide">
      <CustomerPhoneField
        name="phone"
        value={values.phone}
        error={errors.phone}
        onChange={(event) => setField('phone', event.target.value)}
      />
    </div>
  );
  const nameField = (
    <div key="name" className="customer-form-wide">
      <CustomerNameField
        name="name"
        value={values.name}
        autoComplete={values.type === 'COMPANY' ? 'organization' : 'name'}
        error={errors.name}
        onChange={(event) => setField('name', event.target.value)}
      />
    </div>
  );

  const saveButton = (
    <button type="submit" disabled={saving || (Boolean(stored) && !hasChanges)}>
      {saving ? 'Guardando…' : stored ? 'Guardar cambios' : 'Guardar cliente'}
    </button>
  );

  return (
    <>
      {reviewing && stored && (
        <CustomerDuplicateReview
          savedName={customerName(stored)}
          matches={matches}
          onReturn={() => setReviewing(false)}
          onViewSaved={viewSaved}
          onDismiss={modal ? modal.onCancel : viewSaved}
        />
      )}
      {!modal && (
        <RecordHeading
          title={stored ? 'Editar' : 'Nuevo'}
          accent="cliente"
          eyebrow={
            stored
              ? `${customerName(stored)} · ${stored.phone}`
              : NEW_CUSTOMER_HINT
          }
          back={
            stored
              ? { to: savedTo, label: 'Volver al cliente' }
              : { to: cancelTo, label: 'Volver a clientes' }
          }
        />
      )}
      <form
        ref={form}
        className={`customer-form record-form${modal ? ' record-form-modal' : ' record-card'}`}
        onSubmit={submit}
        noValidate
      >
        <div className="record-form-content">
          {!modal && <h2>Datos de contacto</h2>}
          {message && <Alert tone="error">{message}</Alert>}
          {matches.length > 0 && !reviewing && (
            <div className="customer-warning" ref={savedNotice} tabIndex={-1}>
              <p>La ficha ya está guardada con posibles coincidencias.</p>
              <div>
                <button
                  className="secondary"
                  type="button"
                  disabled={saving}
                  onClick={() => setReviewing(true)}
                >
                  Revisar coincidencias
                </button>
                {!hasChanges && (
                  <button
                    className="secondary"
                    type="button"
                    onClick={viewSaved}
                  >
                    Ver ficha guardada
                  </button>
                )}
              </div>
            </div>
          )}
          <fieldset disabled={saving}>
            {typeField}
            {nameField}
            {phoneField}
            {!desktop && (
              <button
                className="customer-form-more"
                type="button"
                aria-expanded={expanded}
                aria-controls={`${controlId}-extra`}
                onClick={() => setExpanded(!expanded)}
              >
                <span>
                  <strong>{expanded ? 'Menos datos' : 'Más datos'}</strong>
                  <small>DNI/CUIT, email, dirección y notas</small>
                </span>
                <RecordIcon name="expand" />
              </button>
            )}
            <div
              id={`${controlId}-extra`}
              className="customer-form-extra"
              hidden={!desktop && !expanded}
            >
              <Field
                label="DNI / CUIT (opcional)"
                name="taxId"
                value={values.taxId}
                maxLength={20}
                error={errors.taxId}
                onChange={(event) => setField('taxId', event.target.value)}
              />
              <Field
                label="Email (opcional)"
                name="email"
                type="email"
                autoComplete="email"
                value={values.email}
                maxLength={254}
                error={errors.email}
                onChange={(event) => setField('email', event.target.value)}
              />
              <div className="customer-form-wide">
                <Field
                  label="Dirección (opcional)"
                  name="address"
                  autoComplete="street-address"
                  value={values.address}
                  maxLength={300}
                  error={errors.address}
                  onChange={(event) => setField('address', event.target.value)}
                />
              </div>
              <div className="customer-form-wide">
                <TextAreaField
                  label="Notas (opcional)"
                  name="notes"
                  rows={3}
                  value={values.notes}
                  error={errors.notes}
                  onChange={(event) => setField('notes', event.target.value)}
                />
              </div>
            </div>
          </fieldset>
        </div>
        <div className="record-form-actions">
          {saveButton}
          {modal ? (
            <button
              type="button"
              className="secondary"
              disabled={saving}
              onClick={modal.onCancel}
            >
              Cancelar
            </button>
          ) : (
            <Link
              className="button-link"
              to={matches.length ? savedTo : cancelTo}
            >
              Cancelar
            </Link>
          )}
        </div>
      </form>
    </>
  );
}

export function NewCustomerPage() {
  const { search } = useLocation();
  return (
    <main className="record-page customer-page">
      <CustomerForm cancelTo={`/clientes${search}`} />
    </main>
  );
}

export function EditCustomerPage() {
  const { id = '' } = useParams();
  const { search } = useLocation();
  return (
    <main className="record-page customer-page">
      <CustomerEditor id={id} cancelTo={`/clientes/${id}${search}`} />
    </main>
  );
}

export function CustomerEditor({
  id,
  cancelTo,
  modal,
}: Readonly<{ id: string; cancelTo: string; modal?: CustomerFormModal }>) {
  const { result, retry } = useQuery(getCustomer, id);
  if (result.status !== 'success') {
    return (
      <>
        {!modal && (
          <div className="heading-with-back">
            <BackButton to={cancelTo} label="Volver al cliente" />
          </div>
        )}
        {result.status === 'loading' ? (
          <RecordSkeleton label="Cargando ficha…" variant="form" />
        ) : (
          <RecordLoadError
            card={!modal}
            title="No pudimos cargar la ficha."
            message={result.message}
            retry={retry}
          />
        )}
      </>
    );
  }
  return (
    <CustomerForm
      key={id}
      customer={result.data}
      cancelTo={cancelTo}
      modal={modal}
    />
  );
}
