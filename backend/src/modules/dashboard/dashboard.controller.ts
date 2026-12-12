import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import { DashboardService } from './dashboard.service';
import { PendingBalancesQuery } from './dto';

@Controller('dashboard')
@UseGuards(AccessGuard)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('indicators')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('workOrders.read')
  indicators(@CurrentAccess() access: Access) {
    return this.dashboard.indicators(access);
  }

  @Get('pending-deliveries')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('workOrders.manage')
  pendingDeliveries(@CurrentAccess() access: Access) {
    return this.dashboard.pendingDeliveries(access);
  }

  @Get('pending-balances')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('pricing.manage')
  pendingBalances(
    @CurrentAccess() access: Access,
    @Query() query: PendingBalancesQuery,
  ) {
    return this.dashboard.pendingBalances(access, query.page);
  }

  @Get('pending-estimates')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('estimates.manage')
  pendingEstimates(@CurrentAccess() access: Access) {
    return this.dashboard.pendingEstimates(access);
  }

  @Get('low-stock')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('products.read')
  lowStock(@CurrentAccess() access: Access) {
    return this.dashboard.lowStock(access);
  }
}
