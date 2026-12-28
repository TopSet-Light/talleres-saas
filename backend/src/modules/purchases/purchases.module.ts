import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { FilesModule } from '../files/files.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ProductsModule } from '../products/products.module';
import { InvoiceReaderService } from './invoice-reader.service';
import { PurchaseReadingsController } from './purchase-readings.controller';
import { PurchaseReadingsService } from './purchase-readings.service';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    FilesModule,
    InventoryModule,
    ProductsModule,
  ],
  // Las lecturas van primero: si no, «readings» se tomaría como el id de un ingreso.
  controllers: [PurchaseReadingsController, PurchasesController],
  providers: [PurchasesService, PurchaseReadingsService, InvoiceReaderService],
})
export class PurchasesModule {}
