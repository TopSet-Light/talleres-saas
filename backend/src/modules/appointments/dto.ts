import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  ValidateIf,
  IsUUID,
  IsArray,
  ArrayMaxSize,
  ValidateNested,
  IsObject,
  IsInt,
  Min,
  Max,
  Matches,
  IsDateString,
  IsString,
  Length,
  NotContains,
} from 'class-validator';
import { trimText } from '../../common/tokens';

function LocalDate() {
  const message = 'Ingresá una fecha válida (AAAA-MM-DD).';
  return applyDecorators(
    Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/, { message }),
    IsDateString({ strict: true }, { message }),
  );
}

function Integer(min: number, max: number) {
  const message = `Ingresá un entero entre ${min} y ${max}.`;
  return applyDecorators(
    IsInt({ message }),
    Min(min, { message }),
    Max(max, { message }),
  );
}
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const hourError = { message: 'Ingresá una hora válida (HH:mm).' };
export class WindowDto {
  @Integer(1, 7) weekday!: number;
  @Matches(time, hourError) start!: string;
  @Matches(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/, hourError) end!: string;
}

export class ScheduleDto {
  @Integer(1, 2147483647) capacity!: number;
  @IsArray()
  @ArrayMaxSize(7 * 1440)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => WindowDto)
  windows!: WindowDto[];
}

export class RangeDto {
  @LocalDate() from!: string;
  @LocalDate() to!: string;
}

export class SlotDto {
  @LocalDate() date!: string;
  @Matches(time, hourError) start!: string;
  @Integer(1, 1440) duration!: number;
}

export class AvailabilityDto {
  @LocalDate() date!: string;
  @Type(() => Number) @Integer(1, 1440) duration!: number;
  @ValidateIf((_, value) => value !== undefined) @IsUUID() excludeId?: string;
}

function Reason() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => trimText(value)),
    IsString(),
    Length(1, 500, { message: 'Ingresá un motivo de hasta 500 caracteres.' }),
    NotContains('\u0000'),
  );
}

export class ReasonDto {
  @Reason()
  reason!: string;
}

function OptionalText(max: number) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => trimText(value)),
    ValidateIf((_, value) => value !== undefined),
    IsString(),
    Length(1, max, { message: `Ingresá entre 1 y ${max} caracteres.` }),
    NotContains('\u0000'),
  );
}

export class LinkRecordsDto {
  @ValidateIf((_, value) => value !== undefined) @IsUUID() customerId?: string;
  @ValidateIf((_, value) => value !== undefined) @IsUUID() vehicleId?: string;
}

export class CreateAppointmentDto extends SlotDto {
  @ValidateIf((_, value) => value !== undefined) @IsUUID() customerId?: string;
  @ValidateIf((_, value) => value !== undefined) @IsUUID() vehicleId?: string;
  @OptionalText(160) contactName?: string;
  @OptionalText(40)
  @Matches(/^\+?(?=[\d ().-]*\d)[\d ().-]+$/, {
    message: 'Ingresá un teléfono válido.',
  })
  contactPhone?: string;
  @OptionalText(200) vehicleDescription?: string;
  @OptionalText(80) vehicleBrand?: string;
  @OptionalText(100) vehicleModel?: string;
  @OptionalText(20)
  @Matches(/^[A-Za-z0-9 -]*[A-Za-z0-9][A-Za-z0-9 -]*$/, {
    message: 'Ingresá una patente válida.',
  })
  vehiclePlate?: string;
  @Reason()
  reason!: string;
}
