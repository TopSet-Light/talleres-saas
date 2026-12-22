import { useQuery } from '../../../shared/api/useQuery';
import { PhotoPreview, PhotoUpload } from '../../../shared/ui/PhotoEvidence';
import {
  addVehiclePhoto,
  listVehiclePhotos,
  vehiclePhotoUrl,
} from '../api/vehicles';
import { VehicleLoadError } from './VehicleLoadError';

export function VehiclePhotos({
  vehicleId,
  canWrite,
}: Readonly<{ vehicleId: string; canWrite: boolean }>) {
  const { result, retry } = useQuery(listVehiclePhotos, vehicleId);

  return (
    <section
      className="vehicle-card vehicle-photos"
      aria-labelledby="vehicle-photos-title"
    >
      <h2 id="vehicle-photos-title">Fotos</h2>
      {result.status === 'loading' && <output>Cargando fotografías…</output>}
      {result.status === 'error' && (
        <VehicleLoadError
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
          <p className="vehicle-caption">Sin fotos adjuntas.</p>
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
