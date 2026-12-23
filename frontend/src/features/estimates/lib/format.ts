import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import type {
  Estimate,
  EstimateDiscount,
  EstimateItemInput,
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
  return [vehicleName(vehicle), vehicle.plate && vehiclePlate(vehicle.plate)]
    .filter(Boolean)
    .join(' · ');
}

type QuotedVehicle = Pick<
  EstimateSummary,
  | 'vehicle'
  | 'vehicleDescription'
  | 'vehiclePlate'
  | 'vehicleBrand'
  | 'vehicleModel'
  | 'vehicleYear'
>;

/** El vehículo cotizado, con o sin ficha; `null` si no se cargó ninguno. */
export function estimateVehicle(estimate: QuotedVehicle) {
  const { vehicle } = estimate;
  const name =
    (vehicle
      ? vehicleName(vehicle)
      : [estimate.vehicleBrand, estimate.vehicleModel]
          .filter(Boolean)
          .join(' ') || estimate.vehicleDescription) || '';
  const year = vehicle?.year ?? estimate.vehicleYear;
  const plate = vehicle?.plate ?? estimate.vehiclePlate;
  if (!name && !year && !plate) return null;
  const known = name || 'Vehículo';
  return {
    name: known,
    year,
    plate: plate || null,
    /** «Fiat Cronos 2020», para los listados. */
    title: [known, year].filter(Boolean).join(' '),
    /** «Fiat Cronos · AB 123 CD», para encabezados y popups. */
    label: [known, plate && vehiclePlate(plate)].filter(Boolean).join(' · '),
  };
}

/** «Descuento (5 %)»; el importe fijo y la falta de descuento van sin aclarar. */
export function discountLabel(
  discount: Pick<EstimateDiscount, 'type' | 'value'> | null,
) {
  if (discount?.type !== 'PERCENT') return undefined;
  const value = String(Number(discount.value)).replace('.', ',');
  return `Descuento (${value} %)`;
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

/** «6 × $ 32.000,00». */
export const itemQuantity = (
  item: Pick<EstimateItemInput, 'quantity' | 'unitPrice'>,
) => item.quantity.replace('.', ',') + ' × ' + pesos(item.unitPrice);

export const estimateRecipient = (estimate: Estimate) =>
  estimate.customer?.name ??
  estimate.contact?.name ??
  estimate.customer?.phone ??
  'Contacto sin nombre';

export const estimatePhone = (estimate: Estimate) =>
  (estimate.customer ?? estimate.contact)?.phone?.trim() ?? '';

/** «PRE-0096 · Versión 2»; un borrador todavía no tiene versión. */
export const estimateReference = (
  estimate: Pick<Estimate, 'number' | 'version'>,
) =>
  estimate.number +
  (estimate.version === null ? '' : ' · Versión ' + estimate.version);
