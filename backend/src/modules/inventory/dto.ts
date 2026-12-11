import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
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

export function StockReason(required = false) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => trimText(value)),
    ...(required ? [] : [IsOptional()]),
    IsNotEmpty({ message: 'Ingresá el motivo.' }),
    IsString({ message: 'Ingresá el motivo.' }),
    MaxLength(500, { message: 'El motivo admite hasta 500 caracteres.' }),
    NotContains('\u0000', {
      message: 'El motivo contiene un carácter inválido.',
    }),
  );
}

class StockOperationDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID(undefined, { message: 'Enviá un identificador de operación válido.' })
  operationId!: string;
}

class PositiveStockOperationDto extends StockOperationDto {
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @Matches(/^(?!0+(?:\.0+)?$)\d{1,9}(?:\.\d{1,3})?$/, {
    message:
      'Ingresá una cantidad positiva como texto decimal, con hasta 3 decimales.',
  })
  quantity!: string;
}

export class ReceiveStockDto extends PositiveStockOperationDto {
  @StockReason()
  reason?: string | null;
}

export class AdjustStockDto extends StockOperationDto {
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @Matches(/^-?(?!0+(?:\.0+)?$)\d{1,9}(?:\.\d{1,3})?$/, {
    message:
      'Ingresá una cantidad distinta de cero como texto decimal, con hasta 3 decimales.',
  })
  quantity!: string;

  @StockReason(true)
  reason!: string;

  @StockReason()
  negativeStockReason?: string | null;
}

export class ReturnStockDto extends PositiveStockOperationDto {
  @StockReason()
  reason?: string | null;
}

export class ListStockMovementsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsUUID()
  before?: string;
}
