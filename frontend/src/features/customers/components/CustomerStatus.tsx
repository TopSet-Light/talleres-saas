export function CustomerStatus({ active }: { active: boolean }) {
  return (
    <span className={`customer-status ${active ? '' : 'customer-archived'}`}>
      {active ? 'Activo' : 'Archivado'}
    </span>
  );
}
