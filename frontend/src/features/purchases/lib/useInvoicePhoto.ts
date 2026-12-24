import { useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router';
import { toApiError, type ApiError } from '../../../shared/api/http';
import { startReading } from '../api/readings';
import { preparePhoto } from './photo';

/** Lo que la pantalla de espera necesita saber de la foto elegida. */
export type PhotoState = {
  /** Páginas del PDF: solo se lee la primera. */
  pages?: number;
  /** Carga anterior que se borra cuando la foto nueva se pudo leer. */
  replaces?: string;
};

/** Prepara y sube la foto elegida, y pasa a la pantalla de espera. */
export function useInvoicePhoto({
  replaces,
  onStarted = (go) => go(),
}: Readonly<{
  replaces?: string;
  onStarted?: (go: () => void) => void;
}> = {}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const { photo, pages } = await preparePhoto(file);
      const { id } = await startReading(photo);
      const state: PhotoState = { pages, replaces };
      onStarted(
        () =>
          void navigate(`/productos/cargar/foto/${encodeURIComponent(id)}`, {
            state,
          }),
      );
    } catch (cause) {
      setError(toApiError(cause));
    } finally {
      setBusy(false);
      // Permite volver a elegir el mismo archivo.
      input.value = '';
    }
  }

  return { busy, error, choose };
}
