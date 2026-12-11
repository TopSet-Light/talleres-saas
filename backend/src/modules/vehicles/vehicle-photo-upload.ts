import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  VEHICLE_PHOTO_MAX_BYTES,
  VEHICLE_PHOTO_MAX_KB,
} from './vehicle-photos.service';

/** Multer rechaza al alcanzar su límite. El servicio admite el máximo inclusive. */
export const photoUploadOptions = {
  limits: { fileSize: VEHICLE_PHOTO_MAX_BYTES + 1, files: 1, fields: 0 },
};

/** Respuesta 413 con el mismo formato de error por campo que el resto de la API. */
@Catch(PayloadTooLargeException)
export class PhotoSizeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({
        statusCode: 413,
        code: 'FILE_TOO_LARGE',
        message: `La foto puede pesar hasta ${VEHICLE_PHOTO_MAX_KB} KB.`,
        fields: {
          photo: `Elegí una foto JPEG, PNG o WebP de hasta ${VEHICLE_PHOTO_MAX_KB} KB.`,
        },
      });
  }
}
