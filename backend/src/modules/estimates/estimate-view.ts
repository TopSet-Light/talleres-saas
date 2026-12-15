import { ConflictException, NotFoundException } from '@nestjs/common';
import type {
  DiscountType,
  EstimateItemType,
  EstimateStatus,
  Prisma,
} from '@prisma/client';

export const person = {
  select: { userId: true, user: { select: { name: true } } },
} as const;

export const toPerson = (
  member: { userId: string; user: { name: string } } | null,
) => (member ? { id: member.userId, name: member.user.name } : null);

/** Fecha sin hora (columna DATE) como «AAAA-MM-DD». */
export const toDateOnly = (date: Date) => date.toISOString().slice(0, 10);

export const itemSelect = {
  id: true,
  type: true,
  description: true,
  code: true,
  quantity: true,
  unitPrice: true,
  amount: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.EstimateItemSelect;

export const estimateVehicleFields = {
  vehicleDescription: true,
  vehicleBrand: true,
  vehicleModel: true,
  vehicleYear: true,
  vehiclePlate: true,
} as const;

export function freeVehicleName(
  estimate: Prisma.EstimateGetPayload<{ select: typeof estimateVehicleFields }>,
) {
  const name =
    [estimate.vehicleBrand, estimate.vehicleModel].filter(Boolean).join(' ') ||
    estimate.vehicleDescription;
  return [name, estimate.vehicleYear].filter(Boolean).join(' ') || null;
}

const workOrderLink = { id: true, number: true, status: true } as const;

/** Ficha del presupuesto: mismos campos al crear, consultar y modificar. */
export const estimateDetails = {
  id: true,
  number: true,
  status: true,
  customer: { select: { id: true, name: true, phone: true, email: true } },
  contactName: true,
  contactPhone: true,
  contactEmail: true,
  vehicle: {
    select: { id: true, plate: true, brand: true, model: true, year: true },
  },
  ...estimateVehicleFields,
  validUntil: true,
  terms: true,
  notes: true,
  discountType: true,
  discountValue: true,
  subtotal: true,
  discountAmount: true,
  total: true,
  createdAt: true,
  updatedAt: true,
  sentAt: true,
  createdBy: person,
  sentBy: person,
  // TS-42 · Decisión y vínculos con órdenes de trabajo.
  acceptedVersion: true,
  acceptedAt: true,
  acceptedBy: person,
  rejectedAt: true,
  rejectedBy: person,
  rejectionReason: true,
  sourceWorkOrder: { select: workOrderLink },
  workOrder: { select: workOrderLink },
  convertedAt: true,
  convertedBy: person,
  items: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: itemSelect },
  versions: {
    orderBy: { version: 'desc' },
    take: 1,
    select: { version: true },
  },
} satisfies Prisma.EstimateSelect;

type EstimateRecord = Prisma.EstimateGetPayload<{
  select: typeof estimateDetails;
}>;
type ItemRecord = Prisma.EstimateItemGetPayload<{ select: typeof itemSelect }>;

/** Importes y cantidades como texto decimal exacto. */
export function toItem(item: ItemRecord) {
  return {
    ...item,
    quantity: item.quantity.toFixed(),
    unitPrice: item.unitPrice.toFixed(2),
    amount: item.amount.toFixed(2),
  };
}

export function toDetail(estimate: EstimateRecord) {
  const {
    contactName,
    contactPhone,
    contactEmail,
    discountType,
    discountValue,
    createdBy,
    sentBy,
    acceptedBy,
    rejectedBy,
    convertedBy,
    versions,
    items,
    ...rest
  } = estimate;
  return {
    ...rest,
    contact: contactName
      ? { name: contactName, phone: contactPhone, email: contactEmail }
      : null,
    validUntil: toDateOnly(estimate.validUntil),
    discount:
      discountType && discountValue
        ? { type: discountType, value: discountValue.toFixed(2) }
        : null,
    subtotal: estimate.subtotal.toFixed(2),
    discountAmount: estimate.discountAmount.toFixed(2),
    total: estimate.total.toFixed(2),
    createdBy: toPerson(createdBy),
    sentBy: toPerson(sentBy),
    acceptedBy: toPerson(acceptedBy),
    rejectedBy: toPerson(rejectedBy),
    convertedBy: toPerson(convertedBy),
    // Número de la copia emitida vigente; null mientras es Borrador.
    version: versions[0]?.version ?? null,
    items: items.map(toItem),
  };
}

/**
 * Contenido del PDF comercial. En Borrador se arma con los datos actuales; al marcarlo como
 * Enviado se guarda tal cual en `version_presupuesto` y el PDF lo lee de ahí.
 */
export interface EstimateContent {
  number: string;
  status: EstimateStatus;
  version: number | null;
  issuedAt: string | null;
  validUntil: string;
  workshop: {
    name: string;
    taxId: string | null;
    address: string | null;
    locality: string | null;
    phone: string | null;
    email: string | null;
    footer: string | null;
  };
  recipient: {
    name: string;
    phone: string | null;
    email: string | null;
    taxId: string | null;
  };
  vehicle: string | null;
  vehiclePlate?: string | null;
  // Las primeras copias emitidas todavía no guardaban los IDs de las referencias.
  customerId?: string | null;
  vehicleId?: string | null;
  items: {
    type: EstimateItemType;
    description: string;
    code: string | null;
    quantity: string;
    unitPrice: string;
    amount: string;
  }[];
  subtotal: string;
  discount: { type: DiscountType; value: string; amount: string } | null;
  total: string;
  terms: string | null;
  notes: string | null;
}

export const estimateNotFound = () =>
  new NotFoundException({
    statusCode: 404,
    code: 'ESTIMATE_NOT_FOUND',
    message: 'No se encontró el presupuesto.',
  });

export const notEditable = () =>
  new ConflictException({
    statusCode: 409,
    code: 'ESTIMATE_NOT_EDITABLE',
    message: 'Solo se puede modificar un presupuesto en Borrador.',
  });

export const estimateVersionNotFound = () =>
  new NotFoundException({
    statusCode: 404,
    code: 'ESTIMATE_VERSION_NOT_FOUND',
    message: 'No se encontró la versión del presupuesto.',
  });
