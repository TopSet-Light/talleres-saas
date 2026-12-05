export function CustomerStatus({ active }: Readonly<{ active: boolean }>) {
  return (
    <span className={`customer-status ${active ? '' : 'customer-archived'}`}>
      {active ? 'Activo' : 'Archivado'}
    </span>
  );
}
