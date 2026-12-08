import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import {
  AssignMechanicDto,
  ChangeStatusDto,
  CreateWorkOrderDto,
  CreateWorkOrderItemDto,
  ListWorkOrdersQuery,
  UpdateDiagnosisDto,
  VoidWorkOrderItemDto,
} from './dto';
import { WorkOrderManagementService } from './work-order-management.service';
import { WorkOrdersService } from './work-orders.service';

const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('work-orders')
@UseGuards(AccessGuard)
export class WorkOrdersController {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly management: WorkOrderManagementService,
  ) {}

  @Post()
  @RequirePermission('workOrders.open')
  create(@CurrentAccess() access: Access, @Body() dto: CreateWorkOrderDto) {
    return this.workOrders.create(access, dto);
  }

  /** Tablero Kanban (OT-07): por defecto, las órdenes que no están entregadas ni canceladas. */
  @Get()
  @RequirePermission('workOrders.read')
  list(@CurrentAccess() access: Access, @Query() query: ListWorkOrdersQuery) {
    return this.management.list(access, query);
  }

  @Get(':id')
  @RequirePermission('workOrders.read')
  get(@CurrentAccess() access: Access, @Param('id', uuid()) id: string) {
    return this.workOrders.get(access, id);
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
}
