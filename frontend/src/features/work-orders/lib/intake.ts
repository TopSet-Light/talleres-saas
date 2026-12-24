import type { CustomerSummary } from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { listVehicles, type Vehicle } from '../../vehicles/api/vehicles';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
export type IntakeCustomer = Pick<CustomerSummary, 'id' | 'name' | 'phone'> &
  Partial<Pick<CustomerSummary, 'active'>>;
export type IntakeVehicle = Pick<Vehicle, 'id' | 'plate' | 'brand' | 'model'> &
  Partial<Pick<Vehicle, 'vin' | 'mileage' | 'customerId'>>;

export const customerLabel = (customer: IntakeCustomer) =>
  `${customerName(customer)} · ${customer.phone}${customer.active === false ? ' · Archivado' : ''}`;
export const vehicleLabel = (vehicle: IntakeVehicle) =>
  `${vehicleName(vehicle)} · ${vehiclePlate(vehicle.plate)}`;

export async function listActiveVehicles(query: string) {
  return (await listVehicles(query, true)).filter(({ active }) => active);
}
