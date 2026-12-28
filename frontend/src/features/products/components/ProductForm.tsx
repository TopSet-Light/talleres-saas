import { useState, type FormEvent } from 'react';
import { ApiError, toApiError } from '../../../shared/api/http';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { formatNumber, parseNumber } from '../../../shared/lib/amount';
import { AmountField } from '../../../shared/ui/AmountField';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import {
  updateProduct,
  type Product,
  type ProductInput,
} from '../api/products';

const decimalFields = [
  { name: 'cost', label: 'Costo', decimals: 2, minimumDecimals: 2 },
  {
    name: 'salePrice',
    label: 'Precio de venta',
    decimals: 2,
    minimumDecimals: 2,
  },
  {
    name: 'minimumStock',
    label: 'Stock mínimo',
    decimals: 3,
    minimumDecimals: 0,
  },
] as const;
const optionalFields = [
  { name: 'description', label: 'Descripción', maxLength: 500 },
  { name: 'brand', label: 'Marca', maxLength: 120 },
  { name: 'location', label: 'Ubicación', maxLength: 120 },
  { name: 'supplier', label: 'Proveedor', maxLength: 160 },
] as const;

type ProductFormProps = Readonly<{
  initial: Product;
  pending: boolean;
  onPending: (pending: boolean) => void;
  onSaved: (product: Product) => void;
}>;

export function ProductDialog({
  initial,
  onDismiss,
  onSaved,
}: Readonly<{
  initial: Product;
  onDismiss: () => void;
  onSaved: (product: Product) => void;
}>) {
  const [pending, setPending] = useState(false);
  return (
    <Modal
      title="Editar producto"
      size="form"
      busy={pending}
      onDismiss={onDismiss}
    >
      <ProductForm
        initial={initial}
        pending={pending}
        onPending={setPending}
        onSaved={onSaved}
      />
    </Modal>
  );
}

function ProductForm({
  initial,
  pending,
  onPending,
  onSaved,
}: ProductFormProps) {
  const notify = useSuccessNotice();
  const [error, setError] = useState<ApiError>();
  const [amounts, setAmounts] = useState(() =>
    Object.fromEntries(
      decimalFields.map(({ name, minimumDecimals }) => [
        name,
        formatNumber(initial[name] ?? '0', minimumDecimals),
      ]),
    ),
  );

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    // Lo que no es un número lo rechaza la API con el mensaje del campo.
    const decimal = (name: string, decimals: number) =>
      parseNumber(amounts[name], decimals) ?? amounts[name];
    setError(undefined);
    onPending(true);
    try {
      const input: ProductInput = {
        code: value('code'),
        name: value('name'),
        category: value('category') || null,
        description: value('description') || null,
        brand: value('brand') || null,
        location: value('location') || null,
        supplier: value('supplier') || null,
        cost: decimal('cost', 2),
        salePrice: decimal('salePrice', 2),
        minimumStock: decimal('minimumStock', 3),
      };
      const product = await updateProduct(initial.id, input);
      notify('Producto actualizado.');
      onSaved(product);
    } catch (cause) {
      setError(toApiError(cause));
    } finally {
      onPending(false);
    }
  }

  return (
    <form className="product-form" onSubmit={save}>
      {error && <Alert tone="error">{error.message}</Alert>}
      <fieldset disabled={pending}>
        <Field
          name="code"
          defaultValue={initial.code}
          label="Código"
          maxLength={60}
          required
          error={
            error?.fields.code ??
            (error?.code === 'PRODUCT_CODE_EXISTS' ? error.message : undefined)
          }
        />
        <div className="product-form-identity">
          <Field
            name="name"
            defaultValue={initial.name}
            label="Nombre"
            maxLength={160}
            required
            error={error?.fields.name}
          />
          <Field
            name="category"
            defaultValue={initial.category ?? undefined}
            label="Categoría"
            maxLength={120}
            error={error?.fields.category}
          />
        </div>
        {decimalFields.map((field) => (
          <AmountField
            key={field.name}
            {...field}
            maxLength={20}
            value={amounts[field.name]}
            onChange={(next) =>
              setAmounts((current) => ({ ...current, [field.name]: next }))
            }
            required
            error={error?.fields[field.name]}
          />
        ))}
        <details
          open={
            optionalFields.some(({ name }) => Boolean(error?.fields[name])) ||
            undefined
          }
        >
          <summary>Más datos de catálogo</summary>
          {optionalFields.map((field) => (
            <Field
              key={field.name}
              {...field}
              defaultValue={initial[field.name] ?? undefined}
              error={error?.fields[field.name]}
            />
          ))}
        </details>
        <button type="submit" className="primary">
          {pending ? 'Guardando…' : 'Guardar producto'}
        </button>
      </fieldset>
    </form>
  );
}
