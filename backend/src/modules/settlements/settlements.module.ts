import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { WorkshopSettingsModule } from '../workshop-settings/workshop-settings.module';
import {
  BillingOverviewController,
  SettlementsController,
} from './settlements.controller';
import { SettlementsService } from './settlements.service';

@Module({
  imports: [DatabaseModule, AuthModule, WorkshopSettingsModule, AuditModule],
  controllers: [BillingOverviewController, SettlementsController],
  providers: [SettlementsService],
  exports: [SettlementsService],
})
export class SettlementsModule {}
