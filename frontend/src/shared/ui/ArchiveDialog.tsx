import InfoOutlined from '@mui/icons-material/InfoOutlined';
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
    <Modal
      title={`¿Estás seguro que deseás ${permanent ? 'eliminar' : 'archivar'} el ${record} ${label}?`}
      busy={saving}
      hideCloseButton
      onDismiss={onDismiss}
    >
      <Alert tone="info">
        <div className="workspace-modal-info">
          <InfoOutlined fontSize="small" aria-hidden="true" />
          <span>{message}</span>
        </div>
      </Alert>
      {error && (
        <Alert tone="error" persistent>
          {errorPrefix}
          {error}
        </Alert>
      )}
      <div className="workspace-modal-actions">
        <button
          type="button"
          className="secondary"
          disabled={saving}
          onClick={onDismiss}
        >
          Cancelar
        </button>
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
      </div>
    </Modal>
  );
}
