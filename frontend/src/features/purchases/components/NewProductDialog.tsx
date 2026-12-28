import { useState, type FormEvent } from 'react';
import { AmountField } from '../../../shared/ui/AmountField';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import {
  lineErrors,
  type DraftLine,
  type FieldErrors,
  type NewProductDraft,
} from '../lib/draft';

/** Producto que todavía no existe: se crea junto con la carga, al confirmarla. */
export function NewProductDialog({
  line: initial,
  isEdit,
  errors: initialErrors,
  codeTaken,
  onSave,
  onDismiss,
}: Readonly<{
  line: DraftLine;
  isEdit: boolean;
  errors: FieldErrors;
  codeTaken: (code: string) => boolean;
  onSave: (line: DraftLine) => void;
  onDismiss: () => void;
}>) {
  const [line, setLine] = useState(initial);
  const [errors, setErrors] = useState(initialErrors);
  const changeProduct = (name: keyof NewProductDraft, value: string) =>
    setLine((current) => ({
      ...current,
      newProduct: { ...current.newProduct, [name]: value },
    }));
  const product = (name: keyof NewProductDraft, maxLength: number) => ({
    name: `newProduct.${name}`,
    maxLength,
    autoComplete: 'off',
    value: line.newProduct[name],
    error: errors[`newProduct.${name}`],
    onChange: (event: { target: { value: string } }) =>
      changeProduct(name, event.target.value),
  });
  const productAmount = (
    name: 'salePrice' | 'minimumStock',
    maxLength: number,
  ) => ({
    ...product(name, maxLength),
    onChange: (value: string) => changeProduct(name, value),
  });
  const own = (name: 'quantity' | 'unitCost', maxLength: number) => ({
    name,
    maxLength,
    value: line[name],
    error: errors[name],
    onChange: (value: string) =>
      setLine((current) => ({ ...current, [name]: value })),
  });

  function save(event: FormEvent) {
    event.preventDefault();
    const found = lineErrors(line);
    if (codeTaken(line.newProduct.code))
      found['newProduct.code'] = 'Ya hay un producto con ese código.';
    setErrors(found);
    if (!Object.keys(found).length) onSave(line);
  }

  return (
    <Modal
      eyebrow="Cargar productos"
      title={isEdit ? 'Editar producto nuevo' : 'Crear producto'}
      busy={false}
      hasDraft={JSON.stringify(line) !== JSON.stringify(initial)}
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form className="purchase-dialog-form" onSubmit={save} noValidate>
          <Field label="Nombre" {...product('name', 160)} />
          <div className="purchase-pair">
            <Field label="Código" {...product('code', 60)} />
            <AmountField
              label="Precio de venta por unidad"
              minimumDecimals={2}
              {...productAmount('salePrice', 20)}
            />
            <AmountField
              label="Cantidad que entra"
              decimals={3}
              {...own('quantity', 14)}
            />
            <AmountField
              label="Costo por unidad"
              decimals={4}
              minimumDecimals={2}
              {...own('unitCost', 20)}
            />
            <Field label="Categoría (opcional)" {...product('category', 120)} />
            <AmountField
              label="Stock mínimo (opcional)"
              decimals={3}
              {...productAmount('minimumStock', 13)}
            />
          </div>
          <p className="purchase-muted">
            ¿Todavía no lo tenés? Poné 0 y queda en el catálogo sin stock.
          </p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              onClick={requestDismiss}
            >
              Cancelar
            </button>
            <button type="submit">
              {isEdit ? 'Guardar cambios' : 'Agregar a la carga'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
