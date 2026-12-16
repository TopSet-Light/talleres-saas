import { RecordPageDto } from '../../common/record-page';
import { applyDecorators } from '@nestjs/common';
import { CustomerType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  NotContains,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidCuit } from '../../common/tax-id';
import { normalizeEmail, trimText } from '../../common/tokens';

const optionalText = ({ value }: { value: unknown }) => {
  const text = trimText(value);
  return text === '' ? null : text;
};

function ValidPhone() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => trimText(value)),
    Matches(/^\+?(?=[\d ().-]*\d)[\d ().-]+$/, {
      message: 'Ingresá un teléfono válido.',
    }),
    MaxLength(40, { message: 'El teléfono admite hasta 40 caracteres.' }),
  );
}

@ValidatorConstraint({ name: 'customerTaxId' })
class CustomerTaxIdConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return (
      typeof value === 'string' &&
      (/^\d{7,8}$/.test(value) || isValidCuit(value))
    );
  }

  defaultMessage() {
    return 'Ingresá un DNI de 7 u 8 dígitos o un CUIT válido.';
  }
}

class CustomerFieldsDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(CustomerType, { message: 'Elegí particular o empresa.' })
  type?: CustomerType;

  @Transform(optionalText)
  @IsOptional()
  @IsString({ message: 'Ingresá el nombre o la razón social.' })
  @NotContains('\u0000', {
    message: 'El nombre contiene un carácter inválido.',
  })
  @MaxLength(160, { message: 'El nombre admite hasta 160 caracteres.' })
  name?: string | null;

  @Transform((input) => {
    const text = optionalText(input);
    return typeof text === 'string' ? text.replace(/[.\s-]/g, '') : text;
  })
  @IsOptional()
  @Validate(CustomerTaxIdConstraint)
  taxId?: string | null;

  @Transform(({ value }: { value: unknown }) => {
    const email = normalizeEmail(value);
    return email === '' ? null : email;
  })
  @IsOptional()
  @IsEmail({}, { message: 'Ingresá un email válido.' })
  @MaxLength(254, { message: 'El email admite hasta 254 caracteres.' })
  email?: string | null;

  @Transform(optionalText)
  @IsOptional()
  @IsString({ message: 'Ingresá el domicilio.' })
  @NotContains('\u0000', {
    message: 'El domicilio contiene un carácter inválido.',
  })
  @MaxLength(300, { message: 'El domicilio admite hasta 300 caracteres.' })
  address?: string | null;

  @Transform(optionalText)
  @IsOptional()
  @IsString({ message: 'Ingresá las notas como texto.' })
  @NotContains('\u0000', {
    message: 'Las notas contienen un carácter inválido.',
  })
  notes?: string | null;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean({ message: 'Indicá si el cliente está activo.' })
  active?: boolean;
}

export class CreateCustomerDto extends CustomerFieldsDto {
  @ValidPhone()
  phone!: string;
}

export class UpdateCustomerDto extends CustomerFieldsDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @ValidPhone()
  phone?: string;
}

export class ListCustomersDto extends RecordPageDto {
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString({ message: 'Ingresá un término de búsqueda.' })
  @NotContains('\u0000', {
    message: 'La búsqueda contiene un carácter inválido.',
  })
  @MaxLength(160, { message: 'La búsqueda admite hasta 160 caracteres.' })
  q?: string;
}
