import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsOptional, Matches } from 'class-validator';

export class RecordPageDto {
  @IsOptional()
  @Matches(/^[1-9][0-9]{0,6}$/)
  page?: string;
  @IsOptional()
  @Matches(/^(active|archived|all)$/)
  status?: string;
}
export function pageOptions({ page, status }: RecordPageDto) {
  return {
    skip: page ? (Number(page) - 1) * 10 : undefined,
    active:
      status === 'active' ? true : status === 'archived' ? false : undefined,
  };
}
export function pageResult<T>(items: T[]) {
  return { items: items.slice(0, 10), hasNext: items.length > 10 };
}
export function handleDeleteError(
  error: unknown,
  notFound: () => Error,
): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2025') throw notFound();
    if (error.code === 'P2003')
      throw new ConflictException({
        statusCode: 409,
        code: 'RECORD_IN_USE',
        message:
          'No se puede eliminar una ficha con registros vinculados o historial. Podés archivarla para conservar los datos.',
      });
  }
  throw error;
}
