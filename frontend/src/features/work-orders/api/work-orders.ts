import { request } from '../../../shared/api/http';
import type { Customer, DuplicateMatch } from '../../customers/api/customers';
import type { Vehicle } from '../../vehicles/api/vehicles';

export type WorkOrder = {
  id: string;
  number: string;
  status:
    | 'RECEIVED'
    | 'IN_DIAGNOSIS'
    | 'AWAITING_APPROVAL'
    | 'IN_REPAIR'
    | 'IN_TESTING'
    | 'READY_FOR_DELIVERY'
    | 'DELIVERED'
    | 'CANCELLED';
  statusVersion: number;
  customerId: string;
  vehicleId: string;
  createdById: string;
  receivedAt: string;
  mileage: number;
  reportedIssue: string;
  createdAt: string;
};

type CustomerInput =
  | { customerId: string }
  | {
      customer: Pick<Customer, 'name' | 'phone' | 'taxId' | 'email'>;
    };
type VehicleInput =
  | { vehicleId: string }
  | {
      vehicle: Pick<Vehicle, 'plate' | 'brand' | 'model' | 'year' | 'vin'>;
    };

type Intake = CustomerInput &
  VehicleInput &
  Pick<WorkOrder, 'receivedAt' | 'mileage' | 'reportedIssue'>;

export type CreatedWorkOrder = WorkOrder & {
  warnings?: { code: 'POSSIBLE_DUPLICATE'; matches: DuplicateMatch[] }[];
};

export const orderPath = (id: string) => `/ordenes/${encodeURIComponent(id)}`;

export function createWorkOrder(body: Intake) {
  return request<CreatedWorkOrder>('/work-orders', { method: 'POST', body });
}

export function getWorkOrder(id: string) {
  return request<WorkOrder>(`/work-orders/${encodeURIComponent(id)}`);
}
