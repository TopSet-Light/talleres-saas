import type { ComponentProps } from 'react';
import { completeAmount, typeAmount } from '../lib/amount';
import { Field } from './Field';

/** Campo de importe o cantidad con puntos de miles: «6000,5» se ve «6.000,50». */
export function AmountField({
  value,
  decimals = 2,
  minimumDecimals = 0,
  onChange,
  ...field
}: Omit<ComponentProps<typeof Field>, 'value' | 'onChange'> &
  Readonly<{
    value: string;
    decimals?: number;
    minimumDecimals?: number;
    onChange: (value: string) => void;
  }>) {
  return (
    <Field
      inputMode="decimal"
      autoComplete="off"
      {...field}
      value={value}
      onChange={(event) => onChange(typeAmount(event, value, decimals))}
      onBlur={() => {
        const next = completeAmount(value, decimals, minimumDecimals);
        if (next !== value) onChange(next);
      }}
    />
  );
}
