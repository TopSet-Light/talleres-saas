import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { WorkshopSettingsModule } from '../workshop-settings/workshop-settings.module';
import { EstimatePdfService } from './estimate-pdf.service';
import { EstimatesController } from './estimates.controller';
import { EstimatesService } from './estimates.service';

@Module({
  imports: [DatabaseModule, AuthModule, WorkshopSettingsModule],
  controllers: [EstimatesController],
  providers: [EstimatesService, EstimatePdfService],
})
export class EstimatesModule {}
