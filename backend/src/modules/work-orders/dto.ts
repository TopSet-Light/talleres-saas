import { Type, Transform } from 'class-transformer';
import {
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
import { trimText } from '../../common/tokens';
import { CreateCustomerDto } from '../customers/dto';
import { MAX_MILEAGE, VehicleIntakeDetailsDto } from '../vehicles/dto';

export class CreateWorkOrderDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID(undefined, { message: 'Elegí un cliente válido.' })
  customerId?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject({ message: 'Ingresá los datos del cliente como un objeto.' })
  @ValidateNested()
  @Type(() => CreateCustomerDto)
  customer?: CreateCustomerDto;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID(undefined, { message: 'Elegí un vehículo válido.' })
  vehicleId?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject({ message: 'Ingresá los datos del vehículo como un objeto.' })
  @ValidateNested()
  @Type(() => VehicleIntakeDetailsDto)
  vehicle?: VehicleIntakeDetailsDto;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601(
    { strict: true, strictSeparator: true },
    { message: 'Ingresá una fecha de ingreso válida.' },
  )
  @Matches(
    /^(?!0000)\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/,
    { message: 'Ingresá fecha y hora de ingreso con zona horaria.' },
  )
  receivedAt?: string;

  @IsInt({ message: 'Ingresá el kilometraje como un número entero.' })
  @Min(0, { message: 'El kilometraje debe ser mayor o igual a cero.' })
  @Max(MAX_MILEAGE, { message: 'El kilometraje supera el máximo permitido.' })
  mileage!: number;

  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString({ message: 'Ingresá el problema informado por el cliente.' })
  @IsNotEmpty({ message: 'Ingresá el problema informado por el cliente.' })
  @NotContains('\u0000', {
    message: 'El problema contiene un carácter inválido.',
  })
  @MaxLength(2000, { message: 'El problema admite hasta 2000 caracteres.' })
  reportedIssue!: string;
}
