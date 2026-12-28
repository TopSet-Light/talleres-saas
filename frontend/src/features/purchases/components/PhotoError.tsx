import { Link } from 'react-router';
import type { ApiError } from '../../../shared/api/http';

/** Por qué no se subió la foto. Si ya se había leído, lleva a su carga. */
export function PhotoError({
  error,
  current,
}: Readonly<{
  error: ApiError;
  /** La carga que ya está abierta: no hace falta el enlace. */
  current?: string;
}>) {
  const { purchaseId, readingId } = error.details;
  let to: string | undefined;
  if (typeof purchaseId === 'string')
    to = `/productos/ingresos/${encodeURIComponent(purchaseId)}`;
  else if (typeof readingId === 'string')
    to = `/productos/cargar/foto/${encodeURIComponent(readingId)}`;
  return (
    <>
      {error.message}
      {error.code === 'PHOTO_REPEATED' && to && purchaseId !== current && (
        <>
          {' '}
          <Link to={to}>Ver esa carga</Link>
        </>
      )}
    </>
  );
}
