import { type SubmitEvent, useId, useRef, useState } from 'react';
import { toApiError } from '../api/http';
import { Alert } from './Alert';

export const maxPhotoKb = 500;
const maxPhotoBytes = maxPhotoKb * 1000;
const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];

export function PhotoUpload({
  upload,
  onPending,
  disabled,
  className,
  actionsClassName,
  label = '+ Adjuntar fotos',
  visibleHint = false,
}: Readonly<{
  upload: (photo: File) => Promise<void>;
  onPending?: (pending: boolean) => void;
  disabled?: boolean;
  className: string;
  actionsClassName: string;
  /** Texto del botón que abre el selector de archivos. */
  label?: string;
  /** Muestra los formatos admitidos debajo del botón. */
  visibleHint?: boolean;
}>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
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
      setError(`La foto puede pesar hasta ${maxPhotoKb} KB.`);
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

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo || disabled || inFlight.current) return;
    inFlight.current = true;
    setUploading(true);
    setError('');
    onPending?.(true);
    try {
      await upload(photo);
      setPhoto(undefined);
      setUploaded(true);
      if (input.current) input.current.value = '';
    } catch (error_) {
      const api = toApiError(error_);
      setError(api.fields.photo ?? api.message);
    } finally {
      inFlight.current = false;
      setUploading(false);
      onPending?.(false);
    }
  }

  const hint = (
    <p className="field-hint" id={`${id}-hint`}>
      JPEG, PNG o WebP, hasta {maxPhotoKb} KB por foto.
    </p>
  );

  return (
    <form className={className} onSubmit={submit}>
      <div className="field visually-hidden">
        <label htmlFor={id}>Elegí una foto</label>
        <input
          id={id}
          type="file"
          ref={input}
          disabled={disabled || uploading}
          tabIndex={-1}
          accept={photoTypes.join(',')}
          aria-describedby={`${id}-hint`}
          onChange={(event) => select(event.currentTarget.files?.[0])}
        />
        {!visibleHint && hint}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {uploaded && <Alert tone="success">Foto adjuntada.</Alert>}
      <div className={actionsClassName}>
        <button
          className="secondary"
          type="button"
          disabled={disabled || uploading}
          aria-describedby={`${id}-hint`}
          onClick={() => input.current?.click()}
        >
          {photo ? 'Elegir otra foto' : label}
        </button>
        {photo && (
          <button type="submit" disabled={disabled || uploading}>
            {uploading
              ? 'Adjuntando…'
              : error
                ? 'Reintentar carga'
                : 'Adjuntar foto'}
          </button>
        )}
      </div>
      {photo && <p className="muted">{photo.name}</p>}
      {visibleHint && hint}
    </form>
  );
}

export function PhotoPreview({
  url,
  label,
  errorClassName,
}: Readonly<{ url: string; label: string; errorClassName: string }>) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={errorClassName}>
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
