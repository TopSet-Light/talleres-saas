import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { toApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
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
import { CustomerQueryError } from '../components/CustomerQueryError';
import { useQuery } from '../../../shared/api/useQuery';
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

type FormValues = ReturnType<typeof formValues>;
const textFields = ['name', 'taxId', 'email', 'address', 'notes'] as const;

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
  const heading = useRef<HTMLHeadingElement>(null);
  useFormViewport(form, !modal && !reviewing);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!reviewing && matches.length) heading.current?.focus();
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
      if (
        apiError.fields.type ||
        apiError.fields.taxId ||
        apiError.fields.email ||
        apiError.fields.address ||
        apiError.fields.notes
      )
        setExpanded(true);
      setErrors(apiError.fields);
      setMessage(apiError.message);
    } finally {
      if (mounted.current) setSaving(false);
      modal?.onPending(false);
    }
  }

  const savedTo = stored ? `/clientes/${stored.id}${search}` : cancelTo;
  if (reviewing) {
    return (
      <CustomerDuplicateReview
        matches={matches}
        savedTo={savedTo}
        onReturn={() => {
          setExpanded(true);
          setReviewing(false);
        }}
      />
    );
  }

  return (
    <>
      {!modal && (
        <header className="customer-heading">
          <div>
            <p className="customer-eyebrow">Gestión / Formulario</p>
            <h1 ref={heading} tabIndex={-1}>
              <span className="customer-desktop">
                Alta y edición de cliente
              </span>
              <span className="customer-mobile">
                {stored ? 'Editar cliente' : 'Nuevo cliente'}
              </span>
            </h1>
            <p>
              {stored
                ? `${customerName(stored)} · ${CUSTOMER_TYPE_LABEL[stored.type]}`
                : 'El teléfono alcanza para registrar el contacto inicial.'}
            </p>
          </div>
        </header>
      )}
      <form
        ref={form}
        className={`customer-panel customer-form record-form${modal ? ' record-form-modal' : ''} ${stored ? 'customer-form-edit' : 'customer-form-new'}`}
        data-expanded={expanded}
        onSubmit={submit}
        noValidate
      >
        <div className="record-form-content">
          <h2>
            <span className="customer-desktop">Datos</span>
            <span className="customer-mobile">Datos de contacto</span>
          </h2>
          {message && <Alert tone="error">{message}</Alert>}
          {matches.length > 0 && (
            <div className="customer-review-warning">
              <p>La ficha ya está guardada con posibles coincidencias.</p>
              <div className="customer-review-actions">
                <button
                  className="secondary"
                  type="button"
                  disabled={saving}
                  onClick={() => setReviewing(true)}
                >
                  Revisar coincidencias
                </button>
                <Link className="button-link" to={savedTo} replace>
                  Ver ficha guardada
                </Link>
              </div>
            </div>
          )}
          <fieldset id={`${controlId}-fields`} disabled={saving}>
            <div className="field customer-form-type">
              <label htmlFor={`${controlId}-type`}>Tipo de cliente</label>
              <select
                id={`${controlId}-type`}
                name="type"
                value={values.type}
                aria-invalid={errors.type ? true : undefined}
                aria-describedby={
                  errors.type ? `${controlId}-type-error` : undefined
                }
                onChange={(event) =>
                  setField('type', event.target.value as CustomerType)
                }
              >
                <option value="INDIVIDUAL">Particular</option>
                <option value="COMPANY">Empresa</option>
              </select>
              {errors.type && (
                <p className="field-error" id={`${controlId}-type-error`}>
                  {errors.type}
                </p>
              )}
            </div>
            <CustomerNameField
              name="name"
              value={values.name}
              autoComplete={values.type === 'COMPANY' ? 'organization' : 'name'}
              error={errors.name}
              onChange={(event) => setField('name', event.target.value)}
            />
            <CustomerPhoneField
              name="phone"
              value={values.phone}
              error={errors.phone}
              onChange={(event) => setField('phone', event.target.value)}
            />
            <div className="customer-form-row">
              <Field
                label="DNI / CUIT"
                name="taxId"
                value={values.taxId}
                maxLength={20}
                placeholder="Opcional"
                error={errors.taxId}
                onChange={(event) => setField('taxId', event.target.value)}
              />
              <Field
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                value={values.email}
                maxLength={254}
                placeholder="Opcional"
                error={errors.email}
                onChange={(event) => setField('email', event.target.value)}
              />
            </div>
            <div className="customer-form-row customer-extra-fields">
              <Field
                label="Dirección"
                name="address"
                autoComplete="street-address"
                value={values.address}
                maxLength={300}
                placeholder="Opcional"
                error={errors.address}
                onChange={(event) => setField('address', event.target.value)}
              />
              <div className="field">
                <label htmlFor={`${controlId}-notes`}>Notas</label>
                <textarea
                  id={`${controlId}-notes`}
                  name="notes"
                  rows={1}
                  placeholder="Opcional"
                  value={values.notes}
                  aria-invalid={errors.notes ? true : undefined}
                  aria-describedby={
                    errors.notes ? `${controlId}-notes-error` : undefined
                  }
                  onChange={(event) => setField('notes', event.target.value)}
                />
                {errors.notes && (
                  <p className="field-error" id={`${controlId}-notes-error`}>
                    {errors.notes}
                  </p>
                )}
              </div>
            </div>
          </fieldset>
          <button
            className="customer-form-more"
            type="button"
            aria-expanded={expanded}
            aria-controls={`${controlId}-fields`}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Menos datos' : 'Más datos'}
          </button>
        </div>
        <div className="record-form-actions">
          <button
            type="submit"
            disabled={saving || (Boolean(stored) && !hasChanges)}
          >
            {saving
              ? 'Guardando…'
              : stored
                ? 'Guardar cambios'
                : 'Guardar cliente'}
          </button>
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
  const back = `/clientes${search}`;
  return (
    <main className="customers-page">
      <div className="heading-with-back">
        <BackButton to={back} label="Volver a clientes" />
      </div>
      <CustomerForm cancelTo={back} />
    </main>
  );
}

export function EditCustomerPage() {
  const { id = '' } = useParams();
  const { search } = useLocation();
  const detail = `/clientes/${id}${search}`;
  return (
    <main className="customers-page">
      <div className="heading-with-back">
        <BackButton to={`/clientes${search}`} label="Volver a clientes" />
      </div>
      <CustomerEditor id={id} cancelTo={detail} />
    </main>
  );
}

export function CustomerEditor({
  id,
  cancelTo,
  modal,
}: Readonly<{ id: string; cancelTo: string; modal?: CustomerFormModal }>) {
  const { result, retry } = useQuery(getCustomer, id);
  if (result.status === 'loading') return <output>Cargando ficha…</output>;
  if (result.status === 'error') {
    return (
      <CustomerQueryError
        title="No pudimos cargar la ficha."
        message={result.message}
        retry={retry}
      />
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
