import type { Prisma } from '@prisma/client';

export const vehicleProfile = {
  id: true,
  customerId: true,
  plate: true,
  brand: true,
  model: true,
  year: true,
  vin: true,
  mileage: true,
  active: true,
} satisfies Prisma.VehicleSelect;
