import { Prisma, type WorkOrderStatus } from '@prisma/client';
import type { ListBillingDto } from './dto';

type Row = {
  id: string | null;
  number: string;
  customerName: string;
  vehicle: string;
  vehicleName: string;
  vehiclePlate: string | null;
  settlementNumber: string | null;
  total: Prisma.Decimal | null;
  totalPaid: Prisma.Decimal;
  status: WorkOrderStatus;
  canSettle: boolean;
  hasPayments: boolean;
  needsBreakdown: boolean;
  count: number;
  activeCount: number;
  pending: Prisma.Decimal;
  today: Prisma.Decimal;
  ready: number;
  paid: number;
};

export async function billingPage(
  prisma: Prisma.TransactionClient,
  workshopId: string,
  query: ListBillingDto,
) {
  const page = query.page ?? 1;
  const size = query.limit ?? 30;
  const pattern = `%${(query.q ?? '').replace(/[\\%_]/g, '\\$&')}%`;
  const search = query.q
    ? Prisma.sql`AND (ot.numero ILIKE ${pattern} OR liq.numero ILIKE ${pattern} OR cliente.name ILIKE ${pattern} OR v.patente ILIKE ${pattern} OR EXISTS (SELECT 1 FROM liquidacion_complementaria lc WHERE lc.taller_id = ot.taller_id AND lc.orden_id = ot.id AND lc.numero ILIKE ${pattern}))`
    : Prisma.empty;
  const method = query.method
    ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM cobro_ot c
          WHERE c.taller_id = ot.taller_id AND c.orden_id = ot.id AND c.medio::text = ${query.method}
        )`
    : Prisma.empty;
  const net = Prisma.sql`COALESCE(cobros.total, 0) + COALESCE(ajustes.total, 0)`;
  const gross = Prisma.sql`(liq.total + COALESCE(extras.total,0))`;
  const active = Prisma.sql`(ot.estado <> 'CANCELLED' AND (liq.id IS NULL OR ${gross} > (${net})))`;
  const tab =
    query.tab === 'active'
      ? Prisma.sql`AND ${active}`
      : query.tab === 'history'
        ? Prisma.sql`AND NOT ${active}`
        : Prisma.empty;
  const balanceConditions = {
    today: Prisma.sql`AND (cobros.today IS NOT NULL OR ajustes.today IS NOT NULL)`,
    pending: Prisma.sql`AND ${gross} > (${net})`,
    paid: Prisma.sql`AND ${gross} <= (${net})`,
    unsettled: Prisma.sql`AND liq.id IS NULL AND ot.estado <> 'CANCELLED'`,
  };
  const sort = query.sort === 'oldest' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const today = Prisma.sql`(CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Buenos_Aires')::date`;
  const balance = query.balance
    ? balanceConditions[query.balance]
    : Prisma.empty;
  // Keep the summary and the page on the same snapshot, including empty pages.
  const rows = await prisma.$queryRaw<Row[]>`
      WITH orders AS (
        SELECT ot.id, ot.numero AS number, cliente.name AS "customerName",
          concat_ws(' ', v.brand, v.model, v.patente) AS vehicle,
          concat_ws(' ', v.brand, v.model) AS "vehicleName", v.patente AS "vehiclePlate",
          liq.numero AS "settlementNumber", ${gross} AS total, (${net}) AS "totalPaid",
          ot.estado::text AS status,
          cobros.latest IS NOT NULL AS "hasPayments",
          (liq.rapida IS TRUE AND NOT COALESCE(cobros.detailed,false)) AS "needsBreakdown",
          liq.id IS NULL AND ot.estado <> 'CANCELLED' AS "canSettle",
          COALESCE(cobros.today,0) + COALESCE(ajustes.today,0) AS daily,
          GREATEST(ot.ingreso_at, liq.created_at, extras.latest, cobros.latest, ajustes.latest) AS latest,
          (TRUE ${tab} ${search} ${method} ${balance}) AS matches
        FROM orden_trabajo ot
        JOIN cliente ON cliente.taller_id = ot.taller_id AND cliente.id = ot.cliente_id
        JOIN vehiculo v ON v.taller_id = ot.taller_id AND v.id = ot.vehiculo_id
        LEFT JOIN liquidacion liq ON liq.taller_id = ot.taller_id AND liq.orden_id = ot.id
        LEFT JOIN LATERAL (
          SELECT SUM(importe) AS total, MAX(created_at) AS latest
          FROM liquidacion_complementaria lc WHERE lc.taller_id=ot.taller_id AND lc.orden_id=ot.id
        ) extras ON TRUE
        LEFT JOIN LATERAL (
          SELECT SUM(importe) AS total, MAX(created_at) AS latest, bool_or(c.desglose IS NOT NULL) AS detailed,
            SUM(importe) FILTER (WHERE (created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date = ${today}) AS today
          FROM cobro_ot c WHERE c.taller_id = ot.taller_id AND c.orden_id = ot.id
        ) cobros ON TRUE
        LEFT JOIN LATERAL (
          SELECT SUM(importe) AS total, MAX(created_at) AS latest,
            SUM(importe) FILTER (WHERE (created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date = ${today}) AS today
          FROM ajuste_cobro_ot a WHERE a.taller_id = ot.taller_id AND a.orden_id = ot.id
        ) ajustes ON TRUE
        WHERE ot.taller_id = ${workshopId}::uuid
          AND (ot.estado <> 'CANCELLED' OR liq.id IS NOT NULL OR cobros.latest IS NOT NULL
            OR EXISTS (
              SELECT 1 FROM evento_auditoria ea
              WHERE ea.taller_id = ot.taller_id AND ea.entidad = 'workOrder'
                AND ea.entidad_id = ot.id AND ea.accion = 'billing.reset'
            ))
      ), summary AS (
        SELECT COUNT(*) FILTER (WHERE status <> 'CANCELLED' AND (total IS NULL OR total > "totalPaid"))::int AS "activeCount", COUNT(*) FILTER (WHERE matches)::int AS count,
          COALESCE(SUM(GREATEST(total - "totalPaid", 0)),0)::numeric AS pending,
          COALESCE(SUM(daily),0)::numeric AS today,
          COUNT(*) FILTER (WHERE "canSettle")::int AS ready, COUNT(*) FILTER (WHERE total <= "totalPaid")::int AS paid
        FROM orders
      )
      SELECT summary.*, records.* FROM summary
      LEFT JOIN (
        SELECT * FROM orders WHERE matches ORDER BY latest ${sort}, id ${sort}
        LIMIT ${size} OFFSET ${(page - 1) * size}
      ) records ON TRUE
      ORDER BY records.latest ${sort}, records.id ${sort}
    `;
  const { count, pending, today: collected, ready, paid } = rows[0];
  return {
    ...(query.tab ? { activeCount: rows[0].activeCount } : {}),
    total: count,
    summary: {
      pending: pending.toFixed(2),
      today: collected.toFixed(2),
      ready,
      paid,
    },
    items: rows.flatMap(
      ({
        id,
        number,
        customerName,
        vehicle,
        vehicleName,
        vehiclePlate,
        settlementNumber,
        total,
        totalPaid,
        status,
        canSettle,
        hasPayments,
        needsBreakdown,
      }) => {
        if (!id) return [];
        const cancelled = status === 'CANCELLED';
        const remainder = total?.minus(totalPaid);
        return [
          {
            id,
            number,
            customerName,
            vehicle,
            vehicleName,
            vehiclePlate,
            settlementNumber,
            canSettle,
            hasPayments,
            ...(needsBreakdown ? { needsBreakdown: true } : {}),
            status,
            cancelled,
            total: total?.toFixed(2) ?? null,
            totalPaid: totalPaid.toFixed(2),
            balance:
              remainder === undefined
                ? null
                : Prisma.Decimal.max(remainder, 0).toFixed(2),
            credit: remainder?.isNegative()
              ? remainder.abs().toFixed(2)
              : '0.00',
            canRegisterPayment:
              !cancelled &&
              (remainder === undefined || remainder.greaterThan(0)),
          },
        ];
      },
    ),
    hasMore: page * size < count,
  };
}
