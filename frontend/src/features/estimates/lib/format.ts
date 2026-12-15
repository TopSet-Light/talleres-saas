import { vehicleName } from '../../vehicles/lib/format';
import type {
  EstimateItemType,
  EstimateSummary,
  EstimateStatus,
  EstimateVehicle,
} from '../api/estimates';

export const estimateStatuses: Record<EstimateStatus, string> = {
  DRAFT: 'Borrador',
  SENT: 'Enviado',
  ACCEPTED: 'Aceptado',
  REJECTED: 'Rechazado',
};

export const estimateItemTypes: Record<EstimateItemType, string> = {
  PART: 'Repuesto',
  LABOR: 'Mano de obra',
  OTHER: 'Concepto libre',
};

export const dateOnly = (date: string) => date.split('-').reverse().join('/');

const argentinaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const localDate = (date = new Date()) => argentinaDate.format(date);

export function vehicleLabel(vehicle: EstimateVehicle) {
  return [vehicleName(vehicle), vehicle.plate].filter(Boolean).join(' · ');
}

export function estimateVehicle(
  estimate: Pick<
    EstimateSummary,
    | 'vehicle'
    | 'vehicleDescription'
    | 'vehiclePlate'
    | 'vehicleBrand'
    | 'vehicleModel'
    | 'vehicleYear'
  >,
) {
  const vehicle = estimate.vehicle;
  const name = vehicle
    ? vehicleName(vehicle)
    : [estimate.vehicleBrand, estimate.vehicleModel]
        .filter(Boolean)
        .join(' ') || estimate.vehicleDescription;
  const description = [name, vehicle?.year ?? estimate.vehicleYear]
    .filter(Boolean)
    .join(' ');
  return (
    [description, vehicle?.plate ?? estimate.vehiclePlate]
      .filter(Boolean)
      .join(' · ') || null
  );
}

export const decimalInput = (value: string) => value.trim().replace(',', '.');

export function scaledDecimal(value: string, scale: number) {
  const [whole, fraction = ''] = value.split('.');
  return (
    BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, '0'))
  );
}

const arsInteger = new Intl.NumberFormat('es-AR');

export function pesos(value: string | bigint) {
  const cents = typeof value === 'bigint' ? value : scaledDecimal(value, 2);
  const amount = cents % 100n;
  return (
    '$ ' +
    arsInteger.format(cents / 100n) +
    ',' +
    String(amount).padStart(2, '0')
  );
}
