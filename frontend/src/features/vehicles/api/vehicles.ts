import { request } from '../../../shared/api/http';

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

export type VehicleRepair = {
  id: string;
  customerId: string;
  receivedAt: string;
  mileage: number;
};

type VehicleHistory = {
  vehicleId: string;
  workOrders:
    { status: 'unavailable' } | { status: 'available'; items: VehicleRepair[] };
};

const vehiclePath = (id: string) => `/vehicles/${encodeURIComponent(id)}`;

export function listVehicles(query: string) {
  const search = query ? `?${new URLSearchParams({ q: query })}` : '';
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
