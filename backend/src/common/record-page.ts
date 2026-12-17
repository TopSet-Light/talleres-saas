import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsOptional, Matches } from 'class-validator';
import type { PrismaService } from '../database/prisma.service';

export class RecordPageDto {
  @IsOptional()
  @Matches(/^[1-9][0-9]{0,6}$/)
  page?: string;
  @IsOptional()
  @Matches(/^(10|25|50)$/)
  limit?: string;
  @IsOptional()
  @Matches(/^(active|archived|all)$/)
  status?: string;
}
export function recordStatus(status?: string) {
  return status === 'active' ? true : status === 'archived' ? false : undefined;
}

export function readRecordPage<T>(
  prisma: PrismaService,
  { page, limit }: RecordPageDto,
  count: (db: Prisma.TransactionClient) => Promise<number>,
  read: (
    db: Prisma.TransactionClient,
    skip: number,
    take: number,
  ) => Promise<T[]>,
) {
  const size = Number(limit ?? 10);
  return prisma.$transaction(
    async (db) => {
      const total = await count(db);
      const last = Math.max(1, Math.ceil(total / size));
      const current = Math.min(Number(page ?? 1), last);
      const items = await read(db, (current - 1) * size, size);
      return { items, total, page: current, hasNext: current < last };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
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
