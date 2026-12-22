import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Appointment, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import type {
  AvailabilityDto,
  CreateAppointmentDto,
  LinkRecordsDto,
  RangeDto,
  ScheduleDto,
  SlotDto,
  WindowDto,
} from './dto';
import { clock, freeRanges, minutes, sortedWindows } from './availability';

type Tx = Prisma.TransactionClient;
type Change =
  | { action: 'EDITED' | 'CANCELLED'; reason: string }
  | { action: 'RESCHEDULED'; slot: SlotDto }
  | { action: 'NO_SHOW' };
const include = {
  customer: { select: { id: true, name: true, phone: true } },
  vehicle: { select: { id: true, plate: true, brand: true, model: true } },
} as const;
function snapshot(row: Appointment) {
  return {
    date: row.date.toISOString().slice(0, 10),
    start: clock(row.startMinute),
    end: clock(row.endMinute),
    reason: row.reason,
    status: row.status,
    workOrderId: row.workOrderId,
    customerId: row.customerId,
    vehicleId: row.vehicleId,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    vehicleDescription:
      [
        [row.vehicleBrand, row.vehicleModel].filter(Boolean).join(' '),
        row.vehiclePlate,
      ]
        .filter(Boolean)
        .join(' · ') || row.vehicleDescription,
    vehicleBrand: row.vehicleBrand,
    vehicleModel: row.vehicleModel,
    vehiclePlate: row.vehiclePlate,
  };
}

function view(row: Prisma.AppointmentGetPayload<{ include: typeof include }>) {
  return {
    id: row.id,
    ...snapshot(row),
    customer: row.customer,
    vehicle: row.vehicle,
  };
}

function conflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, code, message });
}

@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  // También funciona antes de la primera configuración. Tras esperar el bloqueo,
  // READ COMMITTED lee el cupo y los turnos confirmados por el escritor anterior.
  private write<T>(workshopId: string, run: (tx: Tx) => Promise<T>) {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM taller WHERE id=${workshopId}::uuid FOR NO KEY UPDATE`;
        return run(tx);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async schedule({ workshopId }: Access, tx: Tx = this.prisma) {
    const row = await tx.appointmentSchedule.findUnique({
      where: { workshopId },
    });
    return {
      capacity: row?.capacity ?? 1,
      windows: (row?.windows ?? []) as unknown as WindowDto[],
    };
  }
  configure({ workshopId }: Access, dto: ScheduleDto) {
    const data = {
      capacity: dto.capacity,
      windows: sortedWindows(dto.windows),
    };
    return this.write(workshopId, (tx) =>
      tx.appointmentSchedule.upsert({
        where: { workshopId },
        create: { workshopId, ...data },
        update: data,
        select: { capacity: true, windows: true },
      }),
    );
  }

  async list({ workshopId }: Access, { from, to }: RangeDto) {
    const start = new Date(from),
      end = new Date(to);
    if (from > to || end.getTime() - start.getTime() > 30 * 86400000)
      throw new BadRequestException('Consultá de 1 a 31 días.');
    const rows = await this.prisma.appointment.findMany({
      where: { workshopId, date: { gte: start, lte: end } },
      orderBy: [{ date: 'asc' }, { startMinute: 'asc' }, { id: 'asc' }],
      include,
    });
    return rows.map(view);
  }

  async detail({ workshopId }: Access, id: string) {
    const row = await this.prisma.appointment.findUnique({
      where: { workshopId_id: { workshopId, id } },
      include: {
        ...include,
        history: {
          orderBy: { id: 'asc' },
          select: {
            action: true,
            createdAt: true,
            userId: true,
            actor: { select: { user: { select: { name: true } } } },
            snapshot: true,
            cancellationReason: true,
          },
        },
      },
    });
    if (!row) throw new NotFoundException('Turno inexistente.');
    const { name, settings } = await this.prisma.workshop.findUniqueOrThrow({
      where: { id: workshopId },
      select: {
        name: true,
        settings: { select: { address: true, locality: true } },
      },
    });
    return {
      ...view(row),
      workshop: {
        name,
        address: settings?.address ?? null,
        locality: settings?.locality ?? null,
      },
      history: row.history.map(({ actor, ...event }) => ({
        ...event,
        userName: actor.user.name,
      })),
    };
  }

  // Los cambios de agenda y el ingreso deben leer el estado después de esperar
  // al operador que está confirmando o cancelando el mismo turno.
  async lockAppointment(
    tx: Tx,
    workshopId: string,
    id: string,
    operation: 'intake' | 'change',
  ) {
    await tx.$queryRaw`SELECT id FROM turno WHERE taller_id = ${workshopId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    return this.scheduled(tx, workshopId, id, operation === 'intake');
  }

  private async scheduled(
    tx: Tx,
    workshopId: string,
    id: string,
    allowRetry = false,
  ) {
    const row = await tx.appointment.findUnique({
      where: { workshopId_id: { workshopId, id } },
    });
    if (!row) throw new NotFoundException('Turno inexistente.');
    if (
      row.status !== 'SCHEDULED' &&
      !(allowRetry && row.status === 'RECEIVED')
    )
      throw conflict('APPOINTMENT_CLOSED', 'El turno ya está cerrado.');
    return row;
  }

  async availability(
    access: Access,
    query: AvailabilityDto,
    tx: Tx = this.prisma,
  ) {
    const { workshopId } = access;
    if (query.excludeId) await this.scheduled(tx, workshopId, query.excludeId);
    const date = new Date(query.date);
    const { capacity, windows } = await this.schedule(access, tx);
    const today = windows.filter((w) => w.weekday === (date.getUTCDay() || 7));
    const rows = await tx.appointment.findMany({
      where: {
        workshopId,
        date,
        status: { in: ['SCHEDULED', 'RECEIVED'] },
        id: query.excludeId ? { not: query.excludeId } : undefined,
      },
      select: { startMinute: true, endMinute: true },
    });
    return freeRanges(today, capacity, rows, query.duration);
  }

  async validateRecords(
    tx: Tx,
    access: Access,
    customerId?: string | null,
    vehicleId?: string | null,
  ) {
    if (vehicleId) {
      const [vehicle] = await tx.$queryRaw<{ customerId: string }[]>`
        SELECT v.cliente_id AS "customerId" FROM vehiculo v
        JOIN cliente c ON c.taller_id=v.taller_id AND c.id=v.cliente_id
        WHERE v.taller_id=${access.workshopId}::uuid AND v.id=${vehicleId}::uuid
        AND v.active AND c.active FOR SHARE OF c,v`;
      if (
        !vehicle ||
        (customerId && vehicle.customerId !== customerId.toLowerCase())
      )
        throw new BadRequestException(
          'Elegí un cliente activo y uno de sus vehículos activos.',
        );
      return { customerId: vehicle.customerId, vehicleId };
    }
    if (customerId) {
      const customers = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM cliente WHERE taller_id=${access.workshopId}::uuid
        AND id=${customerId}::uuid AND active FOR SHARE`;
      if (!customers.length)
        throw new BadRequestException('Elegí un cliente activo del taller.');
    }
    return { customerId: customerId ?? null, vehicleId: null };
  }

  link(access: Access, id: string, dto: LinkRecordsDto) {
    const { workshopId } = access;
    return this.write(workshopId, async (tx) => {
      const current = await this.lockAppointment(tx, workshopId, id, 'change');
      if (!dto.customerId && !dto.vehicleId)
        throw new BadRequestException('Elegí un cliente o vehículo.');
      if (
        (current.customerId &&
          dto.customerId &&
          current.customerId !== dto.customerId.toLowerCase()) ||
        (current.vehicleId &&
          dto.vehicleId &&
          current.vehicleId !== dto.vehicleId.toLowerCase())
      ) {
        throw conflict(
          'RECORDS_CHANGED',
          'El turno ya tiene otra ficha vinculada. Volvé a consultar el detalle.',
        );
      }
      const records = await this.validateRecords(
        tx,
        access,
        current.customerId ?? dto.customerId,
        current.vehicleId ?? dto.vehicleId,
      );
      if (
        current.customerId === records.customerId?.toLowerCase() &&
        current.vehicleId === (records.vehicleId?.toLowerCase() ?? null)
      ) {
        return view(
          await tx.appointment.findUniqueOrThrow({
            where: { workshopId_id: { workshopId, id } },
            include,
          }),
        );
      }
      const row = await tx.appointment.update({
        where: { workshopId_id: { workshopId, id } },
        data: records,
        include,
      });
      return this.record(tx, access, row, 'LINKED');
    });
  }

  private async reserve(
    tx: Tx,
    access: Access,
    slot: SlotDto,
    excludeId?: string,
  ) {
    const startMinute = minutes(slot.start),
      endMinute = startMinute + slot.duration;
    const ranges = await this.availability(
      access,
      { date: slot.date, duration: slot.duration, excludeId },
      tx,
    );
    if (
      !ranges.some(
        (r) => minutes(r.start) <= startMinute && minutes(r.end) >= endMinute,
      )
    )
      throw conflict('SLOT_UNAVAILABLE', 'El horario no está disponible.');
    return { date: new Date(slot.date), startMinute, endMinute };
  }

  private async record(
    tx: Tx,
    access: Access,
    row: Parameters<typeof view>[0],
    action: Change['action'] | 'CREATED' | 'RECEIVED' | 'LINKED',
    cancellationReason?: string,
  ) {
    await tx.appointmentEvent.create({
      data: {
        workshopId: access.workshopId,
        userId: access.userId,
        appointmentId: row.id,
        action,
        snapshot: snapshot(row),
        cancellationReason,
      },
    });
    return view(row);
  }
  async receive(
    tx: Tx,
    access: Access,
    id: string,
    workOrderId: string,
    customerId: string,
    vehicleId: string,
  ) {
    const row = await tx.appointment.update({
      where: {
        workshopId_id: { workshopId: access.workshopId, id },
        status: 'SCHEDULED',
      },
      data: { status: 'RECEIVED', workOrderId, customerId, vehicleId },
      include,
    });
    await this.record(tx, access, row, 'RECEIVED');
  }

  create(access: Access, dto: CreateAppointmentDto) {
    return this.write(access.workshopId, async (tx) => {
      const { contactName, contactPhone, vehicleDescription, reason } = dto;
      const records = await this.validateRecords(
        tx,
        access,
        dto.customerId,
        dto.vehicleId,
      );
      const slot = await this.reserve(tx, access, dto);
      const row = await tx.appointment.create({
        data: {
          workshopId: access.workshopId,
          ...records,
          contactName,
          contactPhone,
          vehicleDescription,
          vehicleBrand: dto.vehicleBrand,
          vehicleModel: dto.vehicleModel,
          vehiclePlate: dto.vehiclePlate?.replace(/[ -]/g, '').toUpperCase(),
          reason,
          ...slot,
        },
        include,
      });
      return this.record(tx, access, row, 'CREATED');
    });
  }
  change(access: Access, id: string, change: Change) {
    const { workshopId } = access;
    return this.write(workshopId, async (tx) => {
      const current = await this.lockAppointment(tx, workshopId, id, 'change');
      let data: Prisma.AppointmentUpdateInput;
      switch (change.action) {
        case 'RESCHEDULED':
          await this.validateRecords(
            tx,
            access,
            current.customerId,
            current.vehicleId,
          );
          data = await this.reserve(tx, access, change.slot, id);
          break;
        case 'EDITED':
          data = { reason: change.reason };
          break;
        case 'CANCELLED':
          data = { status: 'CANCELLED' };
          break;
        case 'NO_SHOW': {
          // Fecha civil en Argentina (UTC-3), independiente de la zona del servidor.
          const end =
            current.date.getTime() + (current.endMinute + 180) * 60000;
          if (Date.now() < end)
            throw conflict('TOO_EARLY', 'Esperá hasta que termine el turno.');
          data = { status: 'NO_SHOW' };
          break;
        }
      }
      const row = await tx.appointment.update({
        where: { workshopId_id: { workshopId, id } },
        data,
        include,
      });
      return this.record(
        tx,
        access,
        row,
        change.action,
        change.action === 'CANCELLED' ? change.reason : undefined,
      );
    });
  }
}
