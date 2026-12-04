import { Link, Outlet, useLocation } from 'react-router';
import { useMe } from '../auth/providers/session';
import './styles/customers.css';
import './styles/customer-operations.css';

export function CustomersLayout() {
  const me = useMe();
  const { search } = useLocation();
  const list = `/clientes${search}`;
  return (
    <>
      <div className="home-toolbar customers-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span>{' '}
          <Link to={list}>Clientes</Link>
        </p>
        <Link className="home-search" to={`${list}#buscar-clientes`}>
          <span aria-hidden="true">⌕</span> Buscar clientes
        </Link>
      </div>
      <Outlet />
    </>
  );
}
