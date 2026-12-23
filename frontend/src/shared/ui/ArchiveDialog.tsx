import { useRef, useState } from 'react';
import { toApiError } from '../api/http';
import { Alert } from './Alert';
import { Modal } from './Modal';

export function ArchiveDialog({
  record,
  permanent = false,
  label,
  message,
  archive,
  onDismiss,
  onArchived,
  errorPrefix,
}: Readonly<{
  record: 'cliente' | 'vehículo';
  permanent?: boolean;
  label: string;
  message: string;
  archive: () => Promise<unknown>;
  onDismiss: () => void;
  onArchived: () => void;
  errorPrefix?: string;
}>) {
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const confirmFirst = permanent || record === 'vehículo';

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

  const confirmButton = (
    <button
      type="button"
      className={permanent ? 'danger-solid' : 'primary'}
      disabled={saving}
      onClick={() => void confirm()}
    >
      {permanent
        ? saving
          ? 'Eliminando…'
          : 'Eliminar definitivamente'
        : saving
          ? 'Archivando…'
          : `Archivar ${record}`}
    </button>
  );

  return (
    <Modal
      title={`¿${permanent ? 'Eliminar' : 'Archivar'} este ${record}?`}
      confirm={{ tone: permanent ? 'danger' : 'info', subject: label }}
      busy={saving}
      hideCloseButton
      onDismiss={onDismiss}
    >
      <p
        role="status"
        className="workspace-modal-message"
        data-tone={permanent ? 'danger' : 'info'}
      >
        {message}
      </p>
      {error && (
        <Alert tone="error" persistent>
          {errorPrefix}
          {error}
        </Alert>
      )}
      <div
        className={`workspace-modal-actions${confirmFirst ? ' workspace-modal-actions-primary-first' : ''}`}
      >
        {confirmFirst && confirmButton}
        <button
          type="button"
          className="secondary"
          disabled={saving}
          onClick={onDismiss}
        >
          Cancelar
        </button>
        {!confirmFirst && confirmButton}
      </div>
    </Modal>
  );
}
