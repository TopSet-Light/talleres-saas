import { request } from '../../../shared/api/http';
import type { WorkOrderStatus } from '../../work-orders/api/work-orders';

export type Vehicle = {
  id: string;
  customerId: string;
  plate: string | null;
  brand: string | null;
  model: string | null;
  year: number | null;
  vin: string | null;
  mileage: number | null;
  active: boolean;
};

export type VehicleChanges = Pick<
  Vehicle,
  'plate' | 'brand' | 'model' | 'year' | 'vin' | 'mileage'
>;

// HIS-02 · OT del vehículo, también las de titulares anteriores.
export type VehicleRepair = {
  id: string;
  number: string;
  status: WorkOrderStatus;
  customerId: string;
  receivedAt: string;
  inspectionSummary?: import('../../work-orders/lib/inspection').InspectionSummary;
  mileage: number;
};

type VehicleHistory = {
  vehicleId: string;
  workOrders:
    { status: 'unavailable' } | { status: 'available'; items: VehicleRepair[] };
};

export type VehicleOwnershipPeriod = {
  id: string;
  customerId: string;
  startedAt: string;
  endedAt: string | null;
};

export type VehiclePhoto = {
  id: string;
  contentType: string;
  size: number;
  createdAt: string;
};

type VehicleNotes = { notes: string | null };

const vehiclePath = (id: string) => `/vehicles/${encodeURIComponent(id)}`;

export function searchActiveVehicles(query: string) {
  const params = new URLSearchParams({ page: '1', status: 'active' });
  if (query) params.set('q', query);
  return request<{ items: Vehicle[]; hasNext: boolean }>('/vehicles?' + params);
}

export function listVehicles(query: string, byModel = false) {
  const search = query
    ? `?${new URLSearchParams({ q: query, ...(byModel ? { byModel: 'true' } : {}) })}`
    : '';
  return request<Vehicle[]>(`/vehicles${search}`);
}

export function getVehicle(id: string) {
  return request<Vehicle>(vehiclePath(id));
}

export function getVehicleHistory(id: string) {
  return request<VehicleHistory>(`${vehiclePath(id)}/history`);
}

export function createVehicle(body: VehicleChanges & { customerId: string }) {
  return request<Vehicle>('/vehicles', { method: 'POST', body });
}

export function updateVehicle(id: string, body: VehicleChanges) {
  return request<Vehicle>(vehiclePath(id), { method: 'PATCH', body });
}

export function archiveVehicle(id: string) {
  return request<Vehicle>(`${vehiclePath(id)}/archive`, { method: 'PATCH' });
}

export function getVehicleNotes(id: string) {
  return request<VehicleNotes>(`${vehiclePath(id)}/notes`);
}

export function updateVehicleNotes(id: string, notes: string | null) {
  return request<VehicleNotes>(`${vehiclePath(id)}/notes`, {
    method: 'PUT',
    body: { notes },
  });
}

export function getVehicleOwnership(id: string) {
  return request<VehicleOwnershipPeriod[]>(`${vehiclePath(id)}/ownership`);
}

export function changeVehicleOwner(id: string, customerId: string) {
  return request<{ customerId: string }>(`${vehiclePath(id)}/ownership`, {
    method: 'PUT',
    body: { customerId },
  });
}

export function listVehiclePhotos(id: string) {
  return request<VehiclePhoto[]>(`${vehiclePath(id)}/photos`);
}

export function addVehiclePhoto(id: string, photo: File) {
  const body = new FormData();
  body.append('photo', photo);
  return request<VehiclePhoto>(`${vehiclePath(id)}/photos`, {
    method: 'POST',
    body,
  });
}

export function vehiclePhotoUrl(id: string, photoId: string) {
  return `/api${vehiclePath(id)}/photos/${encodeURIComponent(photoId)}`;
}

export function deleteVehicle(id: string) {
  return request<void>('/vehicles/' + encodeURIComponent(id), {
    method: 'DELETE',
  });
}
