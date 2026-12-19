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

export type Inspection = {
  checks: Check[];
  version: number;
  notes: string;
  author: { id: string; name: string };
  createdAt: string;
};
export type InspectionSummary = {
  total: number;
  reviewed: number;
  observed: number;
  critical: number;
};
export const emptyChecks = (
  points = Object.entries(checks).map(([key, label]) => ({ key, label })),
): Check[] =>
  points.map(({ key, label }) => ({
    key,
    label,
    result: 'pending',
    note: '',
  }));
export function hasChecklist(record?: Inspection | null) {
  return Boolean(
    record &&
    (record.notes.trim() ||
      record.checks.some(
        (check) => check.result !== 'pending' || check.note?.trim(),
      )),
  );
}
export function recommendations(record?: Inspection | null) {
  return (
    record?.checks
      .filter((c) => c.result === 'observed' || c.result === 'critical')
      .map((c) =>
        [
          c.label ?? checks[c.key as keyof typeof checks],
          outcomes[c.result],
          c.note,
        ]
          .filter(Boolean)
          .join(' · '),
      ) ?? []
  );
}
