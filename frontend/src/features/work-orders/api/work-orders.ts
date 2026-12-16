import { request, requestPdf } from '../../../shared/api/http';
import type { Customer, DuplicateMatch } from '../../customers/api/customers';
import type { Vehicle } from '../../vehicles/api/vehicles';
import type {
  MovementInput,
  StockMovement,
} from '../../products/api/movements';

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
  productId?: string;
  returnedQuantity?: string;
};

export type WorkOrderPaymentMethod = 'CASH' | 'TRANSFER';

export type WorkOrderPaymentInput = {
  operationId: string;
  method: WorkOrderPaymentMethod;
  amount: string;
};

export type WorkOrderPaymentAdjustmentInput = {
  operationId: string;
  type: 'REFUND' | 'CORRECTION';
  amount: string;
  reason: string;
};

export type WorkOrderPayment = WorkOrderPaymentInput & {
  id: string;
  type: 'ADVANCE' | 'PAYMENT';
  createdAt: string;
  netAmount?: string;
};

export type WorkOrderPaymentAdjustment = WorkOrderPaymentAdjustmentInput & {
  id: string;
  paymentId: string;
  createdAt: string;
  createdById: string;
};

export type SettlementPrice = { workOrderItemId: string; unitPrice: string };

export type WorkOrderBilling = {
  workOrderId: string;
  currency: 'ARS';
  canSettle: boolean;
  canRegisterPayment: boolean;
  totalPaid: string;
  balance: string | null;
  credit: string;
  settlement: {
    id: string;
    number: string;
    total: string;
    createdAt: string;
    items: (WorkOrderItemInput & SettlementPrice & { amount: string })[];
  } | null;
  payments: WorkOrderPayment[];
  adjustments?: WorkOrderPaymentAdjustment[];
};

export type WorkOrderReception = {
  estimatedDeliveryAt: string | null;
  fuelLevel: 'EMPTY' | 'QUARTER' | 'HALF' | 'THREE_QUARTERS' | 'FULL' | null;
  damages: string | null;
  belongings: string | null;
};

export type WorkOrderPhoto = {
  id: string;
  contentType: string;
  size: number;
  createdAt: string;
};

import type { Inspection, InspectionSummary } from '../lib/inspection';
export function saveInspection(
  id: string,
  body: Pick<Inspection, 'checks' | 'notes' | 'version'>,
) {
  return request<WorkOrderDetail>(resource(id) + '/inspection', {
    method: 'PUT',
    body,
  });
}
export type WorkOrderDetail = WorkOrder &
  WorkOrderReception & {
    editVersion?: number;
    identityLock?: string | null;
    inspectionPoints?: { key: string; label: string }[];
    inspection?: Inspection | null;
    diagnosis: string | null;
    technicalNotes: string | null;
    diagnosisBy: Person | null;
    diagnosisAt: string | null;
    mechanic: Person | null;
    statusChangedAt: string;
    finishedAt: string | null;
    deliveredAt: string | null;
    cancelledAt: string | null;
    receptionUpdatedAt: string | null;
    photos: WorkOrderPhoto[];
    items: WorkOrderItem[];
    estimate?: { id: string; number: string } | null;
    allowedTransitions: WorkOrderStatus[];
  };

export type WorkOrderCard = Pick<
  WorkOrderDetail,
  | 'id'
  | 'number'
  | 'status'
  | 'statusVersion'
  | 'editVersion'
  | 'statusChangedAt'
  | 'receivedAt'
  | 'reportedIssue'
  | 'mechanic'
  | 'allowedTransitions'
> & {
  estimatedDeliveryAt?: string | null;
  closedAt?: string | null;
  inspectionSummary?: InspectionSummary;
  vehicle: Pick<Vehicle, 'id' | 'plate' | 'brand' | 'model'>;
  customer: Pick<Customer, 'id' | 'name' | 'phone'>;
};

export type OrderEdit = Pick<
  WorkOrder,
  'customerId' | 'vehicleId' | 'mileage' | 'reportedIssue' | 'receivedAt'
> & {
  estimatedDeliveryAt: string | null;
  mechanicId: string | null;
};
export function editWorkOrder(
  id: string,
  body: Partial<OrderEdit> & { version: number; reason: string },
) {
  return request<WorkOrderDetail>(resource(id), { method: 'PATCH', body });
}
type EditEvent = {
  id: string;
  createdAt: string;
  user: Person | null;
  reason: string;
  changes: {
    field: keyof OrderEdit;
    before: string | number | null;
    after: string | number | null;
    beforeLabel: string | null;
    afterLabel: string | null;
  }[];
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

type IntakeFields = Pick<WorkOrder, 'receivedAt' | 'mileage' | 'reportedIssue'>;
export type WorkOrderIntake = CustomerInput &
  VehicleInput &
  IntakeFields & {
    fuelLevel?: WorkOrderReception['fuelLevel'];
  };

export type CreatedWorkOrder = WorkOrder & {
  warnings?: { code: 'POSSIBLE_DUPLICATE'; matches: DuplicateMatch[] }[];
};

export const orderPath = (id: string) => `/ordenes/${encodeURIComponent(id)}`;
const resource = (id: string) => `/work-orders/${encodeURIComponent(id)}`;

export function createWorkOrder(
  body: WorkOrderIntake & { appointmentId?: string },
) {
  return request<CreatedWorkOrder>('/work-orders', { method: 'POST', body });
}

export function getWorkOrder(id: string) {
  return request<WorkOrderDetail>(resource(id));
}

export function getWorkOrderBilling(id: string) {
  return request<WorkOrderBilling>(`${resource(id)}/billing`);
}

export function createWorkOrderSettlement(
  id: string,
  items: SettlementPrice[],
) {
  return request<WorkOrderBilling>(`${resource(id)}/settlement`, {
    method: 'POST',
    body: { items },
  });
}

export function registerWorkOrderPayment(
  id: string,
  body: WorkOrderPaymentInput,
) {
  return request<WorkOrderBilling>(`${resource(id)}/payments`, {
    method: 'POST',
    body,
  });
}

export type OrderSettings = {
  version: number;
  disabled: WorkOrderStatus[];
  points: { key: string; label: string }[];
  counts: Partial<Record<WorkOrderStatus, number>>;
};
export const getOrderSettings = () =>
  request<OrderSettings>('/work-orders/settings');
export const saveOrderSettings = (body: {
  version: number;
  disabled: WorkOrderStatus[];
  labels: string[];
}) => request<OrderSettings>('/work-orders/settings', { method: 'PUT', body });
export type BoardData = {
  page: number;
  disabledStatuses?: WorkOrderStatus[];
  items: WorkOrderCard[];
  truncated: boolean;
  counts: Partial<Record<WorkOrderStatus, number>>;
  total: number;
  indicators: Record<
    'active' | 'approval' | 'unassigned' | 'ready' | 'overdue',
    number
  >;
};
export async function listWorkOrders(query: string) {
  const data = await request<BoardData>(`/work-orders?${query}`);
  return { ...data, updatedAt: new Date() };
}

export async function listMechanics() {
  const people = await request<(Person & { role: 'MECHANIC' | 'OWNER' })[]>(
    '/work-orders/mechanics',
  );
  return people.map(({ id, name, role }) => ({
    id,
    name: role === 'OWNER' ? name + ' · Dueño/Administrador' : name,
  }));
}

export const getWorkOrderHistory = (id: string) =>
  request<(StateChange | EditEvent)[]>(`${resource(id)}/history`);

export function saveWorkOrderReception(
  id: string,
  body: WorkOrderReception & { editVersion?: number },
) {
  return request<WorkOrderDetail>(`${resource(id)}/reception`, {
    method: 'PUT',
    body,
  });
}

export function addWorkOrderPhoto(id: string, photo: File) {
  const body = new FormData();
  body.set('photo', photo);
  return request<WorkOrderPhoto>(`${resource(id)}/photos`, {
    method: 'POST',
    body,
  });
}

export const workOrderPhotoUrl = (id: string, photoId: string) =>
  `/api${resource(id)}/photos/${encodeURIComponent(photoId)}`;

export const getWorkOrderPaymentReceipt = (id: string, paymentId: string) =>
  requestPdf(
    `${resource(id)}/payments/${encodeURIComponent(paymentId)}/receipt`,
  );

export function adjustWorkOrderPayment(
  id: string,
  paymentId: string,
  body: WorkOrderPaymentAdjustmentInput,
) {
  return request<WorkOrderBilling>(
    `${resource(id)}/payments/${encodeURIComponent(paymentId)}/adjustments`,
    { method: 'POST', body },
  );
}

export function saveDiagnosis(
  id: string,
  body: Pick<WorkOrderDetail, 'diagnosis' | 'technicalNotes'>,
) {
  return request<WorkOrderDetail>(`${resource(id)}/diagnosis`, {
    method: 'PUT',
    body,
  });
}

export function assignMechanic(
  id: string,
  mechanicId: string | null,
  editVersion?: number,
) {
  return request<WorkOrderDetail>(`${resource(id)}/mechanic`, {
    method: 'PUT',
    body: { mechanicId, editVersion },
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
  body: (
    | WorkOrderItemInput
    | {
        type: 'PART';
        quantity: string;
        productId: string;
        negativeStockReason?: string;
      }
  ) & { operationId: string },
) {
  return request<WorkOrderItem>(`${resource(id)}/items`, {
    method: 'POST',
    body,
  });
}

export function returnWorkOrderItem(
  id: string,
  itemId: string,
  body: MovementInput & { operationId: string },
) {
  return request<StockMovement>(
    `${resource(id)}/items/${encodeURIComponent(itemId)}/returns`,
    {
      method: 'POST',
      body,
    },
  );
}
