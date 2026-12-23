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
      eyebrow="Presupuestos"
      description="¿Qué querés hacer con el presupuesto?"
      busy={busy}
      onDismiss={onKeepEditing}
    >
      <div className="workspace-modal-actions quote-unsaved-actions">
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
          className="secondary quote-discard"
          disabled={busy}
          onClick={onDiscard}
        >
          Descartar
        </button>
        <button type="submit" form={formId} disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </Modal>
  );
}
