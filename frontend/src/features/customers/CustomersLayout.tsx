import { Link, Outlet } from 'react-router';
import { useMe } from '../auth/providers/session';
import './styles/customers.css';

export function CustomersLayout() {
  const me = useMe();
  return (
    <>
      <div className="home-toolbar customers-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span>{' '}
          <Link to="/clientes">Clientes</Link>
        </p>
        <Link className="home-search" to="/clientes#buscar-clientes">
          <span aria-hidden="true">⌕</span> Buscar clientes
        </Link>
      </div>
      <Outlet />
    </>
  );
}
