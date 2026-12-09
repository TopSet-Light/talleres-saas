import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { R2VehiclePhotoStorage } from '../files/r2-vehicle-photo-storage.service';
import { VehiclePhotosService } from './vehicle-photos.service';
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [VehiclesController],
  providers: [VehiclesService, VehiclePhotosService, R2VehiclePhotoStorage],
  exports: [VehiclesService, VehiclePhotosService],
})
export class VehiclesModule {}
