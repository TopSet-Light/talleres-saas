import {
  EstimateDiscountDto,
  EstimateItemDto,
  ESTIMATE_ITEM_LIMIT,
} from '../estimates/dto';
import { PaymentAdjustmentType, PaymentMethod } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsObject,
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
  @IsOptional()
  @IsIn(['active', 'history'])
  tab?: 'active' | 'history';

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
  @IsIn(['pending', 'paid', 'unsettled', 'today'])
  balance?: 'pending' | 'paid' | 'unsettled' | 'today';

  @IsOptional()
  @IsIn(['recent', 'oldest'])
  sort?: 'recent' | 'oldest';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsIn([10, 25, 50])
  limit?: number;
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

class DiscountedSettlementDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => EstimateDiscountDto)
  discount?: EstimateDiscountDto;
}

export class CreateSettlementDto extends DiscountedSettlementDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ESTIMATE_ITEM_LIMIT)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => EstimateItemDto)
  concepts?: EstimateItemDto[];

  @IsArray({ message: 'Enviá los precios de los ítems de la orden.' })
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => SettlementPriceDto)
  items!: SettlementPriceDto[];
}

export class QuickSettlementDto {
  @IsString()
  @Matches(/^(?!0+(?:\.0+)?$)\d{1,12}(?:\.\d{1,2})?$/, {
    message: 'Ingresá un total mayor que cero, con hasta dos decimales.',
  })
  total!: string;
}

export class ManualSettlementDto extends DiscountedSettlementDto {
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString()
  @Length(1, 300)
  @NotContains('\u0000')
  description!: string;

  @IsString()
  @Matches(/^(?!0+(?:\.0+)?$)\d{1,12}(?:\.\d{1,2})?$/, {
    message: 'Ingresá un total mayor que cero, con hasta dos decimales.',
  })
  total!: string;
}

export class SupplementDto extends ManualSettlementDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ESTIMATE_ITEM_LIMIT)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => EstimateItemDto)
  concepts?: EstimateItemDto[];

  @IsUUID()
  operationId!: string;

  @IsInt()
  @Min(0)
  expectedCount!: number;
}

export class ReceiptOptionsDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  checklist?: string;
}

export class PaymentBreakdownDto extends DiscountedSettlementDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ESTIMATE_ITEM_LIMIT)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => EstimateItemDto)
  concepts!: EstimateItemDto[];
}

export class RegisterPaymentDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => PaymentBreakdownDto)
  breakdown?: PaymentBreakdownDto;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString()
  @NotContains('\0')
  @MaxLength(4000, { message: 'La descripción admite hasta 4000 caracteres.' })
  workDescription?: string;

  @IsOptional()
  @IsIn(['full', 'partial', 'advance'])
  mode?: 'full' | 'partial' | 'advance';

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ManualSettlementDto)
  manualSettlement?: ManualSettlementDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CreateSettlementDto)
  settlement?: CreateSettlementDto;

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

export class ResetBillingDto {
  @IsUUID(undefined, { message: 'Enviá un identificador de operación válido.' })
  operationId!: string;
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
