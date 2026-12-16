import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import type { ListAuditEventsQuery } from './dto';

/**
 * Operaciones auditadas acordadas para HIS-04 (decisión 0007). Cada módulo agrega sus acciones
 * cuando las implementa: TS-47 y TS-49 los cobros, TS-51 los precios del catálogo.
 */
export type AuditAction =
  | 'billing.reset'
  | 'payment.registered'
  | 'payment.corrected'
  | 'payment.refunded'
  | 'product.priceChanged';

export type AuditEntity = 'workOrder' | 'payment' | 'product';

/** Valor anterior y nuevo de cada campo modificado. Los importes viajan como texto decimal. */
export type AuditChanges = Record<
  string,
  { from: Prisma.InputJsonValue | null; to: Prisma.InputJsonValue | null }
>;

export type AuditRecord = {
  action: AuditAction;
  entityType: AuditEntity;
  entityId: string;
  reference?: string | null;
  changes: AuditChanges;
  // Contexto adicional del evento, por ejemplo el motivo o la OT asociada.
  details?: Record<string, Prisma.InputJsonValue | null>;
};

const DEFAULT_LIMIT = 50;

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Registra el evento dentro de la transacción de la operación auditada. No tiene variante sin
   * transacción: si el cambio se revierte, el evento también.
   */
  async record(
    tx: Prisma.TransactionClient,
    access: Access,
    event: AuditRecord,
  ) {
    await tx.auditEvent.create({
      data: {
        workshopId: access.workshopId,
        userId: access.userId,
        action: event.action,
        entityType: event.entityType,
        entityId: event.entityId,
        reference: event.reference ?? null,
        changes: {
          changes: event.changes,
          ...(event.details ? { details: event.details } : {}),
        },
      },
    });
  }

  /** Eventos del taller, del más reciente al más antiguo, paginados por cursor. */
  async list(access: Access, query: ListAuditEventsQuery) {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const { workshopId } = access;
    let after: Prisma.AuditEventWhereInput = {};
    if (query.before) {
      const cursor = await this.prisma.auditEvent.findFirst({
        where: { workshopId, id: query.before },
        select: { id: true, createdAt: true },
      });
      if (!cursor) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Revisá los datos ingresados.',
          fields: {
            before: 'El cursor no corresponde a un evento del taller.',
          },
        });
      }
      after = {
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ],
      };
    }
    const rows = await this.prisma.auditEvent.findMany({
      where: {
        workshopId,
        entityType: query.entityType,
        entityId: query.entityId,
        ...after,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        reference: true,
        changes: true,
        createdAt: true,
        user: { select: { userId: true, user: { select: { name: true } } } },
      },
    });
    const items = rows.slice(0, limit).map(({ user, changes, ...event }) => {
      const stored = changes as { changes: unknown; details?: unknown };
      return {
        ...event,
        changes: stored.changes,
        details: stored.details ?? null,
        user: { id: user.userId, name: user.user.name },
      };
    });
    return {
      items,
      nextCursor: rows.length > limit ? items[items.length - 1].id : null,
    };
  }
}
