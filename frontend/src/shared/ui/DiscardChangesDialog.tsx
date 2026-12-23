import { Modal } from './Modal';

export function DiscardChangesDialog({
  busy = false,
  onKeepEditing,
  onDiscard,
}: Readonly<{
  busy?: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
}>) {
  return (
    <Modal
      title="Cambios sin guardar"
      confirm={{ tone: 'warning' }}
      hideCloseButton
      busy={busy}
      onDismiss={onKeepEditing}
    >
      <p className="workspace-modal-message" data-tone="warning">
        Tenés cambios sin guardar. Si salís del formulario, se perderán.
      </p>
      <div className="workspace-modal-actions">
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onKeepEditing}
        >
          Seguir editando
        </button>
        <button
          type="button"
          className="danger-solid"
          disabled={busy}
          onClick={onDiscard}
        >
          Descartar cambios
        </button>
      </div>
    </Modal>
  );
}
