import { useState, type ReactNode, type FormEvent } from 'react';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import type { EstimateItemInput, EstimateItemType } from '../api/estimates';
import { cleanItem, itemErrors } from '../lib/editor';
import { EstimatePriceField } from './EstimatePriceField';
import { estimateItemTypes } from '../lib/format';

const emptyItem: EstimateItemInput = {
  type: 'PART',
  description: '',
  code: null,
  quantity: '1',
  unitPrice: '',
};

export function EstimateItemDialog({
  initial,
  children,
  canAddAnother = false,
  dockedForm = false,
  showCancel = true,
  forEstimate = false,
  onSave,
  onClose,
}: Readonly<{
  children?: ReactNode;
  canAddAnother?: boolean;
  dockedForm?: boolean;
  showCancel?: boolean;
  /** Con el diseño de Presupuestos; Liquidaciones conserva el suyo. */
  forEstimate?: boolean;
  initial?: EstimateItemInput;
  onSave: (input: EstimateItemInput, data: FormData, keepOpen: boolean) => void;
  onClose: () => void;
}>) {
  const [item, setItem] = useState(initial ?? emptyItem);
  const [added, setAdded] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  function change<K extends keyof EstimateItemInput>(
    field: K,
    value: EstimateItemInput[K],
  ) {
    setItem({ ...item, [field]: value });
    setErrors((current) => ({ ...current, [field]: '' }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = cleanItem(item);
    const validation = itemErrors(input);
    if (Object.keys(validation).length) {
      setErrors(validation);
      return;
    }
    const form = event.currentTarget;
    const keepOpen =
      canAddAnother &&
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute('name') ===
        'another';
    onSave(input, new FormData(form), keepOpen);
    if (keepOpen) {
      setItem(emptyItem);
      setErrors({});
      setAdded((count) => count + 1);
      form
        .querySelector<HTMLInputElement>('input[name="description"]')
        ?.focus();
    }
  }

  return (
    <Modal
      title={initial ? 'Editar concepto' : 'Agregar concepto'}
      busy={false}
      hasDraft={JSON.stringify(item) !== JSON.stringify(initial ?? emptyItem)}
      eyebrow={forEstimate ? 'Presupuestos' : undefined}
      description={
        forEstimate ? 'El importe se suma al total del presupuesto.' : undefined
      }
      size={forEstimate ? undefined : 'form'}
      dockedForm={dockedForm}
      onDismiss={onClose}
    >
      {(requestDismiss) => (
        <form
          className={forEstimate ? 'quote-dialog-form' : 'estimate-fields'}
          onSubmit={submit}
          noValidate
        >
          {added > 0 && (
            <span role="status" className="field-hint">
              {added === 1
                ? 'Concepto agregado.'
                : added + ' conceptos agregados.'}{' '}
              Podés cargar otro.
            </span>
          )}
          {forEstimate ? (
            <fieldset className="quote-type">
              <legend>Tipo de concepto</legend>
              <div className="quote-segments">
                {Object.entries(estimateItemTypes).map(([type, label]) => (
                  <label key={type}>
                    <input
                      type="radio"
                      name="type"
                      value={type}
                      checked={item.type === type}
                      onChange={() => change('type', type as EstimateItemType)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <label className="field">
              <span>Tipo de concepto</span>
              <select
                value={item.type}
                onChange={(event) =>
                  change('type', event.target.value as EstimateItemType)
                }
              >
                {Object.entries(estimateItemTypes).map(([type, label]) => (
                  <option key={type} value={type}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Field
            label="Descripción"
            name="description"
            required
            maxLength={500}
            value={item.description}
            error={errors.description}
            onChange={(event) => change('description', event.target.value)}
          />
          <Field
            label="Código (opcional)"
            name="code"
            maxLength={60}
            value={item.code ?? ''}
            onChange={(event) => change('code', event.target.value)}
          />
          <div className="estimate-fields-pair">
            <Field
              label="Cantidad"
              name="quantity"
              inputMode="decimal"
              required
              value={item.quantity}
              error={errors.quantity}
              onChange={(event) => change('quantity', event.target.value)}
            />
            <EstimatePriceField
              value={item.unitPrice}
              error={errors.unitPrice}
              onChange={(price) => change('unitPrice', price)}
            />
          </div>
          {children}
          {forEstimate ? (
            <div className="workspace-modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={requestDismiss}
              >
                Cancelar
              </button>
              <button type="submit">Guardar concepto</button>
            </div>
          ) : (
            <div className="estimate-actions">
              {canAddAnother && (
                <button type="submit" name="another" className="secondary">
                  Guardar y agregar otro
                </button>
              )}
              <button type="submit">Guardar concepto</button>
              {showCancel && (
                <button
                  type="button"
                  className="secondary"
                  onClick={requestDismiss}
                >
                  Cancelar
                </button>
              )}
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
