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

export type WorkOrderStatus = WorkOrder['status'];
type Person = { id: string; name: string };

export type WorkOrderItemInput = {
  type: 'SERVICE' | 'PART';
  description: string;
  code: string | null;
  quantity: string;
};

export type WorkOrderItem = WorkOrderItemInput & {
  id: string;
  voidedAt: string | null;
  voidReason: string | null;
  loadedBy: Person | null;
};

export type WorkOrderDetail = WorkOrder & {
  diagnosis: string | null;
  technicalNotes: string | null;
  diagnosisBy: Person | null;
  diagnosisAt: string | null;
  mechanic: Person | null;
  statusChangedAt: string;
  finishedAt: string | null;
  deliveredAt: string | null;
  items: WorkOrderItem[];
  allowedTransitions: WorkOrderStatus[];
};

export type WorkOrderCard = Pick<
  WorkOrderDetail,
  | 'id'
  | 'number'
  | 'status'
  | 'statusVersion'
  | 'statusChangedAt'
  | 'receivedAt'
  | 'reportedIssue'
  | 'mechanic'
  | 'allowedTransitions'
> & {
  vehicle: Pick<Vehicle, 'id' | 'plate' | 'brand' | 'model'>;
  customer: Pick<Customer, 'id' | 'name' | 'phone'>;
};

type StateChange = {
  id: string;
  fromStatus: WorkOrderStatus | null;
  toStatus: WorkOrderStatus;
  note: string | null;
  createdAt: string;
  user: Person | null;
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
const resource = (id: string) => `/work-orders/${encodeURIComponent(id)}`;

export function createWorkOrder(body: Intake) {
  return request<CreatedWorkOrder>('/work-orders', { method: 'POST', body });
}

export function getWorkOrder(id: string) {
  return request<WorkOrderDetail>(resource(id));
}

export function listWorkOrders(query: string) {
  return request<{ items: WorkOrderCard[]; truncated: boolean }>(
    `/work-orders?${query}`,
  );
}

export const listMechanics = () => request<Person[]>('/work-orders/mechanics');

export const getWorkOrderHistory = (id: string) =>
  request<StateChange[]>(`${resource(id)}/history`);

export function saveDiagnosis(
  id: string,
  body: Pick<WorkOrderDetail, 'diagnosis' | 'technicalNotes'>,
) {
  return request<WorkOrderDetail>(`${resource(id)}/diagnosis`, {
    method: 'PUT',
    body,
  });
}

export function assignMechanic(id: string, mechanicId: string | null) {
  return request<WorkOrderDetail>(`${resource(id)}/mechanic`, {
    method: 'PUT',
    body: { mechanicId },
  });
}

export function changeWorkOrderStatus(
  order: Pick<WorkOrder, 'id' | 'status' | 'statusVersion'>,
  status: WorkOrderStatus,
  note: string | null,
) {
  return request<WorkOrderDetail>(`${resource(order.id)}/status`, {
    method: 'POST',
    body: {
      status,
      note,
      expectedStatus: order.status,
      expectedStatusVersion: order.statusVersion,
    },
  });
}

export function addWorkOrderItem(
  id: string,
  body: WorkOrderItemInput & { operationId: string },
) {
  return request<WorkOrderItem>(`${resource(id)}/items`, {
    method: 'POST',
    body,
  });
}
