import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class ListAuditEventsQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El límite debe ser un número entero.' })
  @Min(1, { message: 'El límite debe ser entre 1 y 100.' })
  @Max(100, { message: 'El límite debe ser entre 1 y 100.' })
  limit?: number;

  // `nextCursor` de la página anterior.
  @IsOptional()
  @IsUUID(undefined, { message: 'Ingresá un cursor válido.' })
  before?: string;

  @IsOptional()
  @IsIn(['workOrder', 'payment', 'product'], {
    message: 'Elegí un tipo de registro válido.',
  })
  entityType?: 'workOrder' | 'payment' | 'product';

  @IsOptional()
  @IsUUID(undefined, { message: 'Ingresá un registro válido.' })
  entityId?: string;
}
