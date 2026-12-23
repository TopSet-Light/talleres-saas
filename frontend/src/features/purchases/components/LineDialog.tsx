import { useState, type FormEvent } from 'react';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { pesos } from '../../estimates/lib/format';
import {
  lineErrors,
  lineNumbers,
  type DraftLine,
  type FieldErrors,
} from '../lib/draft';
import {
  formatMicros,
  parseNumber,
  stockMicros,
  unitCostCents,
} from '../lib/numbers';
import { ProductChoice } from './ProductChoice';

type Mode = 'EXISTING' | 'NEW' | 'IGNORED';
const modes: ReadonlyArray<readonly [Mode, string]> = [
  ['EXISTING', 'Ya existe'],
  ['NEW', 'Crear nuevo'],
  ['IGNORED', 'No suma'],
];

/** Decide qué es un renglón: un producto del catálogo, uno nuevo o algo que no suma stock. */
export function LineDialog({
  line: initial,
  mode: initialMode,
  isNew,
  supplierName,
  errors: initialErrors,
  onSave,
  onRemove,
  onDismiss,
}: Readonly<{
  line: DraftLine;
  mode: Mode;
  isNew: boolean;
  supplierName: string;
  errors: FieldErrors;
  onSave: (line: DraftLine) => void;
  onRemove: () => void;
  onDismiss: () => void;
}>) {
  const withMode = (line: DraftLine, mode: Mode): DraftLine => ({
    ...line,
    resolution: mode,
    newProduct:
      mode === 'NEW'
        ? {
            ...line.newProduct,
            code: line.newProduct.code || line.code,
            name: line.newProduct.name || line.description,
          }
        : line.newProduct,
  });
  const [line, setLine] = useState(() => withMode(initial, initialMode));
  const [errors, setErrors] = useState(initialErrors);
  const mode = line.resolution as Mode;
  const change = (values: Partial<DraftLine>) =>
    setLine((current) => ({ ...current, ...values }));
  const changeProduct = (values: Partial<DraftLine['newProduct']>) =>
    setLine((current) => ({
      ...current,
      newProduct: { ...current.newProduct, ...values },
    }));

  const numbers = lineNumbers(line);
  const unitCost = numbers && unitCostCents(numbers);
  const salePrice = parseNumber(line.newProduct.salePrice, 2);
  const markup =
    unitCost && salePrice !== undefined
      ? Math.round(((Number(salePrice) * 100) / Number(unitCost) - 1) * 100)
      : undefined;
  const lineFields = ['description', 'code', 'quantity', 'unitCost'];

  function save(event: FormEvent) {
    event.preventDefault();
    const description =
      line.description.trim() ||
      (mode === 'EXISTING'
        ? line.product?.name
        : line.newProduct.name.trim()) ||
      '';
    const next = {
      ...line,
      description,
      packageChecked: true,
      suggestion: null,
    };
    const found = lineErrors(next);
    if (mode === 'NEW') {
      if (!next.newProduct.name.trim())
        found['newProduct.name'] = 'Ingresá el nombre.';
      if (!next.newProduct.code.trim())
        found['newProduct.code'] = 'Ingresá el código.';
      if (!next.newProduct.salePrice.trim())
        found['newProduct.salePrice'] = 'Ingresá el precio de venta.';
    }
    setErrors(found);
    if (!Object.keys(found).length) onSave(next);
  }

  return (
    <Modal
      title={isNew ? 'Agregar renglón' : 'Resolver renglón'}
      eyebrow={initial.description || 'Renglón'}
      busy={false}
      hasDraft={
        JSON.stringify(line) !== JSON.stringify(withMode(initial, initialMode))
      }
      onDismiss={onDismiss}
    >
      {(requestDismiss) => (
        <form className="purchase-line-form" onSubmit={save} noValidate>
          <div
            className="purchase-segments"
            role="group"
            aria-label="Qué hacer con el renglón"
          >
            {modes.map(([value, label]) => (
              <button
                type="button"
                key={value}
                aria-pressed={mode === value}
                onClick={() => setLine((current) => withMode(current, value))}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'EXISTING' && (
            <ProductChoice
              description={line.description}
              selected={line.product}
              error={errors.productId}
              onSelect={(product) => change({ product })}
            />
          )}
          {mode === 'EXISTING' && line.code.trim() && supplierName.trim() && (
            <p className="purchase-muted">
              La próxima vez, el código {line.code.trim()} de{' '}
              {supplierName.trim()} te va a sugerir este producto.
            </p>
          )}
          {mode === 'NEW' && (
            <>
              <Field
                label="Nombre"
                name="newName"
                maxLength={160}
                value={line.newProduct.name}
                error={errors['newProduct.name']}
                onChange={(event) =>
                  changeProduct({ name: event.target.value })
                }
              />
              <div className="purchase-pair">
                <Field
                  label="Código"
                  name="newCode"
                  maxLength={60}
                  value={line.newProduct.code}
                  error={errors['newProduct.code']}
                  onChange={(event) =>
                    changeProduct({ code: event.target.value })
                  }
                />
                <Field
                  label="Precio de venta"
                  name="newSalePrice"
                  inputMode="decimal"
                  maxLength={20}
                  value={line.newProduct.salePrice}
                  error={errors['newProduct.salePrice']}
                  hint={
                    unitCost !== undefined &&
                    `Costo por unidad: ${pesos(unitCost)}.${markup === undefined ? '' : ` Recargo: ${markup} %.`}`
                  }
                  onChange={(event) =>
                    changeProduct({ salePrice: event.target.value })
                  }
                />
                <Field
                  label="Categoría (opcional)"
                  name="newCategory"
                  maxLength={120}
                  value={line.newProduct.category}
                  onChange={(event) =>
                    changeProduct({ category: event.target.value })
                  }
                />
                <Field
                  label="Marca (opcional)"
                  name="newBrand"
                  maxLength={120}
                  value={line.newProduct.brand}
                  onChange={(event) =>
                    changeProduct({ brand: event.target.value })
                  }
                />
                <Field
                  label="Stock mínimo"
                  name="newMinimumStock"
                  inputMode="decimal"
                  maxLength={13}
                  value={line.newProduct.minimumStock}
                  error={errors['newProduct.minimumStock']}
                  onChange={(event) =>
                    changeProduct({ minimumStock: event.target.value })
                  }
                />
              </div>
            </>
          )}
          {mode === 'IGNORED' && (
            <p className="purchase-muted">
              Sirve para el flete, los envases o cualquier cosa que no guardás
              como stock. Cuenta para el total del comprobante.
            </p>
          )}
          <details
            open={
              isNew ||
              !initial.description ||
              lineFields.some((name) => errors[name]) ||
              undefined
            }
          >
            <summary>Datos del renglón</summary>
            <div className="purchase-pair">
              <Field
                label="Descripción del comprobante"
                name="description"
                maxLength={300}
                value={line.description}
                error={errors.description}
                onChange={(event) =>
                  change({ description: event.target.value })
                }
              />
              <Field
                label="Código del proveedor (opcional)"
                name="code"
                maxLength={60}
                value={line.code}
                error={errors.code}
                onChange={(event) => change({ code: event.target.value })}
              />
              <Field
                label="Cantidad"
                name="quantity"
                inputMode="decimal"
                maxLength={14}
                value={line.quantity}
                error={errors.quantity}
                onChange={(event) => change({ quantity: event.target.value })}
              />
              <Field
                label="Costo unitario"
                name="unitCost"
                inputMode="decimal"
                maxLength={20}
                value={line.unitCost}
                error={errors.unitCost}
                onChange={(event) => change({ unitCost: event.target.value })}
              />
            </div>
          </details>
          <div className="purchase-pair">
            {mode !== 'IGNORED' && (
              <Field
                label="Unidades por envase"
                name="unitsPerPackage"
                inputMode="decimal"
                maxLength={11}
                value={line.unitsPerPackage}
                error={errors.unitsPerPackage}
                onChange={(event) =>
                  change({ unitsPerPackage: event.target.value })
                }
              />
            )}
            <Field
              label="Descuento (%)"
              name="discountPercent"
              inputMode="decimal"
              maxLength={6}
              value={line.discountPercent}
              error={errors.discountPercent}
              onChange={(event) =>
                change({ discountPercent: event.target.value })
              }
            />
          </div>
          {mode !== 'IGNORED' && (
            <p className="purchase-entering">
              <span>Entran al stock</span>
              <strong>
                {numbers
                  ? formatMicros(
                      stockMicros(numbers.quantity, numbers.unitsPerPackage),
                    )
                  : '—'}
              </strong>
            </p>
          )}
          {!isNew && (
            <button
              type="button"
              className="link-button purchase-remove"
              onClick={onRemove}
            >
              Quitar renglón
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
            <button type="submit">
              {isNew ? 'Agregar' : 'Guardar renglón'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
