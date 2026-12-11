import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import { GlobalSearchDto } from './dto';
import { SearchService } from './search.service';

@Controller('search')
@UseGuards(AccessGuard)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  /** HIS-01. Coincidencias de vehículos, clientes y OT del taller de la sesión. */
  @Get()
  @RequirePermission('workOrders.read')
  search(@CurrentAccess() access: Access, @Query() query: GlobalSearchDto) {
    return this.searchService.search(access, query.q);
  }
}
