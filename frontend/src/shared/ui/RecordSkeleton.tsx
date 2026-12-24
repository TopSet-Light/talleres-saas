type Variant = 'table' | 'cards' | 'profile' | 'form' | 'rows' | 'compact';

export function RecordSkeleton({
  label,
  variant,
}: Readonly<{ label: string; variant: Variant }>) {
  const rowCount =
    variant === 'compact'
      ? 1
      : variant === 'profile' || variant === 'form'
        ? 4
        : 3;
  return (
    <div className={`record-skeleton record-skeleton-${variant}`} role="status">
      <span className="visually-hidden">{label}</span>
      <div className="record-skeleton-body" aria-hidden="true">
        {Array.from({ length: rowCount }, (_, index) => (
          <div className="record-skeleton-row" key={index}>
            <span />
            <span />
            <span />
          </div>
        ))}
      </div>
    </div>
  );
}
