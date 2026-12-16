import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  NotContains,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { normalizePlate } from '../vehicles/dto';
import { normalizeEmail, trimText } from '../../common/tokens';

/** Texto opcional: recorta espacios y guarda null si queda vacío. */
const optionalText = ({ value }: { value: unknown }) => {
  const text = trimText(value);
  return text === '' ? null : text;
};

/** Números o textos decimales: se validan y guardan como texto, sin pasar por float. */
const decimalText = ({ value }: { value: unknown }) =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : value;

function OptionalText(label: string, max: number) {
  return applyDecorators(
    Transform(optionalText),
    ValidateIf((_, value: unknown) => value !== null && value !== undefined),
    IsString({ message: `Ingresá ${label}.` }),
    NotContains('\u0000', {
      message: 'El texto contiene un carácter inválido.',
    }),
    MaxLength(max, { message: `Admite hasta ${max} caracteres.` }),
  );
}

function RequiredText(label: string, max: number) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => trimText(value)),
    IsString({ message: `Ingresá ${label}.` }),
    IsNotEmpty({ message: `Ingresá ${label}.` }),
    NotContains('\u0000', {
      message: 'El texto contiene un carácter inválido.',
    }),
    MaxLength(max, { message: `Admite hasta ${max} caracteres.` }),
  );
}

/** Contacto no registrado: no se da de alta como cliente. */
export class EstimateContactDto {
  @RequiredText('el nombre del contacto', 160)
  name!: string;

  @Transform(optionalText)
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @Matches(/^\+?(?=[\d ().-]*\d)[\d ().-]+$/, {
    message: 'Ingresá un teléfono válido.',
  })
  @MaxLength(40, { message: 'El teléfono admite hasta 40 caracteres.' })
  phone?: string | null;

  @Transform(({ value }: { value: unknown }) => {
    const email = normalizeEmail(value);
    return email === '' ? null : email;
  })
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsEmail({}, { message: 'Ingresá un email válido.' })
  @MaxLength(254, { message: 'El email admite hasta 254 caracteres.' })
  email?: string | null;
}

export const DISCOUNT_TYPES = ['PERCENT', 'AMOUNT'] as const;

export class EstimateDiscountDto {
  @IsIn(DISCOUNT_TYPES, { message: 'Elegí porcentaje o importe.' })
  type!: (typeof DISCOUNT_TYPES)[number];

  @Transform(decimalText)
  @IsString({ message: 'Ingresá el valor del descuento.' })
  @Matches(/^\d{1,12}(?:\.\d{1,2})?$/, {
    message:
      'Ingresá un descuento mayor o igual a cero, con hasta 2 decimales.',
  })
  value!: string;
}

/** Datos comunes de la cabecera: destinatario, vehículo y textos. */
class EstimateHeaderDto {
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'Elegí un cliente válido.' })
  customerId?: string | null;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsObject({ message: 'Ingresá los datos del contacto.' })
  @ValidateNested()
  @Type(() => EstimateContactDto)
  contact?: EstimateContactDto | null;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'Elegí un vehículo válido.' })
  vehicleId?: string | null;

  @OptionalText('la descripción del vehículo', 160)
  vehicleDescription?: string | null;

  @OptionalText('la marca', 80)
  vehicleBrand?: string | null;

  @OptionalText('el modelo', 100)
  vehicleModel?: string | null;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsInt({ message: 'Ingresá el año como un número entero.' })
  @Min(1886, { message: 'El año mínimo es 1886.' })
  @Max(9999, { message: 'El año máximo es 9999.' })
  vehicleYear?: number | null;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizePlate(value) || null : value,
  )
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @Matches(/^[A-Z0-9]{1,20}$/, {
    message: 'Ingresá una patente alfanumérica de hasta 20 caracteres.',
  })
  vehiclePlate?: string | null;

  @OptionalText('las observaciones', 2000)
  notes?: string | null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function ValidDate() {
  return applyDecorators(
    IsISO8601({ strict: true }, { message: 'Ingresá una fecha válida.' }),
    Matches(DATE_ONLY, { message: 'Ingresá la fecha como AAAA-MM-DD.' }),
  );
}

/**
 * PRE-01 · Alta en Borrador. Sin `validUntil` se usa la vigencia configurada del taller y sin
 * `terms`, las condiciones predeterminadas (`null` las deja vacías).
 */
export class CreateEstimateDto extends EstimateHeaderDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @ValidDate()
  validUntil?: string;

  @OptionalText('las condiciones', 2000)
  terms?: string | null;
}

/** Edición de la cabecera de un Borrador: reemplazo completo, como la configuración. */
export class UpdateEstimateDto extends EstimateHeaderDto {
  @IsDefined({ message: 'Ingresá la fecha de vigencia.' })
  @ValidDate()
  validUntil!: string;

  @OptionalText('las condiciones', 2000)
  terms?: string | null;

  // PRE-03 · Un único descuento sobre el subtotal; null lo quita.
  @IsDefined({ message: 'Ingresá el descuento o null.' })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsObject({ message: 'Ingresá el descuento como un objeto.' })
  @ValidateNested()
  @Type(() => EstimateDiscountDto)
  discount!: EstimateDiscountDto | null;
}

export const ITEM_TYPES = ['PART', 'LABOR', 'OTHER'] as const;

/** PRE-02 · Repuesto, mano de obra o concepto libre. Precios finales en ARS. */
export class EstimateItemDto {
  @IsIn(ITEM_TYPES, {
    message: 'Elegí repuesto, mano de obra o concepto libre.',
  })
  type!: (typeof ITEM_TYPES)[number];

  @RequiredText('la descripción', 500)
  description!: string;

  @OptionalText('el código', 60)
  code?: string | null;

  @Transform(decimalText)
  @IsString({ message: 'Ingresá la cantidad.' })
  @Matches(/^(?!0+(?:\.0+)?$)\d{1,9}(?:\.\d{1,3})?$/, {
    message: 'Ingresá una cantidad mayor que cero, con hasta 3 decimales.',
  })
  quantity!: string;

  @Transform(decimalText)
  @IsString({ message: 'Ingresá el precio unitario.' })
  @Matches(/^\d{1,12}(?:\.\d{1,2})?$/, {
    message: 'Ingresá un precio mayor o igual a cero, con hasta 2 decimales.',
  })
  unitPrice!: string;
}

export const ESTIMATE_ITEM_LIMIT = 200;

export class ReviseEstimateDto extends UpdateEstimateDto {
  @IsInt({ message: 'Indicá la versión emitida que querés reemplazar.' })
  @Min(1)
  version!: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'Agregá al menos un ítem.' })
  @ArrayMaxSize(ESTIMATE_ITEM_LIMIT)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => EstimateItemDto)
  items!: EstimateItemDto[];
}

/**
 * TS-42 · PRE-08. Borrador nuevo desde una OT del taller: copia cliente y vehículo de la orden.
 * Sin `notes`, las observaciones toman el diagnóstico o, si falta, el problema informado.
 */
export class CreateEstimateFromWorkOrderDto {
  @IsUUID(undefined, { message: 'Elegí una orden de trabajo válida.' })
  workOrderId!: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @ValidDate()
  validUntil?: string;

  @OptionalText('las condiciones', 2000)
  terms?: string | null;

  @OptionalText('las observaciones', 2000)
  notes?: string | null;
}

/** PRE-06 · Aceptación de la copia emitida que vio el cliente. */
export class AcceptEstimateDto {
  // Sin conversión: `true` o "1" no deben registrar una aceptación definitiva.
  @IsInt({ message: 'Indicá la versión emitida que aceptó el cliente.' })
  @Min(1, { message: 'Indicá la versión emitida que aceptó el cliente.' })
  version!: number;
}

export class RejectEstimateDto {
  @OptionalText('el motivo', 500)
  reason?: string | null;
}

const STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED'] as const;

export class ListEstimatesQuery {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((status) => status.trim())
          .filter(Boolean)
      : value,
  )
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray({ message: 'Elegí un estado válido.' })
  @IsIn(STATUSES, { each: true, message: 'Elegí un estado válido.' })
  status?: (typeof STATUSES)[number][];

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID(undefined, { message: 'Elegí un cliente válido.' })
  customerId?: string;

  // Presupuestos creados desde la OT o convertidos en ella.
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID(undefined, { message: 'Elegí una orden de trabajo válida.' })
  workOrderId?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @Type(() => Number)
  @IsInt({ message: 'La página debe ser un número entero.' })
  @Min(1)
  @Max(2147483647)
  page?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(['current', 'expired'], { message: 'Elegí una vigencia válida.' })
  validity?: 'current' | 'expired';

  // Número, destinatario o vehículo.
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @ValidateIf((_, value: unknown) => value !== undefined && value !== '')
  @IsString({ message: 'Ingresá un término de búsqueda.' })
  @NotContains('\u0000', {
    message: 'La búsqueda contiene un carácter inválido.',
  })
  @MaxLength(160, { message: 'La búsqueda admite hasta 160 caracteres.' })
  q?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @Type(() => Number)
  @IsInt({ message: 'El límite debe ser un número entero.' })
  @Min(1, { message: 'El límite debe ser entre 1 y 500.' })
  @Max(500, { message: 'El límite debe ser entre 1 y 500.' })
  limit?: number;
}
