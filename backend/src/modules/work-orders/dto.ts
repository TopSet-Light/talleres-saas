import { optionalStatuses } from './status';
import { outcomes } from './inspection';
import { Type, Transform } from 'class-transformer';
import {
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ArrayUnique,
  IsDefined,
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
import { trimText } from '../../common/tokens';
import { CreateCustomerDto } from '../customers/dto';
import { StockReason } from '../inventory/dto';
import { MAX_MILEAGE, VehicleIntakeDetailsDto } from '../vehicles/dto';

const DATE_TIME =
  /^(?!0000)\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export const FUEL_LEVELS = [
  'EMPTY',
  'QUARTER',
  'HALF',
  'THREE_QUARTERS',
  'FULL',
] as const;

export class CreateWorkOrderDto {
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsIn(FUEL_LEVELS, { message: 'Elegí un nivel de combustible válido.' })
  fuelLevel?: (typeof FUEL_LEVELS)[number] | null;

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
  @Matches(DATE_TIME, {
    message: 'Ingresá fecha y hora de ingreso con zona horaria.',
  })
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

// La conversión de presupuestos usa el DTO base y tiene su propio origen.
export class IntakeDto extends CreateWorkOrderDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID(undefined, { message: 'Elegí un turno válido.' })
  appointmentId?: string;
}

// --- TS-36 · Gestión operativa ---------------------------------------------------------------

const STATUSES = [
  'RECEIVED',
  'IN_DIAGNOSIS',
  'AWAITING_APPROVAL',
  'IN_REPAIR',
  'IN_TESTING',
  'READY_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
type Status = (typeof STATUSES)[number];
const STATUS_MESSAGE = 'Elegí un estado válido de la orden.';

/** Texto opcional: recorta espacios y guarda null si queda vacío. */
const optionalText = ({ value }: { value: unknown }) => {
  const text = trimText(value);
  return text === '' ? null : text;
};

/** Tablero (OT-07). Sin `status` devuelve las órdenes activas (sin Entregado ni Cancelado). */
export class ListWorkOrdersQuery {
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['board', 'list', 'history'])
  view?: 'board' | 'list' | 'history';
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['7', '30', '90', 'all'])
  period?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  closedFrom?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  closedTo?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  @NotContains('\u0000')
  q?: string;
  @ValidateIf((_, v) => v !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;
  @ValidateIf((_, v) => v !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  delivery?: string;
  @ValidateIf((_, v) => v !== undefined) @IsIn(['yes']) overdue?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsIn([
    'recent',
    'number',
    'plate',
    'customer',
    'mechanic',
    'status',
    'received',
    'delivery',
  ])
  sort?:
    | 'recent'
    | 'number'
    | 'plate'
    | 'customer'
    | 'mechanic'
    | 'status'
    | 'received'
    | 'delivery';
  @ValidateIf((_, v) => v !== undefined) @IsIn(['asc', 'desc']) direction?:
    'asc' | 'desc';

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((status) => status.trim())
          .filter(Boolean)
      : value,
  )
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray({ message: STATUS_MESSAGE })
  @IsIn(STATUSES, { each: true, message: STATUS_MESSAGE })
  status?: Status[];

  // UUID de un mecánico del taller o «unassigned» para las órdenes sin mecánico.
  @ValidateIf(
    (_, value: unknown) => value !== undefined && value !== 'unassigned',
  )
  @IsUUID(undefined, { message: 'Elegí un mecánico válido.' })
  mechanicId?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true }, { message: 'Ingresá una fecha válida.' })
  receivedFrom?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true }, { message: 'Ingresá una fecha válida.' })
  receivedTo?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @Type(() => Number)
  @IsInt({ message: 'El límite debe ser un número entero.' })
  @Min(1, { message: 'El límite debe ser entre 1 y 500.' })
  @Max(500, { message: 'El límite debe ser entre 1 y 500.' })
  limit?: number;
}

/** OT-04 y OT-05. El problema informado al ingreso no se modifica acá. */
export class UpdateDiagnosisDto {
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString({ message: 'Ingresá el diagnóstico.' })
  @IsNotEmpty({ message: 'Ingresá el diagnóstico.' })
  @NotContains('\u0000', {
    message: 'El diagnóstico contiene un carácter inválido.',
  })
  @MaxLength(4000, { message: 'El diagnóstico admite hasta 4000 caracteres.' })
  diagnosis!: string;

  @Transform(optionalText)
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsString({ message: 'Ingresá las observaciones técnicas.' })
  @NotContains('\u0000', {
    message: 'Las observaciones contienen un carácter inválido.',
  })
  @MaxLength(4000, {
    message: 'Las observaciones admiten hasta 4000 caracteres.',
  })
  technicalNotes?: string | null;
}

/** Asignación de mecánico; null la quita. */
class VersionedOrderAction {
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(0)
  editVersion?: number;
}
export class AssignMechanicDto extends VersionedOrderAction {
  @IsDefined({ message: 'Elegí un mecánico o null para quitarlo.' })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsUUID(undefined, { message: 'Elegí un mecánico válido.' })
  mechanicId!: string | null;
}

/**
 * OT-06, OT-12 y OT-13. El estado y su versión identifican la vista que vio el usuario.
 */
export class ChangeStatusDto {
  @IsIn(STATUSES, { message: STATUS_MESSAGE })
  status!: Status;

  @IsIn(STATUSES, { message: STATUS_MESSAGE })
  expectedStatus!: Status;

  @IsInt({ message: 'Enviá la versión del estado que estás viendo.' })
  @Min(0, { message: 'La versión del estado debe ser mayor o igual a cero.' })
  expectedStatusVersion!: number;

  // Obligatoria para cancelar (motivo); opcional en los demás cambios.
  @Transform(optionalText)
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsString({ message: 'Ingresá la observación.' })
  @NotContains('\u0000', {
    message: 'La observación contiene un carácter inválido.',
  })
  @MaxLength(1000, { message: 'La observación admite hasta 1000 caracteres.' })
  note?: string | null;
}

/**
 * OT-08. `operationId` lo genera el cliente una vez por carga: un reintento con el mismo id
 * devuelve la línea ya guardada en lugar de duplicarla.
 */
export class CreateWorkOrderItemDto {
  @IsUUID(undefined, { message: 'Enviá un identificador de operación válido.' })
  operationId!: string;

  @IsIn(['SERVICE', 'PART'], {
    message: 'Elegí si es un servicio o un repuesto.',
  })
  type!: 'SERVICE' | 'PART';

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsUUID(undefined, { message: 'Elegí un producto válido.' })
  productId?: string | null;

  @StockReason()
  negativeStockReason?: string | null;

  @Transform(({ value }: { value: unknown }) => trimText(value))
  @ValidateIf(
    (dto: CreateWorkOrderItemDto, value: unknown) =>
      !dto.productId || value !== undefined,
  )
  @IsString({ message: 'Ingresá la descripción.' })
  @IsNotEmpty({ message: 'Ingresá la descripción.' })
  @NotContains('\u0000', {
    message: 'La descripción contiene un carácter inválido.',
  })
  @MaxLength(300, { message: 'La descripción admite hasta 300 caracteres.' })
  description?: string;

  @Transform(optionalText)
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsString({ message: 'Ingresá el código.' })
  @NotContains('\u0000', {
    message: 'El código contiene un carácter inválido.',
  })
  @MaxLength(60, { message: 'El código admite hasta 60 caracteres.' })
  code?: string | null;

  // Número o texto decimal exacto, mayor que cero, con hasta 3 decimales.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'number' && Number.isFinite(value) ? String(value) : value,
  )
  @IsString({ message: 'Ingresá la cantidad.' })
  @Matches(/^(?!0+(?:\.0+)?$)\d{1,9}(?:\.\d{1,3})?$/, {
    message: 'Ingresá una cantidad mayor que cero, con hasta 3 decimales.',
  })
  quantity!: string;
}

export class VoidWorkOrderItemDto {
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString({ message: 'Ingresá el motivo de la anulación.' })
  @IsNotEmpty({ message: 'Ingresá el motivo de la anulación.' })
  @NotContains('\u0000', {
    message: 'El motivo contiene un carácter inválido.',
  })
  @MaxLength(500, { message: 'El motivo admite hasta 500 caracteres.' })
  reason!: string;
}

/**
 * OT-09 y OT-11 · Datos de recepción. Reemplazo completo: los cuatro campos son obligatorios
 * en el cuerpo y `null` deja el dato vacío.
 */
export class UpdateReceptionDto extends VersionedOrderAction {
  @IsDefined({ message: 'Ingresá la entrega estimada o null.' })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsISO8601(
    { strict: true, strictSeparator: true },
    { message: 'Ingresá una fecha de entrega estimada válida.' },
  )
  @Matches(DATE_TIME, {
    message: 'Ingresá fecha y hora de entrega estimada con zona horaria.',
  })
  estimatedDeliveryAt!: string | null;

  @IsDefined({ message: 'Elegí el nivel de combustible o null.' })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsIn(FUEL_LEVELS, { message: 'Elegí un nivel de combustible válido.' })
  fuelLevel!: (typeof FUEL_LEVELS)[number] | null;

  @Transform(optionalText)
  @IsDefined({ message: 'Ingresá los daños y accesorios o null.' })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString({ message: 'Ingresá los daños y accesorios.' })
  @NotContains('\u0000', { message: 'El texto contiene un carácter inválido.' })
  @MaxLength(1000, { message: 'Admite hasta 1000 caracteres.' })
  damages!: string | null;

  @Transform(optionalText)
  @IsDefined({ message: 'Ingresá las pertenencias o null.' })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString({ message: 'Ingresá las pertenencias.' })
  @NotContains('\u0000', { message: 'El texto contiene un carácter inválido.' })
  @MaxLength(1000, { message: 'Admite hasta 1000 caracteres.' })
  belongings!: string | null;
}

class InspectionItemDto {
  @IsString() @MaxLength(80) key!: string;
  @IsIn(Object.keys(outcomes)) result!: keyof typeof outcomes;
  @IsString() @NotContains('\u0000') @MaxLength(300) note!: string;
}
export class InspectionDto {
  @IsInt() @Min(0) version!: number;
  @IsString() @NotContains('\u0000') @MaxLength(1000) notes!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ArrayUnique((item: InspectionItemDto) => item?.key)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => InspectionItemDto)
  checks!: InspectionItemDto[];
}

export class OrderSettingsDto {
  @IsInt() @Min(0) version!: number;
  @IsArray()
  @ArrayUnique()
  @IsIn(optionalStatuses, { each: true })
  disabled!: Status[];
  @IsArray()
  @ArrayMaxSize(60)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  @Matches(/^[^\p{Cc}]+$/u, { each: true })
  labels!: string[];
}

export class EditWorkOrderDto {
  @IsInt()
  @Min(0)
  version!: number;

  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString()
  @IsNotEmpty({ message: 'Indicá el motivo de la modificación.' })
  @NotContains('\u0000')
  @MaxLength(500)
  reason!: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID(undefined, { message: 'Elegí un cliente válido.' })
  customerId?: string;
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID(undefined, { message: 'Elegí un vehículo válido.' })
  vehicleId?: string;
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601(
    { strict: true, strictSeparator: true },
    { message: 'Ingresá una fecha de ingreso válida.' },
  )
  @Matches(DATE_TIME, {
    message: 'Ingresá fecha y hora de ingreso con zona horaria.',
  })
  receivedAt?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsInt({ message: 'Ingresá el kilometraje como un número entero.' })
  @Min(0, { message: 'El kilometraje debe ser mayor o igual a cero.' })
  @Max(MAX_MILEAGE, { message: 'El kilometraje supera el máximo permitido.' })
  mileage?: number;

  @ValidateIf((_, v) => v !== undefined)
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString({ message: 'Ingresá el problema informado por el cliente.' })
  @IsNotEmpty({ message: 'Ingresá el problema informado por el cliente.' })
  @NotContains('\u0000', {
    message: 'El problema contiene un carácter inválido.',
  })
  @MaxLength(2000, { message: 'El problema admite hasta 2000 caracteres.' })
  reportedIssue?: string;

  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsUUID()
  mechanicId?: string | null;

  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(DATE_TIME)
  estimatedDeliveryAt?: string | null;
}
