import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import { CreateSettlementDto, RegisterPaymentDto } from './dto';
import { SettlementsService } from './settlements.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('work-orders/:id')
@UseGuards(AccessGuard)
@RequirePermission('pricing.manage')
export class SettlementsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get('billing')
  @Header('Cache-Control', 'private, no-store')
  getBilling(@CurrentAccess() access: Access, @Param('id', uuid) id: string) {
    return this.settlements.getBilling(access, id);
  }

  @Post('settlement')
  create(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: CreateSettlementDto,
  ) {
    return this.settlements.create(access, id, dto);
  }

  @Post('payments')
  @RequirePermission('payments.register')
  registerPayment(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: RegisterPaymentDto,
  ) {
    return this.settlements.registerPayment(access, id, dto);
  }
}
