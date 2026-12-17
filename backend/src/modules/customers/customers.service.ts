import {
  handleDeleteError,
  readRecordPage,
  recordStatus,
} from '../../common/record-page';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { vehicleProfile } from '../vehicles/vehicle-profile';
import type {
  CreateCustomerDto,
  ListCustomersDto,
  UpdateCustomerDto,
} from './dto';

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
type CustomerProfile = Prisma.CustomerGetPayload<{ select: typeof profile }>;
type DuplicateMatch = Pick<CustomerProfile, 'id' | 'name' | 'active'> & {
  matchedFields: ('phone' | 'taxId' | 'email')[];
};

export const CUSTOMER_HISTORY_READERS = Symbol('CUSTOMER_HISTORY_READERS');
/** Devuelve `null` cuando el rol no puede leer esa categoría. */
export type CustomerHistoryReader = (
  access: Access,
  customerId: string,
) => Promise<readonly object[] | null>;
export type CustomerHistoryReaders = Partial<
  Record<'workOrders' | 'estimates' | 'payments', CustomerHistoryReader>
>;

async function readHistory(
  reader: CustomerHistoryReader | undefined,
  access: Access,
  customerId: string,
) {
  if (!reader) return { status: 'unavailable' } as const;
  const items = await reader(access, customerId);
  if (!items) return { status: 'restricted' } as const;
  return { status: 'available', items } as const;
}

// Búsqueda sin distinguir tildes ni mayúsculas: «sofia» encuentra «Sofía».
const ACCENTED = 'áàäâãéèëêíìïîóòöôõúùüûñç';
const PLAIN = 'aaaaaeeeeiiiiooooouuuunc';
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');

function customerSearchFilter(
  workshopId: string,
  query: string,
  active?: boolean,
) {
  // Escapar los comodines de LIKE para buscar el texto literalmente.
  const namePattern = `%${fold(query).replace(/[\\%_]/g, '\\$&')}%`;
  const digits = /^[+\d ().-]+$/.test(query) ? query.replace(/\D/g, '') : '';
  const numberPattern = `%${digits}%`;
  // También encuentra teléfonos y documentos guardados con formato en registros previos.
  const numberFilter = digits
    ? Prisma.sql`OR regexp_replace(phone, '[^0-9]', '', 'g') LIKE ${numberPattern}
                 OR regexp_replace(dni_cuit, '[^0-9]', '', 'g') LIKE ${numberPattern}`
    : Prisma.empty;
  return Prisma.sql`
    taller_id = ${workshopId}::uuid
    ${active === undefined ? Prisma.empty : Prisma.sql`AND active = ${active}`}
    AND (translate(lower(name), ${ACCENTED}, ${PLAIN}) LIKE ${namePattern} ${numberFilter})
  `;
}

function customerNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'CUSTOMER_NOT_FOUND',
    message: 'No se encontró el cliente.',
  });
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(CUSTOMER_HISTORY_READERS)
    private readonly historyReaders: CustomerHistoryReaders = {},
  ) {}

  create(
    { workshopId }: Access,
    dto: CreateCustomerDto,
    tx?: Prisma.TransactionClient,
  ) {
    return this.saveWithDuplicateWarnings(
      workshopId,
      (tx) =>
        tx.customer.create({
          data: { ...dto, workshopId },
          select: profile,
        }),
      tx,
    );
  }

  /** `limit` acota el resultado para la búsqueda global (HIS-01); sin él, lista todo. */
  list(
    { workshopId }: Access,
    query?: string,
    limit?: number,
    { skip, active }: { skip?: number; active?: boolean } = {},
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (!query) {
      return db.customer.findMany({
        where: { workshopId, active },
        skip,
        select: summary,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: limit,
      });
    }

    return db.$queryRaw<CustomerSummary[]>`
      SELECT id, type, name, phone, dni_cuit AS "taxId", active
      FROM cliente
      WHERE ${customerSearchFilter(workshopId, query, active)}
      ORDER BY name ASC, id ASC
      ${limit ? Prisma.sql`LIMIT ${limit}` : Prisma.empty}
      ${skip ? Prisma.sql`OFFSET ${skip}` : Prisma.empty}
    `;
  }

  listPage(access: Access, dto: ListCustomersDto) {
    const active = recordStatus(dto.status);
    const { q } = dto;
    return readRecordPage(
      this.prisma,
      dto,
      async (db) => {
        if (!q)
          return db.customer.count({
            where: { workshopId: access.workshopId, active },
          });
        const [result] = await db.$queryRaw<{ total: number }[]>`
          SELECT COUNT(*)::integer AS total FROM cliente
          WHERE ${customerSearchFilter(access.workshopId, q, active)}
        `;
        return result.total;
      },
      (db, skip, take) => this.list(access, q, take, { skip, active }, db),
    );
  }

  async get(
    { workshopId }: Access,
    id: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const customer = await db.customer.findUnique({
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
    return this.saveWithDuplicateWarnings(workshopId, (tx) =>
      this.updateProfile(tx, workshopId, id, dto),
    );
  }

  async remove({ workshopId }: Access, id: string) {
    try {
      await this.prisma.customer.delete({
        where: { workshopId_id: { workshopId, id } },
        select: { id: true },
      });
    } catch (error) {
      handleDeleteError(error, customerNotFound);
    }
  }

  archive({ workshopId }: Access, id: string) {
    return this.updateProfile(this.prisma, workshopId, id, { active: false });
  }

  async getHistory(access: Access, id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { workshopId_id: { workshopId: access.workshopId, id } },
      select: { id: true },
    });
    if (!customer) throw customerNotFound();
    const { workOrders, estimates, payments } = this.historyReaders;
    const [orderHistory, estimateHistory, paymentHistory] = await Promise.all([
      readHistory(workOrders, access, customer.id),
      readHistory(estimates, access, customer.id),
      readHistory(payments, access, customer.id),
    ]);
    return {
      customerId: customer.id,
      workOrders: orderHistory,
      estimates: estimateHistory,
      payments: paymentHistory,
    };
  }

  private async updateProfile(
    db: Prisma.TransactionClient,
    workshopId: string,
    id: string,
    data: UpdateCustomerDto,
  ) {
    try {
      return await db.customer.update({
        where: { workshopId_id: { workshopId, id } },
        data,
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

  private saveWithDuplicateWarnings(
    workshopId: string,
    save: (tx: Prisma.TransactionClient) => Promise<CustomerProfile>,
    transaction?: Prisma.TransactionClient,
  ) {
    const saveAndCheck = async (tx: Prisma.TransactionClient) => {
      // Serializa altas y ediciones del taller. La segunda escritura concurrente
      // compara contra lo que la primera ya guardó.
      await tx.$queryRaw`
          SELECT id FROM taller WHERE id = ${workshopId}::uuid FOR NO KEY UPDATE
        `;
      const customer = await save(tx);
      const matches = await this.findDuplicates(tx, workshopId, customer);
      if (!matches.length) return customer;
      return {
        ...customer,
        warnings: [{ code: 'POSSIBLE_DUPLICATE', matches }],
      };
    };
    if (transaction) return saveAndCheck(transaction);
    return this.prisma.$transaction(saveAndCheck, {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    });
  }

  private findDuplicates(
    tx: Prisma.TransactionClient,
    workshopId: string,
    { id, phone, taxId, email }: CustomerProfile,
  ) {
    const phoneDigits = phone.replace(/\D/g, '');
    const taxIdDigits = taxId?.replace(/[.\s-]/g, '') ?? '';
    const normalizedEmail = email?.trim().toLowerCase() ?? '';
    return tx.$queryRaw<DuplicateMatch[]>`
      SELECT id, name, active, "matchedFields"
      FROM (
        SELECT id, name, active, array_remove(ARRAY[
          CASE WHEN regexp_replace(phone, '[^0-9]', '', 'g') = NULLIF(${phoneDigits}, '')
            THEN 'phone' END,
          CASE WHEN regexp_replace(dni_cuit, '[.[:space:]-]', '', 'g') = NULLIF(${taxIdDigits}, '')
            THEN 'taxId' END,
          CASE WHEN lower(btrim(email)) = NULLIF(${normalizedEmail}, '')
            THEN 'email' END
        ], NULL) AS "matchedFields"
        FROM cliente
        WHERE taller_id = ${workshopId}::uuid AND id <> ${id}::uuid
      ) AS candidates
      WHERE cardinality("matchedFields") > 0
      ORDER BY name ASC, id ASC
    `;
  }

  async listVehicles({ workshopId }: Access, id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { workshopId_id: { workshopId, id } },
      select: {
        vehicles: {
          select: vehicleProfile,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!customer) throw customerNotFound();
    return customer.vehicles;
  }
}
