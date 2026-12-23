import { Link, Outlet, useLocation } from 'react-router';
import { useMe } from '../auth/providers/session';
import './styles/products.css';
import '../purchases/styles/purchases.css';

export function ProductsLayout() {
  const me = useMe();
  const { search } = useLocation();

  return (
    <>
      <div className="home-toolbar products-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span>{' '}
          <Link to={`/productos${search}`}>Productos y stock</Link>
        </p>
        <Link className="home-search" to="/buscar">
          <span aria-hidden="true">⌕</span> Buscar patente, cliente u OT
        </Link>
      </div>
      <Outlet />
    </>
  );
}
