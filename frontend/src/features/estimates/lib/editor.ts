import type {
  Estimate,
  EstimateContact,
  EstimateCustomer,
  EstimateDiscount,
  EstimateItemInput,
  EstimateVehicle,
} from '../api/estimates';
import { decimalInput, scaledDecimal } from './format';

export const MAX_ESTIMATE_ITEMS = 200;
const MAX_SUBTOTAL = 99999999999999n;
const quantityPattern = /^\d{1,9}(?:\.\d{1,3})?$/;
const moneyPattern = /^\d{1,12}(?:\.\d{1,2})?$/;

export type DraftHeader = {
  recipient: 'contact' | 'customer';
  contact: EstimateContact;
  customer?: EstimateCustomer;
  vehicleMode: 'text' | 'registered';
  vehicle?: EstimateVehicle;
  vehicleDescription: string;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleYear: string;
  vehiclePlate: string;
  validUntil: string;
  terms?: string;
  notes: string;
  discountType: '' | EstimateDiscount['type'];
  discountValue: string;
};

export type DraftItem = {
  key: string;
  id?: string;
  input: EstimateItemInput;
  dirty: boolean;
};

export function initialHeader(estimate?: Estimate): DraftHeader {
  return {
    recipient: estimate?.customer ? 'customer' : 'contact',
    contact: estimate?.contact ?? { name: '', phone: null, email: null },
    customer: estimate?.customer ?? undefined,
    vehicleMode:
      estimate?.vehicle ||
      (estimate?.customer &&
        !estimate.vehicleDescription &&
        !estimate.vehicleBrand &&
        !estimate.vehicleModel &&
        !estimate.vehicleYear &&
        !estimate.vehiclePlate)
        ? 'registered'
        : 'text',
    vehicle: estimate?.vehicle ?? undefined,
    vehicleDescription: estimate?.vehicleDescription ?? '',
    vehicleBrand: estimate?.vehicleBrand ?? '',
    vehicleModel: estimate?.vehicleModel ?? '',
    vehicleYear: estimate?.vehicleYear?.toString() ?? '',
    vehiclePlate: estimate?.vehiclePlate ?? '',
    validUntil: estimate?.validUntil ?? '',
    terms: estimate ? (estimate.terms ?? '') : undefined,
    notes: estimate?.notes ?? '',
    discountType: estimate?.discount?.type ?? '',
    discountValue: estimate?.discount?.value ?? '',
  };
}

export function initialItems(estimate?: Estimate): DraftItem[] {
  return (
    estimate?.items.map(
      ({ id, type, description, code, quantity, unitPrice }) => ({
        id,
        key: id,
        input: { type, description, code, quantity, unitPrice },
        dirty: false,
      }),
    ) ?? []
  );
}

export function estimateHeaderBody(form: DraftHeader) {
  const { contact } = form;
  return {
    ...(form.recipient === 'customer'
      ? { customerId: form.customer?.id }
      : {
          contact: {
            name: contact.name.trim(),
            phone: contact.phone?.trim() || null,
            email: contact.email?.trim() || null,
          },
        }),
    ...(form.vehicleMode === 'registered'
      ? { vehicleId: form.vehicle?.id }
      : {
          vehicleDescription: form.vehicleDescription.trim() || undefined,
          vehicleBrand: form.vehicleBrand.trim() || undefined,
          vehicleModel: form.vehicleModel.trim() || undefined,
          vehicleYear: form.vehicleYear ? Number(form.vehicleYear) : undefined,
          vehiclePlate: form.vehiclePlate.trim() || undefined,
        }),
    validUntil: form.validUntil || undefined,
    terms: form.terms === undefined ? undefined : form.terms.trim() || null,
    notes: form.notes.trim() || null,
  };
}

export function itemErrors(input: EstimateItemInput) {
  const errors: Record<string, string> = {};
  if (!input.description.trim()) errors.description = 'Ingresá la descripción.';
  if (
    !quantityPattern.test(input.quantity) ||
    scaledDecimal(input.quantity, 3) <= 0n
  ) {
    errors.quantity =
      'Ingresá una cantidad mayor a cero con hasta 3 decimales.';
  }
  if (!moneyPattern.test(input.unitPrice)) {
    errors.unitPrice = 'Ingresá un precio en pesos con hasta 2 decimales.';
  }
  if (
    !errors.quantity &&
    !errors.unitPrice &&
    itemAmount(input) > MAX_SUBTOTAL
  ) {
    errors.unitPrice = 'El importe supera el máximo permitido.';
  }
  return errors;
}

export function cleanItem(input: EstimateItemInput): EstimateItemInput {
  return {
    ...input,
    description: input.description.trim(),
    code: input.code?.trim() || null,
    quantity: decimalInput(input.quantity),
    unitPrice: decimalInput(input.unitPrice).replace(/\.$/, ''),
  };
}

export function itemAmount(input: EstimateItemInput) {
  return (
    (scaledDecimal(input.quantity, 3) * scaledDecimal(input.unitPrice, 2) +
      500n) /
    1000n
  );
}

export function estimateTotals(items: DraftItem[], form: DraftHeader) {
  const subtotal = items.reduce(
    (total, { input }) => total + itemAmount(input),
    0n,
  );
  return discountTotals(subtotal, form);
}

export type DiscountDraft = Pick<DraftHeader, 'discountType' | 'discountValue'>;
export function discountTotals(subtotal: bigint, form: DiscountDraft) {
  const value = decimalInput(form.discountValue);
  let discount: EstimateDiscount | null = null;
  let discountAmount = 0n;
  let error = '';
  if (form.discountType) {
    if (!moneyPattern.test(value)) {
      error = 'Ingresá un descuento con hasta 2 decimales.';
    } else {
      const units = scaledDecimal(value, 2);
      if (form.discountType === 'PERCENT' && units > 10000n) {
        error = 'El porcentaje admite hasta 100.';
      } else if (form.discountType === 'AMOUNT' && units > subtotal) {
        error = 'El descuento no puede superar el subtotal.';
      } else {
        discount = { type: form.discountType, value };
        discountAmount =
          form.discountType === 'AMOUNT'
            ? units
            : (subtotal * units + 5000n) / 10000n;
      }
    }
  }
  return {
    subtotal,
    discount,
    discountAmount,
    total: subtotal - discountAmount,
    error,
    subtotalError:
      subtotal > MAX_SUBTOTAL ? 'El subtotal supera el máximo permitido.' : '',
  };
}
