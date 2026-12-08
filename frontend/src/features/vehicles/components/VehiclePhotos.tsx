import { type SubmitEvent, useRef, useState } from 'react';
import { toApiError } from '../../../shared/api/http';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import {
  addVehiclePhoto,
  listVehiclePhotos,
  vehiclePhotoUrl,
} from '../api/vehicles';
import { VehicleQueryError } from './VehicleQueryError';

const maxPhotoBytes = 2 * 1024 * 1024;
const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];

export function VehiclePhotos({
  vehicleId,
  canWrite,
}: Readonly<{ vehicleId: string; canWrite: boolean }>) {
  const { result, retry } = useQuery(listVehiclePhotos, vehicleId);

  return (
    <div className="vehicle-evidence">
      {result.status === 'loading' && <output>Cargando fotografías…</output>}
      {result.status === 'error' && (
        <VehicleQueryError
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
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="vehicle-caption">Sin fotos adjuntas.</p>
        ))}
      {canWrite && <PhotoUpload vehicleId={vehicleId} onUploaded={retry} />}
    </div>
  );
}

function PhotoUpload({
  vehicleId,
  onUploaded,
}: Readonly<{ vehicleId: string; onUploaded: () => void }>) {
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File>();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [uploaded, setUploaded] = useState(false);

  function select(file?: File) {
    setPhoto(undefined);
    setUploaded(false);
    setError('');
    if (!file) return;
    if (file.size > maxPhotoBytes) {
      setError('La foto puede pesar hasta 2 MB.');
    } else if (
      !file.size ||
      (!photoTypes.includes(file.type) &&
        !/\.(jpe?g|png|webp)$/i.test(file.name))
    ) {
      setError('Elegí una foto JPEG, PNG o WebP.');
    } else {
      setPhoto(file);
      return;
    }
    if (input.current) input.current.value = '';
  }

  async function upload(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo || uploading) return;
    setUploading(true);
    setError('');
    try {
      await addVehiclePhoto(vehicleId, photo);
      setPhoto(undefined);
      setUploaded(true);
      if (input.current) input.current.value = '';
      onUploaded();
    } catch (failure) {
      const api = toApiError(failure);
      setError(api.fields.photo ?? api.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <form className="vehicle-detail-form" onSubmit={upload}>
      <div className="field visually-hidden">
        <label className="visually-hidden" htmlFor="vehicle-photo">
          Elegí una foto
        </label>
        <input
          id="vehicle-photo"
          type="file"
          ref={input}
          disabled={uploading}
          tabIndex={-1}
          accept={photoTypes.join(',')}
          aria-describedby="vehicle-photo-hint"
          onChange={(event) => select(event.target.files?.[0])}
        />
        <p className="field-hint" id="vehicle-photo-hint">
          JPEG, PNG o WebP, hasta 2 MB por foto.
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {uploaded && <Alert tone="success">Foto adjuntada.</Alert>}
      <div className="vehicle-actions">
        <button
          className="secondary"
          type="button"
          disabled={uploading}
          aria-describedby="vehicle-photo-hint"
          onClick={() => input.current?.click()}
        >
          {photo ? 'Elegir otra foto' : '+ Adjuntar fotos'}
        </button>
        {photo && (
          <button type="submit" disabled={uploading}>
            {uploading
              ? 'Adjuntando…'
              : error
                ? 'Reintentar carga'
                : 'Adjuntar foto'}
          </button>
        )}
      </div>
      {photo && <p className="vehicle-caption">{photo.name}</p>}
    </form>
  );
}

function PhotoPreview({
  url,
  label,
}: Readonly<{ url: string; label: string }>) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="vehicle-photo-error">
        <p>No pudimos mostrar la foto.</p>
        <button
          className="secondary"
          type="button"
          onClick={() => setFailed(false)}
        >
          Reintentar vista
        </button>
      </div>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={`Abrir ${label.toLowerCase()}`}
    >
      <img
        src={url}
        alt={label}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </a>
  );
}
