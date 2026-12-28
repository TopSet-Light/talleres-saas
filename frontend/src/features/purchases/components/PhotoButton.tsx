import type { ChangeEvent } from 'react';
import { acceptedFiles } from '../lib/photo';

/** Botón que abre la cámara o el selector de archivos. */
export function PhotoButton({
  label,
  className,
  busy,
  onChoose,
}: Readonly<{
  label: string;
  className: string;
  busy: boolean;
  onChoose: (event: ChangeEvent<HTMLInputElement>) => void;
}>) {
  return (
    <label className={`${className} purchase-file`}>
      <input
        type="file"
        className="visually-hidden"
        aria-label={label}
        accept={acceptedFiles}
        disabled={busy}
        onChange={onChoose}
      />
      {busy ? 'Subiendo…' : label}
    </label>
  );
}
