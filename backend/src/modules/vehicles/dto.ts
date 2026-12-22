import { RecordPageDto } from '../../common/record-page';
import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  NotContains,
} from 'class-validator';
import { trimText } from '../../common/tokens';

export const MAX_MILEAGE = 2_147_483_647;

export function normalizePlate(text: string) {
  return text.replace(/[\s-]/g, '').toUpperCase();
}

function NullableText(
  label: string,
  max: number,
  normalize: (text: string) => string = (text) => text,
) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => {
      const text = trimText(value);
      if (typeof text !== 'string') return text;
      return normalize(text) || null;
    }),
    IsOptional(),
    IsString({ message: `Ingresá ${label} como texto.` }),
    NotContains('\u0000', {
      message: `El campo ${label} contiene un carácter inválido.`,
    }),
    MaxLength(max, {
      message: `El campo ${label} admite hasta ${max} caracteres.`,
    }),
  );
}

export class VehicleIntakeDetailsDto {
  @NullableText('patente', 20, normalizePlate)
  @Matches(/^[A-Z0-9]+$/, { message: 'Ingresá una patente alfanumérica.' })
  plate?: string | null;

  @NullableText('marca', 80)
  brand?: string | null;

  @NullableText('modelo', 100)
  model?: string | null;

  @IsOptional()
  @IsInt({ message: 'Ingresá el año como un número entero.' })
  @Min(1886, { message: 'El año mínimo es 1886.' })
  @Max(9999, { message: 'El año máximo es 9999.' })
  year?: number | null;

  @NullableText('VIN o chasis', 30, (text) => text.toUpperCase())
  vin?: string | null;
}

export class UpdateVehicleDto extends VehicleIntakeDetailsDto {
  @IsOptional()
  @IsInt({ message: 'Ingresá el kilometraje como un número entero.' })
  @Min(0, { message: 'El kilometraje debe ser mayor o igual a cero.' })
  @Max(MAX_MILEAGE, { message: 'El kilometraje supera el máximo permitido.' })
  mileage?: number | null;
}

export class CreateVehicleDto extends UpdateVehicleDto {
  @IsUUID(undefined, { message: 'Elegí un cliente válido.' })
  customerId!: string;
}

export class UpdateVehicleNotesDto {
  @NullableText('observaciones', 2_000)
  notes?: string | null;
}

export class ChangeVehicleOwnerDto {
  @IsUUID(undefined, { message: 'Elegí un cliente válido.' })
  customerId!: string;
}

export class ListVehiclesDto extends RecordPageDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  byModel?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  byOwner?: string;

  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsOptional()
  @IsString({
    message: 'Ingresá una patente, un VIN o un titular para buscar.',
  })
  @NotContains('\u0000', {
    message: 'La búsqueda contiene un carácter inválido.',
  })
  @MaxLength(160, { message: 'La búsqueda admite hasta 160 caracteres.' })
  q?: string;
}
