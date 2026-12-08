import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import { CreateWorkOrderDto } from './dto';
import { WorkOrdersService } from './work-orders.service';

@Controller('work-orders')
@UseGuards(AccessGuard)
export class WorkOrdersController {
  constructor(private readonly workOrders: WorkOrdersService) {}

  @Post()
  @RequirePermission('workOrders.open')
  create(@CurrentAccess() access: Access, @Body() dto: CreateWorkOrderDto) {
    return this.workOrders.create(access, dto);
  }

  @Get(':id')
  @RequirePermission('workOrders.read')
  get(
    @CurrentAccess() access: Access,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
  ) {
    return this.workOrders.get(access, id);
  }
}
