import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import type { CreateCustomerDto, UpdateCustomerDto } from './dto';

const profile = {
  id: true,
  type: true,
  name: true,
  phone: true,
  taxId: true,
  email: true,
  address: true,
  notes: true,
  active: true,
  createdAt: true,
} satisfies Prisma.CustomerSelect;

const summary = {
  id: true,
  type: true,
  name: true,
  phone: true,
  taxId: true,
  active: true,
} satisfies Prisma.CustomerSelect;

type CustomerSummary = Prisma.CustomerGetPayload<{ select: typeof summary }>;

function customerNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'CUSTOMER_NOT_FOUND',
    message: 'No se encontró el cliente.',
  });
}

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  create(access: Access, dto: CreateCustomerDto) {
    return this.prisma.customer.create({
      data: { ...dto, workshopId: access.workshopId },
      select: profile,
    });
  }

  list({ workshopId }: Access, query?: string) {
    if (!query) {
      return this.prisma.customer.findMany({
        where: { workshopId },
        select: summary,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
    }

    // Escapar los comodines de LIKE para buscar el texto literalmente.
    const namePattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    const digits = /^[+\d ().-]+$/.test(query) ? query.replace(/\D/g, '') : '';
    const numberPattern = `%${digits}%`;
    // También encuentra teléfonos y documentos guardados con formato en registros previos.
    const numberFilter = digits
      ? Prisma.sql`OR regexp_replace(phone, '[^0-9]', '', 'g') LIKE ${numberPattern}
                   OR regexp_replace(dni_cuit, '[^0-9]', '', 'g') LIKE ${numberPattern}`
      : Prisma.empty;

    return this.prisma.$queryRaw<CustomerSummary[]>`
      SELECT id, type, name, phone, dni_cuit AS "taxId", active
      FROM cliente
      WHERE taller_id = ${workshopId}::uuid
        AND (name ILIKE ${namePattern} ${numberFilter})
      ORDER BY name ASC, id ASC
    `;
  }

  async get({ workshopId }: Access, id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { workshopId_id: { workshopId, id } },
      select: profile,
    });
    if (!customer) throw customerNotFound();
    return customer;
  }

  async update({ workshopId }: Access, id: string, dto: UpdateCustomerDto) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Revisá los datos ingresados.',
        fields: { body: 'Enviá al menos un campo para editar.' },
      });
    }
    try {
      return await this.prisma.customer.update({
        where: { workshopId_id: { workshopId, id } },
        data: dto,
        select: profile,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw customerNotFound();
      }
      throw error;
    }
  }

  async listVehicles({ workshopId }: Access, id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { workshopId_id: { workshopId, id } },
      select: {
        vehicles: {
          select: {
            id: true,
            customerId: true,
            plate: true,
            brand: true,
            model: true,
            year: true,
            vin: true,
            mileage: true,
            active: true,
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!customer) throw customerNotFound();
    return customer.vehicles;
  }
}
