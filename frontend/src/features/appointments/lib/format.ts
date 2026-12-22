import { vehicleName } from '../../vehicles/lib/format';
import type { Appointment } from '../api/appointments';

/** Cliente vinculado, contacto provisorio o, en último caso, el teléfono. */
export function appointmentName(item: Appointment, empty = 'Sin cliente') {
  return (
    item.customer?.name ||
    item.customer?.phone ||
    item.contactName ||
    item.contactPhone ||
    empty
  );
}

/** Patente del vehículo vinculado o la que se cargó con el contacto. */
export function appointmentPlate(item: Appointment) {
  return item.vehicle ? item.vehicle.plate : item.vehiclePlate;
}

/** Marca y modelo, sin la patente (va aparte, en su recuadro). */
export function appointmentVehicle(item: Appointment, empty = 'Sin vehículo') {
  if (item.vehicle) return vehicleName(item.vehicle);
  const described = [item.vehicleBrand, item.vehicleModel]
    .filter(Boolean)
    .join(' ');
  return described || item.vehicleDescription || empty;
}
