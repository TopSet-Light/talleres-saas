import {
  ApiError,
  currentSessionVersion,
  request,
} from '../../../shared/api/http';
import type { BillingRow } from '../../billing/api/billing';
import { scaledDecimal } from '../../estimates/lib/format';
import type { Product } from '../../products/api/products';
import type { Vehicle } from '../../vehicles/api/vehicles';
import type { WorkOrderStatus } from '../../work-orders/api/work-orders';

type Items<T> = { items: T[] };
type DashboardVehicle = Pick<Vehicle, 'id' | 'plate' | 'brand' | 'model'>;
type Indicators = {
  vehiclesInWorkshop: number;
  workOrdersByStatus: { status: WorkOrderStatus; count: number }[];
};

type PendingDelivery = {
  id: string;
  number: string;
  status: 'READY_FOR_DELIVERY';
  estimatedDeliveryAt: string | null;
  vehicle: DashboardVehicle;
};

type PendingEstimate = {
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

export async function getPendingBalances() {
  const session = currentSessionVersion();
  const readPage = (page: number) =>
    request<Items<PendingBalance> & { hasMore: boolean }>(
      `/dashboard/pending-balances?page=${page}`,
    );
  let page = 1;
  let batch = await readPage(page);
  const items = batch.items.slice(0, 5);
  let total = 0n;
  for (;;) {
    for (const { balance } of batch.items) total += scaledDecimal(balance, 2);
    if (!batch.hasMore) return { items, total };
    if (session !== currentSessionVersion()) {
      throw new ApiError(0, 'La sesión cambió. Volvé a intentar.');
    }
    batch = await readPage(++page);
  }
}
