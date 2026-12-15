import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { PrismaService } from '../../database/prisma.service';
import { createCustomerEstimatesReader } from '../estimates/estimate-customer-history.reader';
import { createCustomerPaymentsReader } from '../settlements/payment-customer-history.reader';
import { createCustomerWorkOrdersReader } from '../work-orders/work-order-customer-history.reader';
import { CustomersController } from './customers.controller';
import {
  CUSTOMER_HISTORY_READERS,
  type CustomerHistoryReaders,
  CustomersService,
} from './customers.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [CustomersController],
  providers: [
    CustomersService,
    // HIS-02 · Lectores sin importar los módulos comerciales.
    {
      provide: CUSTOMER_HISTORY_READERS,
      inject: [PrismaService],
      useFactory: (prisma: PrismaService): CustomerHistoryReaders => ({
        workOrders: createCustomerWorkOrdersReader(prisma),
        estimates: createCustomerEstimatesReader(prisma),
        payments: createCustomerPaymentsReader(prisma),
      }),
    },
  ],
  exports: [CustomersService],
})
export class CustomersModule {}
