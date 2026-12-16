import { useId } from 'react';
import type { WorkOrderReception } from '../api/work-orders';

export const fuelLabels = {
  EMPTY: 'Vacío',
  QUARTER: '¼ tanque',
  HALF: '½ tanque',
  THREE_QUARTERS: '¾ tanque',
  FULL: 'Lleno',
} satisfies Record<NonNullable<WorkOrderReception['fuelLevel']>, string>;

export function readFuelLevel(data: FormData) {
  return (data.get('fuelLevel') || null) as WorkOrderReception['fuelLevel'];
}

export function FuelLevelField({
  value,
  error,
}: Readonly<{ value?: WorkOrderReception['fuelLevel']; error?: string }>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Combustible</label>
      <select
        id={id}
        aria-describedby={error ? `${id}-error` : undefined}
        name="fuelLevel"
        defaultValue={value ?? ''}
        aria-invalid={!!error || undefined}
      >
        <option value="">Sin informar</option>
        {Object.entries(fuelLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
