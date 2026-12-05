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
import { CreateVehicleDto, ListVehiclesDto, UpdateVehicleDto } from './dto';
import { VehiclesService } from './vehicles.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('vehicles')
@UseGuards(AccessGuard)
@RequirePermission('customers.read')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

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
}
