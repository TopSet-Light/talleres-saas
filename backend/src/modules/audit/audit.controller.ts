import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import { AuditService } from './audit.service';
import { ListAuditEventsQuery } from './dto';

@Controller('audit-events')
@UseGuards(AccessGuard)
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** HIS-04. Cambios de precios y cobros del taller de la sesión (Dueño/Administrador). */
  @Get()
  @RequirePermission('audit.read')
  list(@CurrentAccess() access: Access, @Query() query: ListAuditEventsQuery) {
    return this.audit.list(access, query);
  }
}
