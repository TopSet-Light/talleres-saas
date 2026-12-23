import { useState, type ComponentProps } from 'react';
import { DiscardChangesDialog } from './DiscardChangesDialog';
import { Modal } from './Modal';

export function DraftFormModal({
  formId,
  saveLabel,
  hasDraft,
  onDismiss,
  ...props
}: ComponentProps<typeof Modal> &
  Readonly<{ formId?: string; saveLabel?: string }>) {
  const [confirming, setConfirming] = useState(false);

  function dismiss() {
    if (formId && hasDraft) setConfirming(true);
    else onDismiss();
  }

  function save() {
    const form = formId ? document.getElementById(formId) : null;
    if (!(form instanceof HTMLFormElement)) return;
    // Volver al formulario para mostrar las validaciones o un eventual error de guardado.
    setConfirming(false);
    form.requestSubmit();
  }

  return (
    <>
      <Modal {...props} hasDraft={!formId && hasDraft} onDismiss={dismiss} />
      {confirming && (
        <DiscardChangesDialog
          formId={formId}
          saveLabel={saveLabel}
          onKeepEditing={() => setConfirming(false)}
          onDiscard={onDismiss}
          onSave={save}
        />
      )}
    </>
  );
}
