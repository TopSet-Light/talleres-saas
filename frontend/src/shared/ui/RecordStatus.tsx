/** Etiqueta «Activo» o «Archivado» de una ficha. */
export function RecordStatus({ active }: Readonly<{ active: boolean }>) {
  return (
    <span className="record-status" data-archived={!active || undefined}>
      {active ? 'Activo' : 'Archivado'}
    </span>
  );
}
