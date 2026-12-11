import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { PrismaService } from '../../database/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { R2VehiclePhotoStorage } from '../files/r2-vehicle-photo-storage.service';
import { createVehicleHistoryReader } from '../work-orders/work-order-history.reader';
import { VehiclePhotosService } from './vehicle-photos.service';
import { VehiclesController } from './vehicles.controller';
import { VEHICLE_HISTORY_READER, VehiclesService } from './vehicles.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [VehiclesController],
  providers: [
    VehiclesService,
    VehiclePhotosService,
    R2VehiclePhotoStorage,
    // HIS-02. El lector de OT es una función: no hace falta importar WorkOrdersModule, que ya
    // depende de este módulo.
    {
      provide: VEHICLE_HISTORY_READER,
      inject: [PrismaService],
      useFactory: createVehicleHistoryReader,
    },
  ],
  exports: [VehiclesService, VehiclePhotosService],
})
export class VehiclesModule {}
