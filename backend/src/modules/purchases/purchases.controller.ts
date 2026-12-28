import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import {
  ConfirmPurchaseDto,
  CreatePurchaseDto,
  ListPurchasesDto,
  ListSuppliersDto,
  UpdatePurchaseDto,
  VoidPurchaseDto,
} from './dto';
import { PurchasesService } from './purchases.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

/** TS-76 · Mercadería recibida: factura o remito que suma stock al confirmarse. */
@Controller('purchases')
@UseGuards(AccessGuard)
@RequirePermission('inventory.receive')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Post()
  create(@CurrentAccess() access: Access, @Body() dto: CreatePurchaseDto) {
    return this.purchases.create(access, dto);
  }

  @Get()
  list(@CurrentAccess() access: Access, @Query() query: ListPurchasesDto) {
    return this.purchases.list(access, query);
  }

  @Get('suppliers')
  suppliers(@CurrentAccess() access: Access, @Query() query: ListSuppliersDto) {
    return this.purchases.listSuppliers(access, query.q);
  }

  @Get(':id')
  get(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.purchases.get(access, id);
  }

  @Put(':id')
  update(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: UpdatePurchaseDto,
  ) {
    return this.purchases.update(access, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.purchases.remove(access, id);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  confirm(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: ConfirmPurchaseDto,
  ) {
    return this.purchases.confirm(access, id, dto);
  }

  @Post(':id/void')
  @HttpCode(200)
  @RequirePermission('inventory.adjust')
  void(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: VoidPurchaseDto,
  ) {
    return this.purchases.void(access, id, dto);
  }
}
