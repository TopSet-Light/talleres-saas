import { PaymentAdjustmentType, PaymentMethod } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Length,
  Max,
  MaxLength,
  Min,
  NotContains,
  ValidateNested,
} from 'class-validator';
import { trimText } from '../../common/tokens';

export class ListBillingDto {
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsOptional()
  @IsString()
  @MaxLength(160)
  @NotContains('\u0000')
  q?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  @IsOptional()
  @IsIn(['pending', 'paid', 'unsettled'])
  balance?: 'pending' | 'paid' | 'unsettled';

  @IsOptional()
  @IsIn(['recent', 'oldest'])
  sort?: 'recent' | 'oldest';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;
}

class SettlementPriceDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID(undefined, { message: 'Elegí un ítem válido de la orden.' })
  workOrderItemId!: string;

  @IsString({ message: 'Ingresá el precio unitario como texto decimal.' })
  @Matches(/^\d{1,12}(?:\.\d{1,2})?$/, {
    message: 'Ingresá un precio no negativo, con hasta dos decimales.',
  })
  unitPrice!: string;
}

export class CreateSettlementDto {
  @IsArray({ message: 'Enviá los precios de los ítems de la orden.' })
  @ArrayMinSize(1, { message: 'Enviá al menos un ítem.' })
  @ValidateNested({ each: true })
  @Type(() => SettlementPriceDto)
  items!: SettlementPriceDto[];
}

export class RegisterPaymentDto {
  @IsUUID(undefined, { message: 'Enviá un identificador de operación válido.' })
  operationId!: string;

  @IsEnum(PaymentMethod, { message: 'Elegí efectivo o transferencia.' })
  method!: PaymentMethod;

  @IsString({ message: 'Ingresá el importe como texto decimal.' })
  @Matches(/^(?!0+(?:\.0+)?$)\d{1,12}(?:\.\d{1,2})?$/, {
    message: 'Ingresá un importe mayor que cero, con hasta dos decimales.',
  })
  amount!: string;
}

export class AdjustPaymentDto {
  @IsUUID(undefined, { message: 'Enviá un identificador de operación válido.' })
  operationId!: string;

  @IsEnum(PaymentAdjustmentType, { message: 'Elegí devolución o corrección.' })
  type!: PaymentAdjustmentType;

  @IsString({ message: 'Ingresá el importe como texto decimal.' })
  @Matches(/^-?(?!0+(?:\.0+)?$)\d{1,12}(?:\.\d{1,2})?$/, {
    message: 'Ingresá un importe distinto de cero, con hasta dos decimales.',
  })
  amount!: string;

  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString({ message: 'Ingresá el motivo del ajuste.' })
  @Length(1, 500, { message: 'El motivo debe tener entre 1 y 500 caracteres.' })
  @NotContains('\u0000', {
    message: 'El motivo contiene caracteres inválidos.',
  })
  reason!: string;
}
