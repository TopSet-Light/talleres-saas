import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  PayloadTooLargeException,
  Post,
  Put,
  Query,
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
  ChangeVehicleOwnerDto,
  CreateVehicleDto,
  ListVehiclesDto,
  UpdateVehicleDto,
  UpdateVehicleNotesDto,
} from './dto';
import {
  VEHICLE_PHOTO_MAX_BYTES,
  VehiclePhotosService,
} from './vehicle-photos.service';
import { VehiclesService } from './vehicles.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Catch(PayloadTooLargeException)
class PhotoSizeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({
        statusCode: 413,
        code: 'FILE_TOO_LARGE',
        message: 'La foto puede pesar hasta 2 MB.',
        fields: { photo: 'Elegí una foto JPEG, PNG o WebP de hasta 2 MB.' },
      });
  }
}

@Controller('vehicles')
@UseGuards(AccessGuard)
@RequirePermission('customers.read')
export class VehiclesController {
  constructor(
    private readonly vehicles: VehiclesService,
    private readonly photos: VehiclePhotosService,
  ) {}

  @Post()
  @RequirePermission('customers.write')
  create(@CurrentAccess() access: Access, @Body() dto: CreateVehicleDto) {
    return this.vehicles.create(access, dto);
  }

  @Get()
  list(@CurrentAccess() access: Access, @Query() query: ListVehiclesDto) {
    return this.vehicles.list(access, query.q);
  }

  @Get(':id')
  get(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.vehicles.get(access, id);
  }

  @Patch(':id')
  @RequirePermission('customers.write')
  update(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateVehicleDto,
  ) {
    return this.vehicles.update(access, id, dto);
  }

  @Get(':id/history')
  getHistory(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.vehicles.getHistory(access, id);
  }

  @Get(':id/notes')
  getNotes(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.vehicles.getNotes(access, id);
  }

  @Put(':id/notes')
  @RequirePermission('customers.write')
  updateNotes(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() { notes }: UpdateVehicleNotesDto,
  ) {
    return this.vehicles.updateNotes(access, id, notes);
  }

  @Get(':id/ownership')
  getOwnership(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.vehicles.getOwnership(access, id);
  }

  @Put(':id/ownership')
  @RequirePermission('customers.write')
  changeOwner(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() { customerId }: ChangeVehicleOwnerDto,
  ) {
    return this.vehicles.changeOwner(access, id, customerId);
  }

  @Get(':id/photos')
  @Header('Cache-Control', 'private, no-store')
  listPhotos(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.photos.list(access, id);
  }

  @Post(':id/photos')
  @RequirePermission('customers.write')
  @UseFilters(PhotoSizeFilter)
  @UseInterceptors(
    FileInterceptor('photo', {
      // Multer rechaza al alcanzar el límite. El servicio acepta 2 MB inclusive.
      limits: { fileSize: VEHICLE_PHOTO_MAX_BYTES + 1, files: 1, fields: 0 },
    }),
  )
  addPhoto(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.photos.add(access, id, file?.buffer);
  }

  @Get(':id/photos/:photoId')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'")
  async readPhoto(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Param('photoId', uuid) photoId: string,
  ) {
    const photo = await this.photos.read(access, id, photoId);
    return new StreamableFile(photo.content, {
      type: photo.contentType,
      disposition: 'inline',
    });
  }
}
