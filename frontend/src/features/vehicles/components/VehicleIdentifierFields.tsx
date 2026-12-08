import type { ComponentProps } from 'react';
import { Field } from '../../../shared/ui/Field';

type IdentifierProps = Omit<
  ComponentProps<typeof Field>,
  'autoCapitalize' | 'label'
>;

export function VehiclePlateField(props: Readonly<IdentifierProps>) {
  return <Field {...props} label="Patente" autoCapitalize="characters" />;
}

export function VehicleVinField({
  label = 'VIN o chasis',
  ...props
}: Readonly<IdentifierProps & { label?: string }>) {
  return (
    <Field
      {...props}
      label={label}
      autoCapitalize="characters"
      maxLength={30}
    />
  );
}
