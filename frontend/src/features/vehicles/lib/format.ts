import type { Vehicle } from '../api/vehicles';

const kilometers = new Intl.NumberFormat('es-AR');

export function vehicleName(vehicle: Pick<Vehicle, 'brand' | 'model'>) {
  return [vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'Vehículo';
}

export function vehiclePlate(plate: Vehicle['plate']) {
  if (!plate) return 'Sin patente';
  return plate
    .replace(/^([A-Z]{2})(\d{3})([A-Z]{2})$/, '$1 $2 $3')
    .replace(/^([A-Z]{3})(\d{3})$/, '$1 $2');
}

export function vehicleMileage(mileage: Vehicle['mileage']) {
  return mileage === null
    ? 'Sin kilometraje'
    : `${kilometers.format(mileage)} km`;
}
