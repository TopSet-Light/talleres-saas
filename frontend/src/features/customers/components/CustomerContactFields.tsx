import type { ComponentProps } from 'react';
import { Field } from '../../../shared/ui/Field';

type ContactFieldProps = Omit<
  ComponentProps<typeof Field>,
  'label' | 'maxLength'
>;

export function CustomerNameField(props: Readonly<ContactFieldProps>) {
  return <Field {...props} label="Nombre o razón social" maxLength={160} />;
}

export function CustomerPhoneField(props: Readonly<ContactFieldProps>) {
  return (
    <Field
      {...props}
      label="Teléfono / WhatsApp"
      maxLength={40}
      type="tel"
      autoComplete="tel"
      required
    />
  );
}
