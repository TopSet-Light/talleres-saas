import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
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
  PhotoSizeFilter,
  photoUploadOptions,
} from '../vehicles/vehicle-photo-upload';
import {
  AssignMechanicDto,
  ChangeStatusDto,
  IntakeDto,
  EditWorkOrderDto,
  CreateWorkOrderItemDto,
  ListWorkOrdersQuery,
  UpdateDiagnosisDto,
  InspectionDto,
  OrderSettingsDto,
  UpdateReceptionDto,
  VoidWorkOrderItemDto,
} from './dto';
import { ReturnStockDto } from '../inventory/dto';
import { WorkOrderManagementService } from './work-order-management.service';
import { WorkOrderPdfService } from './work-order-pdf.service';
import { WorkOrderPhotosService } from './work-order-photos.service';
import { WorkOrdersService } from './work-orders.service';

const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('work-orders')
@UseGuards(AccessGuard)
export class WorkOrdersController {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly management: WorkOrderManagementService,
    private readonly photos: WorkOrderPhotosService,
    private readonly pdf: WorkOrderPdfService,
  ) {}

  @Post()
  @RequirePermission('workOrders.open')
  create(@CurrentAccess() access: Access, @Body() dto: IntakeDto) {
    return this.workOrders.create(access, dto);
  }

  /** Tablero Kanban (OT-07): por defecto, las órdenes que no están entregadas ni canceladas. */
  @Get()
  @RequirePermission('workOrders.read')
  list(@CurrentAccess() access: Access, @Query() query: ListWorkOrdersQuery) {
    return this.management.list(access, query);
  }

  @Get('mechanics')
  @RequirePermission('workOrders.assign')
  listMechanics(@CurrentAccess() access: Access) {
    return this.management.listMechanics(access);
  }

  @Get('settings')
  @RequirePermission('settings.manage')
  settings(@CurrentAccess() access: Access) {
    return this.management.settings(access);
  }

  @Put('settings')
  @RequirePermission('settings.manage')
  saveSettings(
    @CurrentAccess() access: Access,
    @Body() body: OrderSettingsDto,
  ) {
    return this.management.saveSettings(access, body);
  }

  @Get(':id')
  @RequirePermission('workOrders.read')
  get(@CurrentAccess() access: Access, @Param('id', uuid()) id: string) {
    return this.workOrders.get(access, id);
  }

  @Patch(':id')
  @RequirePermission('workOrders.open')
  edit(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: EditWorkOrderDto,
  ) {
    return this.management.edit(access, id, dto);
  }

  @Put(':id/diagnosis')
  @RequirePermission('workOrders.diagnose')
  updateDiagnosis(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDiagnosisDto,
  ) {
    return this.management.updateDiagnosis(access, id, dto);
  }

  @Put(':id/mechanic')
  @RequirePermission('workOrders.assign')
  assignMechanic(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: AssignMechanicDto,
  ) {
    return this.management.assignMechanic(access, id, dto);
  }

  /** El servicio decide si la transición es técnica (todos) o de gestión (Dueño y Recepción). */
  @Post(':id/status')
  @HttpCode(200)
  @RequirePermission('workOrders.diagnose')
  changeStatus(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: ChangeStatusDto,
  ) {
    return this.management.changeStatus(access, id, dto);
  }

  @Get(':id/history')
  @RequirePermission('workOrders.read')
  history(@CurrentAccess() access: Access, @Param('id', uuid()) id: string) {
    return this.management.history(access, id);
  }

  /** 201 al crear la línea; 200 si es un reintento con el mismo `operationId`. */
  @Post(':id/items')
  @RequirePermission('inventory.consume')
  async addItem(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: CreateWorkOrderItemDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { created, item } = await this.management.addItem(access, id, dto);
    res.status(created ? 201 : 200);
    return item;
  }

  @Post(':id/items/:itemId/void')
  @HttpCode(200)
  @RequirePermission('inventory.consume')
  voidItem(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Param('itemId', uuid()) itemId: string,
    @Body() dto: VoidWorkOrderItemDto,
  ) {
    return this.management.voidItem(access, id, itemId, dto);
  }

  @Post(':id/items/:itemId/returns')
  @RequirePermission('inventory.consume')
  async returnItem(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Param('itemId', uuid()) itemId: string,
    @Body() dto: ReturnStockDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { created, movement } = await this.management.returnItem(
      access,
      id,
      itemId,
      dto,
    );
    res.status(created ? 201 : 200);
    return movement;
  }

  @Put(':id/inspection')
  @RequirePermission('workOrders.diagnose')
  inspect(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: InspectionDto,
  ) {
    return this.management.inspect(access, id, dto);
  }

  /** OT-09 y OT-11 · Entrega estimada y checklist (reemplazo completo). */
  @Put(':id/reception')
  @RequirePermission('workOrders.open')
  updateReception(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateReceptionDto,
  ) {
    return this.management.updateReception(access, id, dto);
  }

  /** OT-10 · multipart/form-data con el campo «photo». Las fotos se listan en la ficha. */
  @Post(':id/photos')
  @RequirePermission('workOrders.diagnose')
  @UseFilters(PhotoSizeFilter)
  @UseInterceptors(FileInterceptor('photo', photoUploadOptions))
  addPhoto(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.photos.add(access, id, file?.buffer);
  }

  @Get(':id/photos/:photoId')
  @RequirePermission('workOrders.read')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'")
  async readPhoto(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
    @Param('photoId', uuid()) photoId: string,
  ) {
    const photo = await this.photos.read(access, id, photoId);
    return new StreamableFile(photo.content, {
      type: photo.contentType,
      disposition: 'inline',
    });
  }

  /** OT-15 · PDF para ver, imprimir o descargar. */
  @Get(':id/pdf')
  @RequirePermission('workOrders.read')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async readPdf(
    @CurrentAccess() access: Access,
    @Param('id', uuid()) id: string,
  ) {
    const { content, filename } = await this.pdf.render(access, id);
    return new StreamableFile(content, {
      type: 'application/pdf',
      disposition: `inline; filename="${filename}"`,
      length: content.length,
    });
  }
}
