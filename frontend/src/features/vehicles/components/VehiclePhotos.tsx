import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import { useQuery } from '../../../shared/api/useQuery';
import { PhotoPreview, PhotoUpload } from '../../../shared/ui/PhotoEvidence';
import {
  addVehiclePhoto,
  listVehiclePhotos,
  vehiclePhotoUrl,
} from '../api/vehicles';
import { RecordLoadError } from '../../../shared/ui/RecordLoadError';

export function VehiclePhotos({
  vehicleId,
  canWrite,
}: Readonly<{ vehicleId: string; canWrite: boolean }>) {
  const { result, retry } = useQuery(listVehiclePhotos, vehicleId);

  return (
    <section
      className="record-card vehicle-photos"
      aria-labelledby="vehicle-photos-title"
    >
      <h2 id="vehicle-photos-title">Fotos</h2>
      {result.status === 'loading' && (
        <RecordSkeleton label="Cargando fotografías…" variant="compact" />
      )}
      {result.status === 'error' && (
        <RecordLoadError
          title="No pudimos cargar las fotografías."
          message={result.message}
          retry={retry}
        />
      )}
      {result.status === 'success' &&
        (result.data.length ? (
          <ul className="vehicle-photo-grid">
            {result.data.map((photo, index) => (
              <li key={photo.id}>
                <PhotoPreview
                  url={vehiclePhotoUrl(vehicleId, photo.id)}
                  label={`Foto ${index + 1} del vehículo`}
                  errorClassName="vehicle-photo-error"
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="record-caption">Sin fotos adjuntas.</p>
        ))}
      {canWrite && (
        <PhotoUpload
          className="vehicle-photo-form"
          actionsClassName="vehicle-photo-actions"
          label="Adjuntar foto"
          visibleHint
          upload={async (photo) => {
            await addVehiclePhoto(vehicleId, photo);
            retry();
          }}
        />
      )}
    </section>
  );
}
