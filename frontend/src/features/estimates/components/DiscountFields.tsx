import { Field } from '../../../shared/ui/Field';
import type { DiscountDraft } from '../lib/editor';

export function DiscountFields({
  form,
  setForm,
  error,
  typeLabel = 'Tipo de descuento',
}: Readonly<{
  form: DiscountDraft;
  setForm: (next: DiscountDraft) => void;
  error?: string;
  typeLabel?: string;
}>) {
  return (
    <div className="estimate-fields-pair estimate-discount">
      <label className="field">
        <span>{typeLabel}</span>
        <select
          value={form.discountType}
          onChange={(event) =>
            setForm({
              ...form,
              discountType: event.target.value as DiscountDraft['discountType'],
            })
          }
        >
          <option value="">Sin descuento</option>
          <option value="PERCENT">Porcentaje</option>
          <option value="AMOUNT">Importe fijo</option>
        </select>
      </label>
      {form.discountType && (
        <Field
          name="discountValue"
          label={
            form.discountType === 'PERCENT'
              ? 'Descuento (%)'
              : 'Descuento (ARS)'
          }
          inputMode="decimal"
          value={form.discountValue}
          error={error}
          onChange={(event) =>
            setForm({ ...form, discountValue: event.target.value })
          }
        />
      )}
    </div>
  );
}
