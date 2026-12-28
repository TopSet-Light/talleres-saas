import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma, PurchaseReading } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import type { Access } from '../auth/access';
import { R2VehiclePhotoStorage } from '../files/r2-vehicle-photo-storage.service';
import { normalizePhoto, straighten } from './invoice-image';
import {
  InvoiceReaderService,
  MAX_READING_NEURONS,
  ReaderUnavailableError,
} from './invoice-reader.service';
import { InvalidReadingError, parseInvoice } from './invoice-reading';
import { PurchasesService } from './purchases.service';

export const MAX_PHOTO_BYTES = 2_900_000;
/** La foto se vuelve a codificar antes de guardarla y puede pesar más que la recibida. */
const MAX_STORED_BYTES = 10_000_000;
/** Lecturas por taller y por día. */
const WORKSHOP_DAILY_READINGS = 10;
/** Cloudflare regala 10.000 neurons por día a toda la cuenta; se deja margen. */
const DAILY_NEURONS = 9_000;
/** Pasado este plazo la lectura se cortó, por ejemplo por un reinicio de la API. */
const STALE_MS = 4 * 60_000;
const DAY_MS = 86_400_000;
const PHOTO_DAYS = 90;
const FAILED_PHOTO_DAYS = 7;
const CLEANUP_INTERVAL_MS = 60 * 60_000;
const CLEANUP_BATCH = 50;

type Failure = 'UNREADABLE' | 'CREDIT_NOTE' | 'UNAVAILABLE';
type Tx = Prisma.TransactionClient;

const inDays = (days: number) => new Date(Date.now() + days * DAY_MS);
/** El día se cuenta en UTC, igual que el cupo de Cloudflare: 00:00 UTC son las 21:00 en Argentina. */
const RENEWAL = 'El cupo se renueva todos los días a las 21:00.';
const startOfDay = () => new Date(new Date().toISOString().slice(0, 10));
const isStale = ({ status, startedAt }: PurchaseReading) =>
  status === 'PROCESSING' && startedAt.getTime() < Date.now() - STALE_MS;

function view(reading: PurchaseReading) {
  const stale = isStale(reading);
  return {
    id: reading.id,
    status: stale ? ('FAILED' as const) : reading.status,
    failure: stale ? 'UNAVAILABLE' : reading.failure,
    purchaseId: reading.purchaseId,
    createdAt: reading.createdAt,
  };
}

function notFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'PURCHASE_READING_NOT_FOUND',
    message: 'No se encontró la lectura.',
  });
}

function unavailable() {
  return new ServiceUnavailableException({
    statusCode: 503,
    code: 'READING_UNAVAILABLE',
    message: 'La lectura de fotos no está disponible en este momento.',
  });
}

const limitReached = (message: string) =>
  new HttpException({ statusCode: 429, code: 'READING_LIMIT', message }, 429);

/** Lee la foto de una factura en segundo plano y deja una carga para revisar. */
@Injectable()
export class PurchaseReadingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PurchaseReadingsService.name);
  private readonly running = new Set<Promise<void>>();
  private readonly shutdown = new AbortController();
  private cleanupTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: R2VehiclePhotoStorage,
    private readonly reader: InvoiceReaderService,
    private readonly purchases: PurchasesService,
  ) {}

  onModuleInit() {
    this.cleanupTimer = setInterval(
      () => this.track(this.removeExpiredPhotos()),
      CLEANUP_INTERVAL_MS,
    ).unref();
  }

  async onModuleDestroy() {
    clearInterval(this.cleanupTimer);
    this.shutdown.abort();
    await Promise.all(this.running);
  }

  /** Sin el bucket no hay dónde guardar la foto: no se gasta una lectura. */
  private assertConfigured() {
    if (!this.reader.isConfigured || !this.storage.isConfigured)
      throw unavailable();
  }

  async start(access: Access, content?: Buffer) {
    this.assertConfigured();
    const photo =
      content && content.length <= MAX_PHOTO_BYTES
        ? await normalizePhoto(content)
        : null;
    if (!photo) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'No pudimos abrir la foto. Elegí una imagen JPG, PNG o WebP.',
        fields: { photo: 'Elegí una foto JPG, PNG o WebP.' },
      });
    }
    const { workshopId, userId } = access;
    const id = randomUUID();
    const photoHash = createHash('sha256').update(content!).digest('hex');
    const reading = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      await this.assertNotRepeated(tx, workshopId, photoHash);
      await this.reserve(tx, workshopId);
      return tx.purchaseReading.create({
        data: {
          id,
          workshopId,
          createdById: userId,
          objectKey: `workshops/${workshopId}/purchases/${id}.jpg`,
          photoHash,
          photoExpiresAt: inDays(FAILED_PHOTO_DAYS),
          neurons: MAX_READING_NEURONS,
        },
      });
    });
    try {
      await this.storage.save(reading.objectKey!, photo, 'image/jpeg');
    } catch {
      await this.fail(reading, 'UNAVAILABLE', 0);
      throw unavailable();
    }
    this.track(this.process(access, reading, photo));
    return view(reading);
  }

  /** Vuelve a leer la misma foto. Cuenta como otra lectura. */
  async retry(access: Access, id: string) {
    this.assertConfigured();
    const photo = await this.photo(access, id);
    const reading = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      await this.reserve(tx, access.workshopId);
      const current = await tx.purchaseReading.findFirstOrThrow({
        where: { id, workshopId: access.workshopId },
      });
      // Dos toques seguidos en «Reintentar» leen una sola vez.
      if (current.status !== 'FAILED' && !isStale(current)) return null;
      const today = current.startedAt >= startOfDay();
      return tx.purchaseReading.update({
        where: { id },
        data: {
          status: 'PROCESSING',
          failure: null,
          startedAt: new Date(),
          attempts: today ? current.attempts + 1 : 1,
          neurons: MAX_READING_NEURONS + (today ? current.neurons : 0),
        },
      });
    });
    if (!reading) return this.get(access, id);
    this.track(this.process(access, reading, photo));
    return view(reading);
  }

  async get({ workshopId }: Access, id: string) {
    const reading = await this.prisma.purchaseReading.findFirst({
      where: { id, workshopId },
    });
    if (!reading) throw notFound();
    return view(reading);
  }

  /** Las que todavía se leen o fallaron hace poco. Las listas ya son una carga para revisar. */
  async pending({ workshopId }: Access) {
    const readings = await this.prisma.purchaseReading.findMany({
      where: {
        workshopId,
        status: { in: ['PROCESSING', 'FAILED'] },
        startedAt: { gte: new Date(Date.now() - DAY_MS) },
      },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: 20,
    });
    return readings.map(view);
  }

  async photo({ workshopId }: Access, id: string) {
    const reading = await this.prisma.purchaseReading.findFirst({
      where: { id, workshopId, status: { not: 'DISCARDED' } },
      select: { objectKey: true },
    });
    if (!reading?.objectKey) throw notFound();
    let content: Buffer | null;
    try {
      content = await this.storage.readUpTo(
        reading.objectKey,
        MAX_STORED_BYTES,
      );
    } catch {
      throw unavailable();
    }
    if (!content) throw notFound();
    return content;
  }

  /** La persona sigue a mano o saca otra foto. Una lectura en curso se ignora al terminar. */
  async discard({ workshopId }: Access, id: string) {
    const { count } = await this.prisma.purchaseReading.updateMany({
      where: { id, workshopId, status: { in: ['PROCESSING', 'FAILED'] } },
      data: { status: 'DISCARDED', failure: null, photoExpiresAt: new Date() },
    });
    if (!count) await this.get({ workshopId } as Access, id);
    this.track(this.removeExpiredPhotos());
  }

  /** Borra las fotos vencidas o descartadas. Si falla el bucket, quedan para la próxima vuelta. */
  async removeExpiredPhotos() {
    try {
      const expired = await this.prisma.purchaseReading.findMany({
        where: {
          objectKey: { not: null },
          photoExpiresAt: { lte: new Date() },
        },
        select: { id: true, objectKey: true },
        orderBy: { photoExpiresAt: 'asc' },
        take: CLEANUP_BATCH,
      });
      for (const { id, objectKey } of expired) {
        await this.storage.remove(objectKey!);
        await this.prisma.purchaseReading.update({
          where: { id },
          data: { objectKey: null },
        });
      }
    } catch {
      this.logger.warn('No se pudieron borrar las fotos vencidas.');
    }
  }

  private track(work: Promise<void>) {
    this.running.add(work);
    void work.finally(() => this.running.delete(work));
  }

  /** Evita que dos pedidos a la vez usen el mismo lugar del cupo o lean la misma foto. */
  private lock(tx: Tx) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('lectura_compra'))`;
  }

  /** La misma foto no se lee otra vez, salvo que su carga se haya borrado o anulado. */
  private async assertNotRepeated(
    tx: Tx,
    workshopId: string,
    photoHash: string,
  ) {
    const existing = await tx.purchaseReading.findFirst({
      where: {
        workshopId,
        photoHash,
        OR: [
          { status: 'READY', purchase: { status: { not: 'VOIDED' } } },
          {
            status: 'PROCESSING',
            startedAt: { gte: new Date(Date.now() - STALE_MS) },
          },
        ],
      },
      select: {
        id: true,
        purchaseId: true,
        purchase: { select: { status: true } },
      },
    });
    if (!existing) return;
    const messages = {
      DRAFT: 'Esta foto ya se leyó. Su carga está para revisar.',
      CONFIRMED: 'Los productos de esta foto ya se cargaron.',
    };
    const status = existing.purchase?.status;
    throw new ConflictException({
      statusCode: 409,
      code: 'PHOTO_REPEATED',
      message:
        status && status !== 'VOIDED'
          ? messages[status]
          : 'Esta foto ya se está leyendo.',
      readingId: existing.id,
      purchaseId: existing.purchaseId,
    });
  }

  /** Aparta el cupo antes de leer. Requiere el bloqueo. */
  private async reserve(tx: Tx, workshopId: string) {
    const today = { startedAt: { gte: startOfDay() } };
    const own = await tx.purchaseReading.aggregate({
      where: { workshopId, ...today },
      _sum: { attempts: true },
    });
    if ((own._sum.attempts ?? 0) >= WORKSHOP_DAILY_READINGS)
      throw limitReached(
        `Tu taller ya usó las ${WORKSHOP_DAILY_READINGS} lecturas del día. ${RENEWAL}`,
      );
    const all = await tx.purchaseReading.aggregate({
      where: today,
      _sum: { neurons: true },
    });
    if ((all._sum.neurons ?? 0) + MAX_READING_NEURONS > DAILY_NEURONS)
      throw limitReached(
        `Se alcanzó el límite de lecturas del día. ${RENEWAL}`,
      );
  }

  private async process(
    access: Access,
    reading: PurchaseReading,
    photo: Buffer,
  ) {
    // Lo que ya se había gastado en intentos anteriores de hoy.
    const previous = reading.neurons - MAX_READING_NEURONS;
    let spent = MAX_READING_NEURONS;
    try {
      const answer = await this.reader.read(
        await straighten(photo),
        this.shutdown.signal,
      );
      spent = answer.neurons;
      const { workshopId } = access;
      const settings = await this.prisma.workshopSettings.findUnique({
        where: { workshopId },
        select: { taxId: true },
      });
      const invoice = parseInvoice(answer.content, {
        ownTaxId: settings?.taxId ?? null,
      });
      await this.purchases.createFromInvoice(
        access,
        invoice,
        async (tx, id) => {
          const { count } = await tx.purchaseReading.updateMany({
            where: this.current(reading),
            data: {
              status: 'READY',
              purchaseId: id,
              neurons: previous + spent,
              photoExpiresAt: inDays(PHOTO_DAYS),
            },
          });
          return count === 1;
        },
      );
      // Se descartó mientras se leía: igual cuenta lo que gastó de verdad.
      await this.settle(reading, previous + spent);
    } catch (error) {
      if (
        !(error instanceof InvalidReadingError) &&
        !(error instanceof ReaderUnavailableError)
      )
        this.logger.error('Falló la lectura de una factura.');
      await this.fail(
        reading,
        error instanceof InvalidReadingError ? error.failure : 'UNAVAILABLE',
        previous + spent,
      );
    }
  }

  /** Solo este intento: uno descartado o reemplazado por otro no pisa el resultado nuevo. */
  private current({ id, startedAt }: PurchaseReading) {
    return { id, startedAt, status: 'PROCESSING' as const };
  }

  private async settle({ id, startedAt }: PurchaseReading, neurons: number) {
    await this.prisma.purchaseReading.updateMany({
      where: { id, startedAt },
      data: { neurons },
    });
  }

  private async fail(
    reading: PurchaseReading,
    failure: Failure,
    neurons: number,
  ) {
    try {
      await this.settle(reading, neurons);
      await this.prisma.purchaseReading.updateMany({
        where: this.current(reading),
        data: { status: 'FAILED', failure },
      });
    } catch {
      // Sin base, la lectura vence sola y se informa como no disponible.
      this.logger.warn('No se pudo registrar la falla de una lectura.');
    }
  }
}
