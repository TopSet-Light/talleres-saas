import { Modal } from '../../../shared/ui/Modal';

export function UnsavedEstimateDialog({
  busy,
  formId,
  onKeepEditing,
  onDiscard,
}: Readonly<{
  busy: boolean;
  formId: string;
  onKeepEditing: () => void;
  onDiscard: () => void;
}>) {
  return (
    <Modal
      title="Cambios sin guardar"
      busy={busy}
      hideCloseButton
      onDismiss={onKeepEditing}
    >
      <p>Tenés cambios sin guardar en el presupuesto. ¿Qué querés hacer?</p>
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
          className="danger"
          disabled={busy}
          onClick={onDiscard}
        >
          Descartar cambios
        </button>
        <button type="submit" form={formId} disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </Modal>
  );
}
