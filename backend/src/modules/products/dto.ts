import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  NotContains,
} from 'class-validator';
import { trimText } from '../../common/tokens';

function CatalogText(max: number) {
  return applyDecorators(
    IsString({ message: 'Ingresá un texto válido.' }),
    NotContains('\u0000', {
      message: 'El texto contiene un carácter inválido.',
    }),
    MaxLength(max, { message: `Admite hasta ${max} caracteres.` }),
  );
}

function OptionalCatalogText(max: number) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => {
      const text = trimText(value);
      return text === '' ? null : text;
    }),
    IsOptional(),
    CatalogText(max),
  );
}

function DecimalText(pattern: RegExp, message: string) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => trimText(value)),
    Matches(pattern, { message }),
  );
}

const price = /^\d{1,12}(?:\.\d{1,2})?$/;

export class UpdateMinimumStockDto {
  @DecimalText(
    /^\d{1,9}(?:\.\d{1,3})?$/,
    'Ingresá el stock mínimo como texto decimal no negativo, con hasta 3 decimales.',
  )
  minimumStock!: string;
}

export class CreateProductDto extends UpdateMinimumStockDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @CatalogText(60)
  @IsNotEmpty({ message: 'Ingresá el código o SKU.' })
  code!: string;

  @Transform(({ value }: { value: unknown }) => trimText(value))
  @CatalogText(160)
  @IsNotEmpty({ message: 'Ingresá el nombre.' })
  name!: string;

  @OptionalCatalogText(500)
  description?: string | null;

  @OptionalCatalogText(120)
  category?: string | null;

  @OptionalCatalogText(120)
  brand?: string | null;

  @OptionalCatalogText(120)
  location?: string | null;

  @OptionalCatalogText(160)
  supplier?: string | null;

  @DecimalText(
    price,
    'Ingresá el costo como texto decimal no negativo, con hasta 2 decimales.',
  )
  cost!: string;

  @DecimalText(
    price,
    'Ingresá el precio como texto decimal no negativo, con hasta 2 decimales.',
  )
  salePrice!: string;
}

export class ListProductsDto {
  @OptionalCatalogText(160)
  q?: string | null;
}
