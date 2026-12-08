import { Link, useLocation, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { formatDateTime } from '../../../shared/lib/format';
import { Alert } from '../../../shared/ui/Alert';
import { useMe } from '../../auth/providers/session';
import { getCustomer } from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { getVehicle } from '../../vehicles/api/vehicles';
import { VehicleQueryError } from '../../vehicles/components/VehicleQueryError';
import {
  vehicleMileage,
  vehicleName,
  vehiclePlate,
} from '../../vehicles/lib/format';
import {
  getWorkOrder,
  type CreatedWorkOrder,
  type WorkOrder,
} from '../api/work-orders';
import {
  WorkOrderStatusBadge,
  WorkOrderHeader,
} from '../components/WorkOrderHeader';
import '../styles/work-orders.css';

export function WorkOrderPage() {
  const { id = '' } = useParams();
  const { state } = useLocation();
  const { result, retry } = useQuery(getWorkOrder, id);
  const created = state?.createdOrder as CreatedWorkOrder | undefined;
  if (result.status === 'success') {
    return (
      <WorkOrderDetails
        order={result.data}
        created={created?.id === id ? created : undefined}
      />
    );
  }
  return (
    <main className="work-order-page">
      <WorkOrderHeader title="Orden de trabajo" section="Detalle" />
      <div className="work-order-content">
        {result.status === 'loading' ? (
          <output>Cargando orden…</output>
        ) : (
          <VehicleQueryError
            title="No pudimos cargar la orden."
            message={result.message}
            retry={retry}
          />
        )}
        <Link to="/">Volver al inicio</Link>
      </div>
    </main>
  );
}

function WorkOrderDetails({
  order,
  created,
}: Readonly<{ order: WorkOrder; created?: CreatedWorkOrder }>) {
  const me = useMe();
  const customer = useQuery(getCustomer, order.customerId);
  const vehicle = useQuery(getVehicle, order.vehicleId);
  const client =
    customer.result.status === 'success'
      ? customerName(customer.result.data)
      : undefined;
  const car =
    vehicle.result.status === 'success' ? vehicle.result.data : undefined;
  const vehicleUrl = `/vehiculos/${encodeURIComponent(order.vehicleId)}`;
  const customerUrl = `/clientes/${encodeURIComponent(order.customerId)}`;
  const title = car ? `${order.number} · ${vehicleName(car)}` : order.number;

  return (
    <main className="work-order-page">
      <WorkOrderHeader title={title} section="Detalle">
        <p>
          {[car && vehiclePlate(car.plate), client].filter(Boolean).join(' · ')}
        </p>
      </WorkOrderHeader>
      <div className="work-order-content work-order-grid work-order-detail">
        <div className="work-order-main">
          {created && (
            <Alert tone="success">
              Ingreso registrado. La orden quedó en Ingresado.
            </Alert>
          )}
          {created?.warnings?.map((warning) => (
            <Alert key={warning.code} tone="info">
              Posible cliente duplicado. Revisá{' '}
              {warning.matches.map((match, index) => (
                <span key={match.id}>
                  {index > 0 && ', '}
                  <Link to={`/clientes/${encodeURIComponent(match.id)}`}>
                    {match.name ?? 'Cliente sin nombre'}
                  </Link>
                </span>
              ))}
              .
            </Alert>
          ))}
          <section className="work-order-panel">
            <div className="work-order-status-heading">
              <h2 className="work-order-eyebrow">Estado operativo</h2>
              <WorkOrderStatusBadge status={order.status} />
            </div>
            <div className="work-order-issue">
              <h3>Descripción del problema</h3>
              <p>{order.reportedIssue}</p>
            </div>
            <dl className="work-order-reception">
              <div>
                <dt>Fecha de ingreso</dt>
                <dd>{formatDateTime(order.receivedAt)}</dd>
              </div>
              <div>
                <dt>Kilometraje</dt>
                <dd>{vehicleMileage(order.mileage)}</dd>
              </div>
            </dl>
          </section>
          <section className="work-order-panel work-order-activity">
            <h2 className="work-order-eyebrow">Actividad de la orden</h2>
            <p>
              <strong>{formatDateTime(order.createdAt)}</strong>
            </p>
            <p>
              {me?.user.id === order.createdById
                ? `${me.user.name} registró el ingreso.`
                : 'Se registró el ingreso.'}
            </p>
          </section>
          {me?.permissions.includes('workOrders.open') && (
            <Link className="button-link work-order-next" to="/ordenes/nueva">
              + Nuevo ingreso
            </Link>
          )}
        </div>
        <section className="work-order-panel work-order-related">
          <h2>Cliente y vehículo</h2>
          <Link to={customerUrl}>{client ?? 'Ver cliente'}</Link>
          <Link to={vehicleUrl}>
            {car
              ? `${vehicleName(car)} · ${vehiclePlate(car.plate)}`
              : 'Ver vehículo e historial'}
          </Link>
          {customer.result.status === 'error' && (
            <VehicleQueryError
              title="No pudimos cargar el cliente."
              message={customer.result.message}
              retry={customer.retry}
            />
          )}
          {vehicle.result.status === 'error' && (
            <VehicleQueryError
              title="No pudimos cargar el vehículo."
              message={vehicle.result.message}
              retry={vehicle.retry}
            />
          )}
        </section>
      </div>
    </main>
  );
}
