import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AppointmentsModule } from '../appointments/appointments.module';
import { AuthModule } from '../auth/auth.module';
import { CustomersModule } from '../customers/customers.module';
import { InventoryModule } from '../inventory/inventory.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { WorkshopSettingsModule } from '../workshop-settings/workshop-settings.module';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrderManagementService } from './work-order-management.service';
import { WorkOrderPdfService } from './work-order-pdf.service';
import { WorkOrderPhotosService } from './work-order-photos.service';
import { WorkOrdersService } from './work-orders.service';

@Module({
  imports: [
    DatabaseModule,
    AppointmentsModule,
    AuthModule,
    CustomersModule,
    InventoryModule,
    VehiclesModule,
    WorkshopSettingsModule,
  ],
  controllers: [WorkOrdersController],
  providers: [
    WorkOrdersService,
    WorkOrderManagementService,
    WorkOrderPhotosService,
    WorkOrderPdfService,
  ],
  exports: [WorkOrdersService, WorkOrderManagementService],
})
export class WorkOrdersModule {}
