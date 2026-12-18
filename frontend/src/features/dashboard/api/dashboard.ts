import { request } from '../../../shared/api/http';
import type { BillingRow, BillingSummary } from '../../billing/api/billing';
import type { Product } from '../../products/api/products';
import type { Vehicle } from '../../vehicles/api/vehicles';
import type { WorkOrderStatus } from '../../work-orders/api/work-orders';

type Items<T> = { items: T[] };
type DashboardVehicle = Pick<Vehicle, 'id' | 'plate' | 'brand' | 'model'>;
type Indicators = {
  vehiclesInWorkshop: number;
  workOrdersByStatus: { status: WorkOrderStatus; count: number }[];
};

export type PendingDelivery = {
  id: string;
  number: string;
  status: 'READY_FOR_DELIVERY';
  estimatedDeliveryAt: string | null;
  vehicle: DashboardVehicle;
};

export type PendingEstimate = {
  id: string;
  number: string;
  validUntil: string;
  customer: { id: string; name: string | null } | null;
  contactName: string | null;
  vehicle: DashboardVehicle | null;
  vehicleDescription: string | null;
};

type LowStockAlert = Pick<
  Product,
  'id' | 'code' | 'name' | 'currentStock' | 'minimumStock'
>;
type PendingBalance = Omit<BillingRow, 'balance'> & { balance: string };

export const getIndicators = () => request<Indicators>('/dashboard/indicators');

export const getPendingDeliveries = () =>
  request<Items<PendingDelivery>>('/dashboard/pending-deliveries');

export const getPendingEstimates = () =>
  request<Items<PendingEstimate>>('/dashboard/pending-estimates');

export const getLowStockAlerts = () =>
  request<Items<LowStockAlert>>('/dashboard/low-stock');

// La API calcula el total sobre todas las liquidaciones con saldo: una sola consulta.
export async function getPendingBalances() {
  const page = await request<
    Items<PendingBalance> & {
      hasMore: boolean;
      total: number;
      summary: BillingSummary;
    }
  >('/dashboard/pending-balances');
  return { items: page.items, count: page.total, total: page.summary.pending };
}
