import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Readable } from 'node:stream';
import { APP_CONFIG, AppConfig } from '../../config/app-config';

const storageOptions = () => ({ abortSignal: AbortSignal.timeout(10_000) });

/** Bucket privado de fotos: vehículos, órdenes y facturas de compra (`workshops/<taller>/purchases/`). */
@Injectable()
export class R2VehiclePhotoStorage {
  private readonly client?: S3Client;
  private readonly bucket?: string;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const r2 = config.vehiclePhotosR2;
    if (!r2) return;
    this.bucket = r2.bucket;
    this.client = new S3Client({
      endpoint: `https://${r2.accountId}.r2.cloudflarestorage.com`,
      region: 'auto',
      forcePathStyle: true,
      credentials: {
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  get isConfigured() {
    return Boolean(this.client && this.bucket);
  }

  assertConfigured() {
    this.connection();
  }

  private connection() {
    if (!this.client || !this.bucket) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'PHOTO_STORAGE_NOT_CONFIGURED',
        message: 'El almacenamiento de fotos todavía no está configurado.',
      });
    }
    return { client: this.client, bucket: this.bucket };
  }

  async save(key: string, content: Buffer, contentType: string) {
    const { client, bucket } = this.connection();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: content,
        ContentType: contentType,
      }),
      storageOptions(),
    );
  }

  read(key: string, size: number) {
    return this.download(key, (length) => length === size);
  }

  /** Para archivos cuyo tamaño exacto no se guardó. `null` si el objeto no existe. */
  async readUpTo(key: string, maxBytes: number) {
    try {
      return await this.download(key, (length) => length <= maxBytes);
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  private async download(key: string, accepts: (length: number) => boolean) {
    const { client, bucket } = this.connection();
    const { Body, ContentLength: size } = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      storageOptions(),
    );
    if (!(Body instanceof Readable) || size === undefined || !accepts(size)) {
      if (Body instanceof Readable) Body.destroy();
      throw new Error('Respuesta de almacenamiento inválida');
    }

    // El tamaño ya se validó. Acotá también la lectura del cuerpo.
    const abortSignal = AbortSignal.timeout(10_000);
    const cancel = () => Body.destroy(new Error('Tiempo de lectura agotado'));
    abortSignal.addEventListener('abort', cancel, { once: true });
    try {
      const chunks: Buffer[] = [];
      let received = 0;
      for await (const chunk of Body as AsyncIterable<Buffer>) {
        received += chunk.length;
        if (received > size) throw new Error('Tamaño de archivo inválido');
        chunks.push(chunk);
      }
      if (received !== size) throw new Error('Archivo incompleto');
      return Buffer.concat(chunks, size);
    } finally {
      abortSignal.removeEventListener('abort', cancel);
    }
  }

  async remove(key: string) {
    const { client, bucket } = this.connection();
    await client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: key }),
      storageOptions(),
    );
  }
}
