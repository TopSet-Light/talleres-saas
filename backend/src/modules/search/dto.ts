import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  NotContains,
} from 'class-validator';
import { trimText } from '../../common/tokens';

export class GlobalSearchDto {
  @Transform(({ value }: { value: unknown }) => trimText(value))
  @IsString({ message: 'Ingresá una patente, un cliente o un número de OT.' })
  @IsNotEmpty({ message: 'Ingresá una patente, un cliente o un número de OT.' })
  // Al menos 2 caracteres, salvo un correlativo de OT de un dígito («7»).
  @Matches(/^(?:\d|[\s\S]{2,})$/, {
    message: 'Ingresá al menos 2 caracteres.',
  })
  @NotContains('\u0000', {
    message: 'La búsqueda contiene un carácter inválido.',
  })
  @MaxLength(160, { message: 'La búsqueda admite hasta 160 caracteres.' })
  q!: string;
}
