import { useState, type FormEvent } from 'react';
import { ApiError, toApiError } from '../../../shared/api/http';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Field } from '../../../shared/ui/Field';
import { Modal } from '../../../shared/ui/Modal';
import { decimalInput } from '../../estimates/lib/format';
import {
  createProduct,
  updateProduct,
  type Product,
  type ProductInput,
} from '../api/products';

const decimalFields = [
  { name: 'cost', label: 'Costo', maxLength: 15, inputMode: 'decimal' },
  {
    name: 'salePrice',
    label: 'Precio de venta',
    maxLength: 15,
    inputMode: 'decimal',
  },
  {
    name: 'minimumStock',
    label: 'Stock mínimo',
    maxLength: 13,
    inputMode: 'decimal',
  },
] as const;
const optionalFields = [
  { name: 'description', label: 'Descripción', maxLength: 500 },
  { name: 'brand', label: 'Marca', maxLength: 120 },
  { name: 'location', label: 'Ubicación', maxLength: 120 },
  { name: 'supplier', label: 'Proveedor', maxLength: 160 },
] as const;

type ProductFormProps = Readonly<{
  initial?: Product;
  pending: boolean;
  onPending: (pending: boolean) => void;
  onSaved: (product: Product) => void;
}>;

export function ProductDialog({
  initial,
  onDismiss,
  onSaved,
}: Readonly<{
  initial?: Product;
  onDismiss: () => void;
  onSaved: (product: Product) => void;
}>) {
  const [pending, setPending] = useState(false);
  return (
    <Modal
      title={initial ? 'Editar producto' : 'Nuevo producto'}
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

export function ProductForm({
  initial,
  pending,
  onPending,
  onSaved,
}: ProductFormProps) {
  const notify = useSuccessNotice();
  const [error, setError] = useState<ApiError>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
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
        cost: decimalInput(value('cost')),
        salePrice: decimalInput(value('salePrice')),
        minimumStock: decimalInput(value('minimumStock')),
      };
      const product = initial
        ? await updateProduct(initial.id, input)
        : await createProduct(input);
      notify(initial ? 'Producto actualizado.' : 'Producto creado.');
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
          defaultValue={initial?.code}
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
            defaultValue={initial?.name}
            label="Nombre"
            maxLength={160}
            required
            error={error?.fields.name}
          />
          <Field
            name="category"
            defaultValue={initial?.category ?? undefined}
            label="Categoría"
            maxLength={120}
            error={error?.fields.category}
          />
        </div>
        {decimalFields.map((field) => (
          <Field
            key={field.name}
            {...field}
            defaultValue={initial?.[field.name]}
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
              defaultValue={initial?.[field.name] ?? undefined}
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
