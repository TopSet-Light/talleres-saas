import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import { AdjustStockDto, ListStockMovementsDto, ReceiveStockDto } from './dto';
import { InventoryService } from './inventory.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('products/:productId')
@UseGuards(AccessGuard)
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('movements')
  @RequirePermission('inventory.read')
  list(
    @CurrentAccess() access: Access,
    @Param('productId', uuid) productId: string,
    @Query() query: ListStockMovementsDto,
  ) {
    return this.inventory.list(access, productId, query);
  }

  @Post('stock-entries')
  @RequirePermission('inventory.receive')
  async receive(
    @CurrentAccess() access: Access,
    @Param('productId', uuid) productId: string,
    @Body() dto: ReceiveStockDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.inventory.receive(access, productId, dto);
    response.status(result.created ? 201 : 200);
    return result.movement;
  }

  @Post('stock-adjustments')
  @RequirePermission('inventory.adjust')
  async adjust(
    @CurrentAccess() access: Access,
    @Param('productId', uuid) productId: string,
    @Body() dto: AdjustStockDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.inventory.adjust(access, productId, dto);
    response.status(result.created ? 201 : 200);
    return result.movement;
  }
}
