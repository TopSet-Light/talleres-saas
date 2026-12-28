import { useId, useState, type FormEvent } from 'react';
import { useQuery } from '../../../shared/api/useQuery';
import { AmountField } from '../../../shared/ui/AmountField';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { listSuppliers, type DocumentType } from '../api/purchases';
import {
  addsVat,
  documentErrors,
  documentTypes,
  emptyDocument,
  type DocumentDraft,
  type FieldErrors,
} from '../lib/draft';

/** Datos de la factura: son opcionales y nunca frenan la carga de productos. */
export function DocumentDialog({
  document: saved,
  errors: initialErrors,
  onSave,
  onRemove,
  onDismiss,
}: Readonly<{
  document: DocumentDraft | null;
  errors: FieldErrors;
  onSave: (document: DocumentDraft) => void;
  onRemove: () => void;
  onDismiss: () => void;
}>) {
  const suppliersId = useId();
  const typeId = useId();
  const [initial] = useState(() => saved ?? emptyDocument());
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState(initialErrors);
  const change = (changes: Partial<DocumentDraft>) =>
    setValues((current) => ({ ...current, ...changes }));
  const query = values.supplierName.trim();
  const { result } = useQuery(
    listSuppliers,
    query.length > 1 ? query : null,
    250,
  );
  const known = result.status === 'success' ? result.data : [];
  const field = (name: keyof DocumentDraft, maxLength: number) => ({
    name,
    maxLength,
    autoComplete: 'off',
    value: values[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) =>
      change({ [name]: event.target.value }),
  });
  const amount = (name: 'total' | 'vat' | 'perceptions') => ({
    ...field(name, 20),
    minimumDecimals: 2,
    onChange: (value: string) => change({ [name]: value }),
  });
  const extra = ['supplierTaxId', 'vat', 'perceptions'] as const;

  function save(event: FormEvent) {
    event.preventDefault();
    const found = documentErrors(values);
    setErrors(found);
    if (!Object.keys(found).length) onSave(values);
  }

  return (
    <Modal
      eyebrow="Cargar productos"
      title="Datos de la factura"
      busy={false}
      hasDraft={JSON.stringify(values) !== JSON.stringify(initial)}
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form className="purchase-dialog-form" onSubmit={save} noValidate>
          <Field
            label="Proveedor"
            list={suppliersId}
            {...field('supplierName', 160)}
            onChange={(event) => {
              const supplierName = event.target.value;
              const taxId = known.find(
                ({ name }) => name === supplierName,
              )?.taxId;
              change({
                supplierName,
                ...(taxId ? { supplierTaxId: taxId } : {}),
              });
            }}
          />
          <datalist id={suppliersId}>
            {known.map(({ id, name, taxId }) => (
              <option key={id} value={name}>
                {taxId}
              </option>
            ))}
          </datalist>
          <div className="purchase-pair">
            <div className="field">
              <label htmlFor={typeId}>Tipo</label>
              <select
                id={typeId}
                value={values.documentType}
                onChange={(event) =>
                  change({ documentType: event.target.value as DocumentType })
                }
              >
                {Object.entries(documentTypes).map(([value, label]) => (
                  <option key={value} value={value}>
                    {value === 'OTHER' ? 'Otro' : label}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label="Número"
              placeholder="00003-00012345"
              {...field('documentNumber', 30)}
            />
            <Field label="Fecha" type="date" {...field('issuedOn', 10)} />
            <AmountField label="Total (opcional)" {...amount('total')} />
          </div>
          <details
            open={
              extra.some((name) => Boolean(errors[name] || initial[name])) ||
              undefined
            }
          >
            <summary>CUIT, IVA y percepciones</summary>
            <div className="purchase-pair">
              <Field
                label="CUIT (opcional)"
                inputMode="numeric"
                {...field('supplierTaxId', 13)}
              />
              {addsVat(values.documentType) && (
                <AmountField
                  label="IVA (opcional)"
                  hint="Vacío, calculamos el 21 %."
                  {...amount('vat')}
                />
              )}
              <AmountField
                label="Percepciones (opcional)"
                {...amount('perceptions')}
              />
            </div>
          </details>
          <p className="purchase-note">
            Si primero cargaste el remito, no cargues también la factura: el
            stock se sumaría dos veces.
          </p>
          {saved && (
            <button
              type="button"
              className="link-button purchase-remove"
              onClick={onRemove}
            >
              Quitar la factura
            </button>
          )}
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            <button type="submit">Guardar datos</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
