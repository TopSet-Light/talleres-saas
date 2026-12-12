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

export class CreateAppointmentDto extends SlotDto {
  @IsUUID() customerId!: string;
  @IsUUID() vehicleId!: string;
  @Reason()
  reason!: string;
}
