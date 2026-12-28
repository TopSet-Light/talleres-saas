import { applyDecorators } from '@nestjs/common';
import {
  PurchaseDocumentType,
  PurchaseLineResolution,
  PurchaseStatus,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  NotContains,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { isValidCuit } from '../../common/tax-id';
import { trimText } from '../../common/tokens';
import { normalizeDocumentNumber } from './purchase-amounts';

export const MAX_LINES = 100;

const optional = (value: unknown) => {
  const text = trimText(value);
  return text === '' ? null : text;
};
const upper = (value: unknown) =>
  typeof value === 'string' ? value.toUpperCase() : value;

function PlainText(max: number) {
  return applyDecorators(
    IsString({ message: 'Ingresá un texto válido.' }),
    NotContains('\u0000', {
      message: 'El texto contiene un carácter inválido.',
    }),
    MaxLength(max, { message: `Admite hasta ${max} caracteres.` }),
  );
}

function OptionalText(max: number, change = (value: unknown) => value) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => change(optional(value))),
    IsOptional(),
    PlainText(max),
  );
}

function RequiredText(max: number, message: string) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => trimText(value)),
    PlainText(max),
    IsNotEmpty({ message }),
  );
}

function DecimalText(integers: number, decimals: number, positive = false) {
  const nonZero = positive ? '(?=.*[1-9])' : '';
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => optional(value)),
    Matches(
      new RegExp(`^${nonZero}\\d{1,${integers}}(?:\\.\\d{1,${decimals}})?$`),
      {
        message: `Ingresá un número ${positive ? 'mayor que cero' : 'no negativo'}, con hasta ${decimals} decimales.`,
      },
    ),
  );
}

@ValidatorConstraint({ name: 'supplierTaxId' })
class SupplierTaxIdConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === 'string' && isValidCuit(value);
  }
  defaultMessage() {
    return 'Ingresá un CUIT válido.';
  }
}

/** Datos del producto a crear. Se pueden completar de a poco mientras la compra es borrador. */
export class NewProductDto {
  @OptionalText(60, upper)
  code?: string | null;

  @OptionalText(160)
  name?: string | null;

  @OptionalText(120)
  category?: string | null;

  @OptionalText(120)
  brand?: string | null;

  @IsOptional()
  @DecimalText(12, 2)
  salePrice?: string | null;

  @IsOptional()
  @DecimalText(9, 3)
  minimumStock?: string | null;
}

export class PurchaseLineDto {
  @OptionalText(60, upper)
  code?: string | null;

  @RequiredText(300, 'Ingresá la descripción.')
  description!: string;

  /** Cero vale para crear un producto que todavía no entró o si falta revisar el renglón. */
  @DecimalText(9, 3)
  quantity!: string;

  /** Sin costo, el producto conserva el último que tenía. */
  @IsOptional()
  @DecimalText(12, 4)
  unitCost?: string | null;

  @IsOptional()
  @DecimalText(2, 2)
  discountPercent?: string | null;

  /** El que figura en la factura leída, para avisar si no cierra con la cantidad y el costo. */
  @IsOptional()
  @DecimalText(12, 2)
  printedSubtotal?: string | null;

  @IsEnum(PurchaseLineResolution, {
    message: 'Elegí qué hacer con el producto.',
  })
  resolution!: PurchaseLineResolution;

  @IsOptional()
  @IsUUID(undefined, { message: 'Elegí un producto válido.' })
  productId?: string | null;

  @IsOptional()
  @DecimalText(6, 3, true)
  unitsPerPackage?: string | null;

  @IsOptional()
  @IsObject({ message: 'Ingresá los datos del producto.' })
  @ValidateNested()
  @Type(() => NewProductDto)
  newProduct?: NewProductDto | null;
}

export class CreatePurchaseDto {
  @OptionalText(160)
  supplierName?: string | null;

  @Transform(({ value }: { value: unknown }) => {
    const text = optional(value);
    return typeof text === 'string' ? text.replace(/[.\s-]/g, '') : text;
  })
  @IsOptional()
  @Validate(SupplierTaxIdConstraint)
  supplierTaxId?: string | null;

  @IsOptional()
  @IsEnum(PurchaseDocumentType, { message: 'Elegí el tipo de comprobante.' })
  documentType?: PurchaseDocumentType | null;

  @OptionalText(30, (value) =>
    typeof value === 'string' ? normalizeDocumentNumber(value) : value,
  )
  documentNumber?: string | null;

  @Transform(({ value }: { value: unknown }) => optional(value))
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Ingresá una fecha válida.' })
  @IsISO8601({ strict: true }, { message: 'Ingresá una fecha válida.' })
  issuedOn?: string | null;

  @IsOptional()
  @DecimalText(12, 2)
  net?: string | null;

  @IsOptional()
  @DecimalText(12, 2)
  vat?: string | null;

  @IsOptional()
  @DecimalText(12, 2)
  perceptions?: string | null;

  @IsOptional()
  @DecimalText(12, 2)
  total?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'Indicá si se actualizan los costos.' })
  updateCosts?: boolean;

  @IsArray({ message: 'Ingresá los productos.' })
  @ArrayMaxSize(MAX_LINES, {
    message: `Un ingreso admite hasta ${MAX_LINES} productos.`,
  })
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineDto)
  lines!: PurchaseLineDto[];
}

/** Versión que la persona tiene en pantalla: evita pisar o confirmar cambios que no vio. */
export class UpdatePurchaseDto extends CreatePurchaseDto {
  @IsInt({ message: 'Falta la versión del ingreso.' })
  version!: number;
}

export class ConfirmPurchaseDto {
  @IsInt({ message: 'Falta la versión del ingreso.' })
  version!: number;

  @IsOptional()
  @IsBoolean({ message: 'Indicá si aceptás la diferencia.' })
  acceptDifference?: boolean;
}

export class VoidPurchaseDto {
  @RequiredText(400, 'Ingresá el motivo.')
  reason!: string;

  @OptionalText(500)
  negativeStockReason?: string | null;
}

export class ListPurchasesDto {
  @IsOptional()
  @IsEnum(PurchaseStatus, { message: 'Elegí un estado válido.' })
  status?: PurchaseStatus;

  @IsOptional()
  @IsUUID(undefined, { message: 'El cursor no es válido.' })
  before?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ListSuppliersDto {
  @OptionalText(160)
  q?: string | null;
}
