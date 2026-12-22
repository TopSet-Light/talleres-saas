import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import {
  CreateProductDto,
  ListProductsDto,
  UpdateMinimumStockDto,
} from './dto';
import { ProductsService } from './products.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('products')
@UseGuards(AccessGuard)
@RequirePermission('products.read')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Post()
  @RequirePermission('pricing.manage')
  create(@CurrentAccess() access: Access, @Body() dto: CreateProductDto) {
    return this.products.create(access, dto);
  }

  @Get()
  list(@CurrentAccess() access: Access, @Query() query: ListProductsDto) {
    return this.products.list(access, query.q);
  }

  @Get('low-stock')
  listLowStock(
    @CurrentAccess() access: Access,
    @Query() query: ListProductsDto,
  ) {
    return this.products.list(access, query.q, true);
  }

  @Get(':id')
  get(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.products.get(access, id);
  }

  /** TS-76 · Órdenes donde se usó el producto, para su ficha. */
  @Get(':id/work-orders')
  @RequirePermission('inventory.read')
  workOrders(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.products.workOrders(access, id);
  }

  @Put(':id')
  @RequirePermission('pricing.manage')
  update(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: CreateProductDto,
  ) {
    return this.products.update(access, id, dto);
  }

  @Patch(':id/minimum-stock')
  @RequirePermission('pricing.manage')
  updateMinimumStock(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateMinimumStockDto,
  ) {
    return this.products.updateMinimumStock(access, id, dto.minimumStock);
  }
}
