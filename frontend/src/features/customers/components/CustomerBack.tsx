import { Link } from 'react-router';

export function CustomerBack({
  to,
  children,
}: {
  to: string;
  children: string;
}) {
  return (
    <Link to={to} className="customer-back">
      <span aria-hidden="true">‹</span> {children}
    </Link>
  );
}
