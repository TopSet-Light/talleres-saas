import { Link } from 'react-router';

export function CustomerBack({
  to,
  state,
  children,
}: Readonly<{
  to: string;
  state?: unknown;
  children: string;
}>) {
  return (
    <Link to={to} state={state} className="customer-back">
      <span aria-hidden="true">‹</span> {children}
    </Link>
  );
}
