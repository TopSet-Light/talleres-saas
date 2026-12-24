import {
  ArgumentsHost,
  Catch,
  Controller,
  Delete,
  ExceptionFilter,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  PayloadTooLargeException,
  Post,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import {
  MAX_PHOTO_BYTES,
  PurchaseReadingsService,
} from './purchase-readings.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Catch(PayloadTooLargeException)
class PhotoSizeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost) {
    const message = 'La foto pesa demasiado. Probá con una más chica.';
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({
        statusCode: 413,
        code: 'FILE_TOO_LARGE',
        message,
        fields: { photo: message },
      });
  }
}

/** TS-76 · Productos a cargar desde la foto de la factura. */
@Controller('purchases/readings')
@UseGuards(AccessGuard)
@RequirePermission('inventory.receive')
export class PurchaseReadingsController {
  constructor(private readonly readings: PurchaseReadingsService) {}

  @Post()
  @HttpCode(202)
  @UseFilters(PhotoSizeFilter)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0 },
    }),
  )
  start(
    @CurrentAccess() access: Access,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.readings.start(access, file?.buffer);
  }

  @Get()
  pending(@CurrentAccess() access: Access) {
    return this.readings.pending(access);
  }

  @Get(':id')
  get(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.readings.get(access, id);
  }

  @Get(':id/photo')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'")
  async photo(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return new StreamableFile(await this.readings.photo(access, id), {
      type: 'image/jpeg',
      disposition: 'inline',
    });
  }

  @Post(':id/retry')
  @HttpCode(202)
  retry(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.readings.retry(access, id);
  }

  @Delete(':id')
  @HttpCode(204)
  discard(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.readings.discard(access, id);
  }
}
