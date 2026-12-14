import type { Prisma, WorkOrderStatus } from '@prisma/client';

export const checks = {
  oil: 'Nivel de aceite del motor',
  tires: 'Presión y estado de neumáticos',
  coolant: 'Nivel de refrigerante',
  lights: 'Luces exteriores',
  brakeFluid: 'Nivel de líquido de frenos',
  wipers: 'Limpiaparabrisas y lavaparabrisas',
  leaks: 'Fugas visibles',
  brakes: 'Estado general de frenos',
};
export const outcomes = {
  pending: 'Sin revisar',
  ok: 'Conforme',
  observed: 'Observado',
  critical: 'Crítico',
  na: 'No aplica',
};
export type Check = {
  key: string;
  label?: string;
  result: keyof typeof outcomes;
  note: string;
};
export type Point = { key: string; label: string };
export const defaultPoints = Object.entries(checks).map(([key, label]) => ({
  key,
  label,
}));
export type OrderSettings = {
  version: number;
  disabled: WorkOrderStatus[];
  points: Point[];
};
export function settingsFrom(
  value: Prisma.JsonValue | undefined,
): OrderSettings {
  return (
    (value as OrderSettings | null) ?? {
      version: 0,
      disabled: [],
      points: defaultPoints,
    }
  );
}
export function pointsFor(
  record: Pick<Inspection, 'checks'> | undefined,
  defaults: Point[],
) {
  if (!record) return defaults;
  return (record.checks as Check[]).map(({ key, label }) => ({
    key,
    label: label ?? checks[key as keyof typeof checks],
  }));
}
export const latestInspection = {
  orderBy: { version: 'desc' },
  take: 1,
  select: {
    version: true,
    checks: true,
    notes: true,
    createdAt: true,
    author: { select: { user: { select: { name: true } }, userId: true } },
  },
} as const;
export type Inspection = { checks: Prisma.JsonValue; notes: string };
export function inspectionLines(record?: Inspection) {
  if (!record) return [];
  return (record.checks as Check[]).map(({ key, label, result, note }) => [
    label ?? checks[key as keyof typeof checks],
    outcomes[result] + (note ? ' · ' + note : ''),
  ]);
}
export function inspectionSummary(
  record?: Pick<Inspection, 'checks'>,
  total = defaultPoints.length,
) {
  const items = (record?.checks ?? []) as Check[];
  return {
    total: record ? items.length : total,
    reviewed: items.filter((c) => c.result !== 'pending').length,
    observed: items.filter((c) => c.result === 'observed').length,
    critical: items.filter((c) => c.result === 'critical').length,
  };
}
