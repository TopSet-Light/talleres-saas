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
  year?: number | null;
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
  vehicleBrand?: string;
  vehicleModel?: string;
  vehicleYear?: number;
  vehiclePlate?: string;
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
  vehicleBrand: string | null;
  vehicleModel: string | null;
  vehicleYear: number | null;
  vehiclePlate: string | null;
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
  return request<{
    items: EstimateSummary[];
    truncated: boolean;
    page: number;
    total: number;
  }>(base + '?' + filters);
}

export function getEstimate(id: string) {
  return request<Estimate>(estimatePath(id));
}

export function createEstimate(body: EstimateHeader) {
  return request<Estimate>(base, { method: 'POST', body });
}

export function deleteEstimate(id: string) {
  return request<void>(estimatePath(id), { method: 'DELETE' });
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

export function createEstimateFromOrder(workOrderId: string, notes?: string) {
  return request<Estimate>(base + '/from-work-order', {
    method: 'POST',
    body: { workOrderId, notes },
  });
}

type EstimateVersionAuthor = { id: string; name: string } | null;

export type EstimateVersionSummary = {
  version: number;
  issuedAt: string;
  issuedBy: EstimateVersionAuthor;
  acceptedAt: string | null;
};

export type EstimateVersionDetail = {
  content: {
    number: string;
    version: number;
    issuedAt: string;
    validUntil: string;
    recipient: EstimateContact;
    vehicle: string | null;
    vehiclePlate?: string | null;
    items: (EstimateItemInput & { amount: string })[];
    subtotal: string;
    discount: (EstimateDiscount & { amount: string }) | null;
    total: string;
    terms: string | null;
    notes: string | null;
  };
  issuedBy: EstimateVersionAuthor;
  acceptedAt: string | null;
};

const versionsPath = (id: string) => estimatePath(id) + '/versions';
const versionPath = (id: string, version: number) =>
  versionsPath(id) + '/' + version;

export function listEstimateVersions(id: string) {
  return request<{
    items: EstimateVersionSummary[];
    acceptedVersion: number | null;
  }>(versionsPath(id));
}

export function getEstimateVersion(id: string, version: number) {
  return request<EstimateVersionDetail>(versionPath(id, version));
}

export function getEstimateVersionPdf(id: string, version: number) {
  return requestPdf(versionPath(id, version) + '/pdf');
}

export function reviseEstimate(
  id: string,
  body: EstimateUpdate & { version: number; items: EstimateItemInput[] },
) {
  return request<Estimate>(versionsPath(id), { method: 'POST', body });
}
