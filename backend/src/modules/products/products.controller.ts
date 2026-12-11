import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
