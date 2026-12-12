import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ProductsModule } from '../products/products.module';
import { SettlementsModule } from '../settlements/settlements.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [AuthModule, DatabaseModule, ProductsModule, SettlementsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
