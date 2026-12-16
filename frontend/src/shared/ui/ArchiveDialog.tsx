import { useRef, useState } from 'react';
import { toApiError } from '../api/http';
import { Alert } from './Alert';
import { Modal } from './Modal';

export function ArchiveDialog({
  title,
  permanent = false,
  label,
  message,
  archive,
  onDismiss,
  onArchived,
}: Readonly<{
  title: string;
  permanent?: boolean;
  label: string;
  message: string;
  archive: () => Promise<unknown>;
  onDismiss: () => void;
  onArchived: () => void;
}>) {
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await archive();
      onArchived();
    } catch (cause) {
      setError(toApiError(cause).message);
      setSaving(false);
      pending.current = false;
    }
  }

  return (
    <Modal title={title} busy={saving} onDismiss={onDismiss}>
      <strong>{label}</strong>
      <p>{message}</p>
      {error && <Alert tone="error">{error}</Alert>}
      <button
        type="button"
        className="danger"
        disabled={saving}
        onClick={() => void confirm()}
      >
        {permanent
          ? saving
            ? 'Eliminando…'
            : 'Confirmar eliminación'
          : saving
            ? 'Archivando…'
            : 'Confirmar archivo'}
      </button>
    </Modal>
  );
}
