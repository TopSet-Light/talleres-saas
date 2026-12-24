import { AppointmentsModule } from './modules/appointments/appointments.module';
import { AppointmentsController } from './modules/appointments/appointments.controller';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import cookieParser from 'cookie-parser';
import { OriginMiddleware } from './common/origin.middleware';
import { createValidationPipe } from './common/validation';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { AuthController } from './modules/auth/auth.controller';
import { AuthModule } from './modules/auth/auth.module';
import { CustomersController } from './modules/customers/customers.controller';
import { CustomersModule } from './modules/customers/customers.module';
import { DashboardController } from './modules/dashboard/dashboard.controller';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { EstimatesController } from './modules/estimates/estimates.controller';
import { EstimatesModule } from './modules/estimates/estimates.module';
import { InventoryController } from './modules/inventory/inventory.controller';
import { InventoryModule } from './modules/inventory/inventory.module';
import { ProductsController } from './modules/products/products.controller';
import { ProductsModule } from './modules/products/products.module';
import { PurchaseReadingsController } from './modules/purchases/purchase-readings.controller';
import { PurchasesController } from './modules/purchases/purchases.controller';
import { PurchasesModule } from './modules/purchases/purchases.module';
import {
  BillingOverviewController,
  SettlementsController,
} from './modules/settlements/settlements.controller';
import { SettlementsModule } from './modules/settlements/settlements.module';
import { EmployeesController } from './modules/users/employees.controller';
import { InvitationsController } from './modules/users/invitations.controller';
import { UsersModule } from './modules/users/users.module';
import { AuditController } from './modules/audit/audit.controller';
import { AuditModule } from './modules/audit/audit.module';
import { SearchController } from './modules/search/search.controller';
import { SearchModule } from './modules/search/search.module';
import { VehiclesController } from './modules/vehicles/vehicles.controller';
import { VehiclesModule } from './modules/vehicles/vehicles.module';
import { WorkOrdersController } from './modules/work-orders/work-orders.controller';
import { WorkOrdersModule } from './modules/work-orders/work-orders.module';
import { WorkshopSettingsController } from './modules/workshop-settings/workshop-settings.controller';
import { WorkshopSettingsModule } from './modules/workshop-settings/workshop-settings.module';

@Module({
  imports: [
    ConfigModule,
    // Se aplica solo en las rutas públicas de acceso mediante ThrottlerGuard.
    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        throttlers: [{ ttl: 60_000, limit: config.authRateLimit }],
        errorMessage:
          'Demasiados intentos. Esperá un minuto y volvé a intentar.',
      }),
    }),
    HealthModule,
    AuthModule,
    UsersModule,
    CustomersModule,
    VehiclesModule,
    WorkOrdersModule,
    WorkshopSettingsModule,
    EstimatesModule,
    InventoryModule,
    ProductsModule,
    PurchasesModule,
    SettlementsModule,
    SearchModule,
    AuditModule,
    DashboardModule,
    AppointmentsModule,
  ],
  providers: [{ provide: APP_PIPE, useFactory: createValidationPipe }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(cookieParser(), OriginMiddleware)
      .forRoutes(
        AuthController,
        EmployeesController,
        InvitationsController,
        CustomersController,
        VehiclesController,
        WorkOrdersController,
        WorkshopSettingsController,
        EstimatesController,
        InventoryController,
        ProductsController,
        PurchaseReadingsController,
        PurchasesController,
        SettlementsController,
        BillingOverviewController,
        SearchController,
        AuditController,
        DashboardController,
        AppointmentsController,
      );
  }
}
