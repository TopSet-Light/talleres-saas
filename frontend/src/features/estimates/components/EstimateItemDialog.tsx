import { useState, type FormEvent } from 'react';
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
  onSave,
  onClose,
}: Readonly<{
  initial?: EstimateItemInput;
  onSave: (input: EstimateItemInput) => void;
  onClose: () => void;
}>) {
  const [item, setItem] = useState(initial ?? emptyItem);
  const [errors, setErrors] = useState<Record<string, string>>({});
  function change<K extends keyof EstimateItemInput>(
    field: K,
    value: EstimateItemInput[K],
  ) {
    setItem({ ...item, [field]: value });
    setErrors((current) => ({ ...current, [field]: '' }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = cleanItem(item);
    const validation = itemErrors(input);
    if (Object.keys(validation).length) {
      setErrors(validation);
      return;
    }
    onSave(input);
  }

  return (
    <Modal
      title={initial ? 'Editar concepto' : 'Agregar concepto'}
      busy={false}
      hasDraft={JSON.stringify(item) !== JSON.stringify(initial ?? emptyItem)}
      size="form"
      onDismiss={onClose}
    >
      {(requestDismiss) => (
        <form className="estimate-fields" onSubmit={submit} noValidate>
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
          <div className="estimate-actions">
            <button type="submit">Guardar concepto</button>
            <button
              type="button"
              className="secondary"
              onClick={requestDismiss}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
