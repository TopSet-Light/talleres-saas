import { Link, Outlet, useLocation } from 'react-router';
import { useMe } from '../auth/providers/session';
import './styles/vehicles.css';

export function VehiclesLayout() {
  const me = useMe();
  const { search } = useLocation();
  return (
    <>
      <div className="home-toolbar customers-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span>{' '}
          <Link to={`/vehiculos${search}`}>Vehículos</Link>
        </p>
        <Link
          className="home-search"
          to={`/vehiculos${search}#buscar-vehiculos`}
        >
          <span aria-hidden="true">⌕</span> Buscar patente o VIN
        </Link>
      </div>
      <Outlet />
    </>
  );
}
