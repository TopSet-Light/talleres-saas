import { Module } from '@nestjs/common';
import { FileStorageService } from './file-storage.service';
import { R2VehiclePhotoStorage } from './r2-vehicle-photo-storage.service';

@Module({
  providers: [FileStorageService, R2VehiclePhotoStorage],
  exports: [FileStorageService, R2VehiclePhotoStorage],
})
export class FilesModule {}
