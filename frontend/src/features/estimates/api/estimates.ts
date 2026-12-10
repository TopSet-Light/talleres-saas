import { request, requestPdf } from '../../../shared/api/http';
import type {
  CreatedWorkOrder,
  WorkOrderIntake,
  WorkOrderStatus,
} from '../../work-orders/api/work-orders';

export type EstimateStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED';
export type EstimateItemType = 'PART' | 'LABOR' | 'OTHER';
export type EstimateDiscount = { type: 'PERCENT' | 'AMOUNT'; value: string };
export type EstimateContact = {
  name: string;
  phone: string | null;
  email: string | null;
};
export type EstimateCustomer = {
  id: string;
  name: string | null;
  phone: string;
};
export type EstimateVehicle = {
  id: string;
  plate: string | null;
  brand: string | null;
  model: string | null;
};
export type EstimateItemInput = {
  type: EstimateItemType;
  description: string;
  code: string | null;
  quantity: string;
  unitPrice: string;
};
type EstimateItem = EstimateItemInput & { id: string; amount: string };
type EstimateHeader = {
  customerId?: string;
  contact?: EstimateContact;
  vehicleId?: string;
  vehicleDescription?: string;
  validUntil?: string;
  terms?: string | null;
  notes?: string | null;
};

export type EstimateSummary = {
  id: string;
  number: string;
  status: EstimateStatus;
  customer: EstimateCustomer | null;
  contactName: string | null;
  vehicle: EstimateVehicle | null;
  vehicleDescription: string | null;
  total: string;
  validUntil: string;
  sentAt: string | null;
  updatedAt: string;
};

export type Estimate = Omit<EstimateSummary, 'contactName' | 'customer'> & {
  customer: (EstimateCustomer & { email: string | null }) | null;
  contact: EstimateContact | null;
  vehicle: (EstimateVehicle & { year: number | null }) | null;
  terms: string | null;
  notes: string | null;
  discount: EstimateDiscount | null;
  subtotal: string;
  discountAmount: string;
  items: EstimateItem[];
  version: number | null;
  acceptedAt: string | null;
  acceptedVersion: number | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  convertedAt: string | null;
  workOrder: { id: string; number: string; status: WorkOrderStatus } | null;
  sourceWorkOrder: { id: string; number: string } | null;
};

export type EstimateUpdate = EstimateHeader & {
  validUntil: string;
  discount: EstimateDiscount | null;
};

const base = '/estimates';
const estimatePath = (id: string) => base + '/' + encodeURIComponent(id);
const itemsPath = (id: string) => estimatePath(id) + '/items';
const itemPath = (id: string, itemId: string) =>
  itemsPath(id) + '/' + encodeURIComponent(itemId);

export function listEstimates(filters: string) {
  return request<{ items: EstimateSummary[]; truncated: boolean }>(
    base + '?' + filters,
  );
}

export function getEstimate(id: string) {
  return request<Estimate>(estimatePath(id));
}

export function createEstimate(body: EstimateHeader) {
  return request<Estimate>(base, { method: 'POST', body });
}

export function updateEstimate(id: string, body: EstimateUpdate) {
  return request<Estimate>(estimatePath(id), { method: 'PUT', body });
}

export function addEstimateItem(id: string, body: EstimateItemInput) {
  return request<Estimate>(itemsPath(id), { method: 'POST', body });
}

export function updateEstimateItem(
  id: string,
  itemId: string,
  body: EstimateItemInput,
) {
  return request<Estimate>(itemPath(id, itemId), { method: 'PUT', body });
}

export function removeEstimateItem(id: string, itemId: string) {
  return request<Estimate>(itemPath(id, itemId), { method: 'DELETE' });
}

export function sendEstimate(id: string) {
  return request<Estimate>(estimatePath(id) + '/send', { method: 'POST' });
}

export function getEstimatePdf(id: string) {
  return requestPdf(estimatePath(id) + '/pdf');
}

export function acceptEstimate(id: string, version: number) {
  return request<Estimate>(estimatePath(id) + '/accept', {
    method: 'POST',
    body: { version },
  });
}

export function rejectEstimate(id: string, reason?: string) {
  return request<Estimate>(estimatePath(id) + '/reject', {
    method: 'POST',
    body: reason ? { reason } : {},
  });
}

export function convertEstimate(id: string, body: WorkOrderIntake) {
  return request<CreatedWorkOrder>(estimatePath(id) + '/work-order', {
    method: 'POST',
    body,
  });
}

export function createEstimateFromOrder(workOrderId: string) {
  return request<Estimate>(base + '/from-work-order', {
    method: 'POST',
    body: { workOrderId },
  });
}
