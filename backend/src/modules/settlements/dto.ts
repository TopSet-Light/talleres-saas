import { PaymentMethod } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsString,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';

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
