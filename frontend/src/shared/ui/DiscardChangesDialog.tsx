import { Modal } from './Modal';

export function DiscardChangesDialog({
  busy = false,
  formId,
  saveLabel = 'Guardar',
  primaryFirst = false,
  onSave,
  onKeepEditing,
  onDiscard,
}: Readonly<{
  busy?: boolean;
  formId?: string;
  saveLabel?: string;
  primaryFirst?: boolean;
  onSave?: () => void;
  onKeepEditing: () => void;
  onDiscard: () => void;
}>) {
  const saveButton = formId && (
    <button
      type={onSave ? 'button' : 'submit'}
      form={formId}
      disabled={busy}
      onClick={onSave}
    >
      {busy ? 'Guardando…' : saveLabel}
    </button>
  );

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
        className={`workspace-modal-actions${formId ? ' workspace-modal-actions-save-discard' : ''}${primaryFirst ? ' workspace-modal-actions-primary-first' : ''}`}
      >
        {primaryFirst && saveButton}
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onKeepEditing}
        >
          Seguir editando
        </button>
        {!primaryFirst && saveButton}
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
