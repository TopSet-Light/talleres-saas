import { Link } from 'react-router';
import { useQuery, type QueryResult } from '../../../shared/api/useQuery';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import type { Me } from '../../auth/api/auth';
import { dateOnly, pesos } from '../../estimates/lib/format';
import { units } from '../../products/lib/stock';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { WorkOrderStatusBadge } from '../../work-orders/components/WorkOrderHeader';
import { isClosed } from '../../work-orders/lib/status';
import {
  getIndicators,
  getLowStockAlerts,
  getPendingBalances,
  getPendingDeliveries,
  getPendingEstimates,
} from '../api/dashboard';
import {
  DashboardList,
  DashboardRow,
  DashboardSection,
} from './DashboardSection';
import '../styles/dashboard.css';

function valueOf<T>(
  result: QueryResult<T>,
  select: (data: T) => number | string,
) {
  switch (result.status) {
    case 'loading':
      return <span className="dashboard-metric-state">Cargando…</span>;
    case 'error':
      return <span className="dashboard-metric-state">Error al cargar</span>;
    case 'success':
      return select(result.data);
  }
}

export function Dashboard({ me }: Readonly<{ me: Me }>) {
  const sessionKey = `${me.workshop.id}:${me.user.id}`;
  const allowed = (permission: string) =>
    me.permissions.includes(permission) ? sessionKey : null;
  const ordersKey = allowed('workOrders.read');
  const deliveriesKey = allowed('workOrders.manage');
  const balancesKey = allowed('pricing.manage');
  const estimatesKey = allowed('estimates.manage');
  const stockKey = allowed('products.read');
  const indicators = useQuery(getIndicators, ordersKey);
  const deliveries = useQuery(getPendingDeliveries, deliveriesKey);
  const balances = useQuery(getPendingBalances, balancesKey);
  const estimates = useQuery(getPendingEstimates, estimatesKey);
  const stock = useQuery(getLowStockAlerts, stockKey);

  return (
    <>
      <div className="home-indicators" aria-label="Indicadores del taller">
        {ordersKey && (
          <Link className="home-indicator" to="/ordenes">
            <span>Vehículos en el taller</span>
            <strong>
              {valueOf(indicators.result, (data) => data.vehiclesInWorkshop)}
            </strong>
          </Link>
        )}
        {deliveriesKey && (
          <a className="home-indicator" href="#entregas-pendientes">
            <span>Listos para entregar</span>
            <strong>
              {valueOf(deliveries.result, (data) => data.items.length)}
            </strong>
          </a>
        )}
        {balancesKey && (
          <a
            className="home-indicator dashboard-balance-metric"
            href="#saldos-pendientes"
          >
            <span>Saldo pendiente</span>
            <strong>
              {valueOf(balances.result, (data) => pesos(data.total))}
            </strong>
          </a>
        )}
        {estimatesKey && (
          <a
            className="home-indicator dashboard-estimates-metric"
            href="#presupuestos-pendientes"
          >
            <span>Presupuestos sin respuesta</span>
            <strong>
              {valueOf(estimates.result, (data) => data.items.length)}
            </strong>
          </a>
        )}
        {stockKey && (
          <a className="home-indicator" href="#alertas-stock">
            <span>Alerta de stock mínimo</span>
            <strong>
              {valueOf(stock.result, (data) => data.items.length)}
            </strong>
          </a>
        )}
        {ordersKey && (
          <a className="home-indicator" href="#estados-ot">
            <span>Órdenes activas</span>
            <strong>
              {valueOf(indicators.result, (data) =>
                data.workOrdersByStatus.reduce(
                  (total, { status, count }) =>
                    total + (isClosed(status) ? 0 : count),
                  0,
                ),
              )}
            </strong>
          </a>
        )}
      </div>

      <div className="dashboard-sections">
        {deliveriesKey && (
          <DashboardSection
            {...deliveries}
            id="entregas-pendientes"
            title="Prioridades de hoy"
            subtitle="Entregas pendientes"
            link={{ to: '/ordenes', label: 'Ver órdenes' }}
          >
            {({ items }) => (
              <DashboardList
                items={items}
                empty="No hay vehículos listos para entregar."
              >
                {(order) => (
                  <DashboardRow
                    to={`/ordenes/${order.id}`}
                    reference={order.number}
                    title={vehicleName(order.vehicle)}
                    description={[
                      vehiclePlate(order.vehicle.plate),
                      order.estimatedDeliveryAt &&
                        `Entrega estimada: ${formatArgentinaDateTime(order.estimatedDeliveryAt)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    detail={<WorkOrderStatusBadge status={order.status} />}
                  />
                )}
              </DashboardList>
            )}
          </DashboardSection>
        )}

        {estimatesKey && (
          <DashboardSection
            {...estimates}
            id="presupuestos-pendientes"
            title="Presupuestos sin respuesta"
            link={{
              to: '/presupuestos?estado=SENT',
              label: 'Ver presupuestos',
            }}
          >
            {({ items }) => (
              <DashboardList
                items={items}
                empty="No hay presupuestos pendientes de respuesta."
              >
                {(estimate) => (
                  <DashboardRow
                    to={`/presupuestos/${estimate.id}`}
                    reference={estimate.number}
                    title={
                      estimate.customer?.name ??
                      estimate.contactName ??
                      'Contacto sin nombre'
                    }
                    description={
                      estimate.vehicle
                        ? vehicleName(estimate.vehicle)
                        : estimate.vehicleDescription
                    }
                    detail={`Vigencia: ${dateOnly(estimate.validUntil)}`}
                  />
                )}
              </DashboardList>
            )}
          </DashboardSection>
        )}

        {ordersKey && (
          <DashboardSection
            {...indicators}
            id="estados-ot"
            title="Órdenes por estado"
          >
            {({ workOrdersByStatus }) => (
              <dl className="dashboard-statuses">
                {workOrdersByStatus.map(({ status, count }) => (
                  <div key={status}>
                    <dt>
                      <WorkOrderStatusBadge status={status} />
                    </dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>
            )}
          </DashboardSection>
        )}

        {balancesKey && (
          <DashboardSection
            {...balances}
            id="saldos-pendientes"
            title="Saldos pendientes en ARS"
            link={{ to: '/liquidaciones?balance=pending', label: 'Ver cobros' }}
          >
            {({ items, count }) => (
              <DashboardList
                items={items}
                total={count}
                empty="No hay liquidaciones con saldo pendiente."
              >
                {(order) => (
                  <DashboardRow
                    to={`/liquidaciones/${order.id}`}
                    reference={order.number}
                    title={
                      order.customerName ??
                      order.settlementNumber ??
                      'Liquidación'
                    }
                    description={order.vehicle}
                    detail={<strong>{pesos(order.balance)}</strong>}
                  />
                )}
              </DashboardList>
            )}
          </DashboardSection>
        )}

        {stockKey && (
          <DashboardSection
            {...stock}
            id="alertas-stock"
            title="Alertas de stock mínimo"
            link={{ to: '/productos?stock=bajo', label: 'Ver productos' }}
          >
            {({ items }) => (
              <DashboardList
                items={items}
                empty="No hay productos en stock mínimo."
              >
                {(product) => (
                  <DashboardRow
                    to={`/productos/${product.id}`}
                    reference={product.code}
                    title={product.name}
                    description={`Existencia: ${units(product.currentStock)} · Mínimo: ${units(product.minimumStock)}`}
                  />
                )}
              </DashboardList>
            )}
          </DashboardSection>
        )}
      </div>
    </>
  );
}
