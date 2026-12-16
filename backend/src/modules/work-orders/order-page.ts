import { Prisma, type WorkOrderStatus } from '@prisma/client';
import type { Access } from '../auth/access';
import type { ListWorkOrdersQuery } from './dto';
import { ACTIVE_STATUSES, CLOSED_STATUSES } from './status';
import { validation } from './work-order-edit';

function date(value: string, end = false, field = 'receivedFrom') {
  const result = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value + (end ? 'T23:59:59.999-03:00' : 'T00:00:00-03:00')
      : value,
  );
  if (!Number.isFinite(result.getTime()))
    throw validation({ [field]: 'Ingresá una fecha válida.' });
  return result;
}

const closedAt = Prisma.sql`CASE WHEN o.estado='DELIVERED' THEN o.entregada_at ELSE o.cancelada_at END`;
const columns = {
  number: Prisma.sql`o.correlativo`,
  plate: Prisma.sql`v.patente`,
  customer: Prisma.sql`c.name`,
  mechanic: Prisma.sql`u.name`,
  status: Prisma.sql`o.estado`,
  received: Prisma.sql`o.ingreso_at`,
  delivery: Prisma.sql`o.entrega_estimada_at`,
  recent: Prisma.sql`o.estado_actualizado_at`,
};

export async function orderPage(
  tx: Prisma.TransactionClient,
  access: Access,
  query: ListWorkOrdersQuery,
  disabled: WorkOrderStatus[],
  now: Date,
) {
  const history = query.view === 'history';
  const allowed = history ? CLOSED_STATUSES : ACTIVE_STATUSES;
  // Las consultas anteriores sin vista admiten estados explícitos, incluso finales.
  const statuses = (query.status?.length ? query.status : allowed).filter(
    (s) => !disabled.includes(s) && (!query.view || allowed.includes(s)),
  );
  const filters = [
    Prisma.sql`o.taller_id=${access.workshopId}::uuid`,
    statuses.length
      ? Prisma.sql`o.estado IN (${Prisma.join(statuses.map((s) => Prisma.sql`${s}::"WorkOrderStatus"`))})`
      : Prisma.sql`FALSE`,
  ];
  if (access.role === 'MECHANIC')
    filters.push(
      Prisma.sql`(o.mecanico_id IS NULL OR o.mecanico_id=${access.userId}::uuid)`,
    );
  if (query.mechanicId)
    filters.push(
      query.mechanicId === 'unassigned'
        ? Prisma.sql`o.mecanico_id IS NULL`
        : Prisma.sql`o.mecanico_id=${query.mechanicId}::uuid`,
    );
  if (query.overdue)
    filters.push(
      Prisma.sql`o.estado NOT IN ('DELIVERED','CANCELLED') AND o.entrega_estimada_at < ${now}`,
    );
  if (query.delivery)
    filters.push(
      Prisma.sql`o.entrega_estimada_at BETWEEN ${date(query.delivery)} AND ${date(query.delivery, true)}`,
    );
  function range(
    column: Prisma.Sql,
    from?: string,
    to?: string,
    field = 'receivedTo',
  ) {
    if (from && to && date(from) > date(to, true, field))
      throw validation({
        [field]: 'La fecha final no puede ser anterior a la inicial.',
      });
    if (from) filters.push(Prisma.sql`${column} >= ${date(from)}`);
    if (to) filters.push(Prisma.sql`${column} <= ${date(to, true, field)}`);
  }
  range(columns.received, query.receivedFrom, query.receivedTo);
  const text = query.q?.trim();
  if (history) {
    range(closedAt, query.closedFrom, query.closedTo, 'closedTo');
    const days =
      query.period ??
      (text || query.closedFrom || query.closedTo ? 'all' : '30');
    if (days !== 'all') {
      const today = new Date(now.getTime() - 3 * 3600000)
        .toISOString()
        .slice(0, 10);
      const start = new Date(
        date(today).getTime() - (Number(days) - 1) * 86400000,
      );
      filters.push(
        Prisma.sql`${closedAt} BETWEEN ${start} AND ${date(today, true)}`,
      );
    }
  }
  if (text) {
    const term = text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[\s-]/g, '');
    const number = /^([a-z]+)(\d{1,9})$/.exec(term);
    const exact = number
      ? Prisma.sql`OR (o.correlativo=${Number(number[2])} AND starts_with(lower(o.numero),${number[1]}))`
      : Prisma.empty;
    filters.push(
      term
        ? Prisma.sql`(strpos(translate(lower(concat_ws('|',o.numero,v.patente,concat_ws(' ',v.brand,v.model),c.name,c.phone,u.name)), 'áéíóúüñ -','aeiouun'),${term})>0 ${exact})`
        : Prisma.sql`FALSE`,
    );
  }
  const sort = query.sort ?? 'recent';
  const joins =
    text || ['plate', 'customer', 'mechanic'].includes(sort)
      ? Prisma.sql`
      JOIN vehiculo v ON v.id=o.vehiculo_id AND v.taller_id=o.taller_id
      JOIN cliente c ON c.id=o.cliente_id AND c.taller_id=o.taller_id
      LEFT JOIN usuario u ON u.id=o.mecanico_id`
      : Prisma.empty;
  const source = Prisma.sql`FROM orden_trabajo o ${joins} WHERE ${Prisma.join(filters, ' AND ')}`;
  const groups = query.page
    ? await tx.$queryRaw<{ status: WorkOrderStatus; n: number }[]>`
    SELECT o.estado AS status,count(*)::int AS n ${source} GROUP BY o.estado`
    : [];
  const total = groups.reduce((sum, g) => sum + g.n, 0);
  const limit = query.limit ?? 200;
  const page = Math.min(query.page ?? 1, Math.max(1, Math.ceil(total / limit)));
  const desc =
    history ||
    (query.direction ?? (sort === 'recent' ? 'desc' : 'asc')) === 'desc';
  const order = Prisma.sql`${history ? closedAt : columns[sort]} ${desc ? Prisma.sql`DESC` : Prisma.sql`ASC`} NULLS LAST, o.correlativo DESC`;
  // Una tarjeta de cada columna por ronda, sin huecos cuando una se agota.
  const ranking =
    query.view === 'board'
      ? Prisma.sql`row_number() OVER (PARTITION BY o.estado ORDER BY ${order}), o.estado`
      : order;
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT o.id ${source} ORDER BY ${ranking} LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`;
  return {
    ids: rows.slice(0, limit).map((row) => row.id),
    truncated: rows.length > limit,
    page,
    total,
    counts: Object.fromEntries(groups.map((g) => [g.status, g.n])),
  };
}
