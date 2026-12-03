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
import { CustomersService } from './customers.service';
import { CreateCustomerDto, ListCustomersDto, UpdateCustomerDto } from './dto';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('customers')
@UseGuards(AccessGuard)
@RequirePermission('customers.read')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Post()
  @RequirePermission('customers.write')
  create(@CurrentAccess() access: Access, @Body() dto: CreateCustomerDto) {
    return this.customers.create(access, dto);
  }

  @Get()
  list(@CurrentAccess() access: Access, @Query() query: ListCustomersDto) {
    return this.customers.list(access, query.q);
  }

  @Get(':id')
  get(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.customers.get(access, id);
  }

  @Patch(':id')
  @RequirePermission('customers.write')
  update(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customers.update(access, id, dto);
  }

  @Patch(':id/archive')
  @RequirePermission('customers.write')
  archive(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.customers.archive(access, id);
  }

  @Get(':id/history')
  getHistory(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.customers.getHistory(access, id);
  }

  @Get(':id/vehicles')
  listVehicles(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.customers.listVehicles(access, id);
  }
}
