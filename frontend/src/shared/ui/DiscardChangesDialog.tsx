import { Modal } from './Modal';

export function DiscardChangesDialog({
  busy = false,
  formId,
  saveLabel = 'Guardar',
  onSave,
  onKeepEditing,
  onDiscard,
}: Readonly<{
  busy?: boolean;
  formId?: string;
  saveLabel?: string;
  onSave?: () => void;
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
      <div
        className={`workspace-modal-actions${formId ? ' workspace-modal-actions-save-discard' : ''}`}
      >
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onKeepEditing}
        >
          Seguir editando
        </button>
        {formId && (
          <button
            type={onSave ? 'button' : 'submit'}
            form={formId}
            disabled={busy}
            onClick={onSave}
          >
            {busy ? 'Guardando…' : saveLabel}
          </button>
        )}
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
