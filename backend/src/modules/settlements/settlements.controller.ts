import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { Access, CurrentAccess, RequirePermission } from '../auth/access';
import { AccessGuard } from '../auth/access.guard';
import {
  AdjustPaymentDto,
  CreateSettlementDto,
  ManualSettlementDto,
  QuickSettlementDto,
  SupplementDto,
  ListBillingDto,
  RegisterPaymentDto,
  ReceiptOptionsDto,
  ResetBillingDto,
} from './dto';
import { SettlementsService } from './settlements.service';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('billing')
@UseGuards(AccessGuard)
@RequirePermission('pricing.manage')
export class BillingOverviewController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@CurrentAccess() access: Access, @Query() query: ListBillingDto) {
    return this.settlements.listBilling(access, query);
  }
}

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

  @Post('billing/reset')
  @HttpCode(204)
  @RequirePermission('payments.adjust')
  resetBilling(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: ResetBillingDto,
  ) {
    return this.settlements.resetBilling(access, id, dto.operationId);
  }

  @Post('settlement')
  create(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: CreateSettlementDto,
  ) {
    return this.settlements.create(access, id, dto);
  }

  @Post('settlement/quick')
  createQuick(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: QuickSettlementDto,
  ) {
    return this.settlements.create(access, id, dto);
  }

  @Post('settlement/manual')
  createManual(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: ManualSettlementDto,
  ) {
    return this.settlements.create(access, id, dto);
  }

  @Post('settlement/supplements')
  supplement(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Body() dto: SupplementDto,
  ) {
    return this.settlements.supplement(access, id, dto);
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

  @Get('payments/:paymentId/receipt')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async getPaymentReceipt(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Param('paymentId', uuid) paymentId: string,
    @Query() options: ReceiptOptionsDto,
  ) {
    const content = await this.settlements.getPaymentReceipt(
      access,
      id,
      paymentId,
      options.checklist === 'true',
    );
    return new StreamableFile(content, {
      type: 'application/pdf',
      disposition: `inline; filename="comprobante-${paymentId}.pdf"`,
      length: content.length,
    });
  }

  @Post('payments/:paymentId/adjustments')
  @RequirePermission('payments.adjust')
  adjustPayment(
    @CurrentAccess() access: Access,
    @Param('id', uuid) id: string,
    @Param('paymentId', uuid) paymentId: string,
    @Body() dto: AdjustPaymentDto,
  ) {
    return this.settlements.adjustPayment(access, id, paymentId, dto);
  }
}
