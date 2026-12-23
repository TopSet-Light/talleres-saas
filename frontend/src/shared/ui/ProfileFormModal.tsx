import { createPortal } from 'react-dom';
import { useState, type ReactNode } from 'react';
import { DraftFormModal } from './DraftFormModal';

type FormControls = {
  onCancel: () => void;
  onPending: (pending: boolean) => void;
  onDraftChange: (dirty: boolean) => void;
};

export function ProfileFormModal({
  title,
  eyebrow,
  description,
  draftFormId,
  onDismiss,
  children,
}: Readonly<{
  title: string;
  eyebrow?: string;
  description?: ReactNode;
  draftFormId?: string;
  onDismiss: () => void;
  children: (controls: FormControls) => ReactNode;
}>) {
  const [busy, onPending] = useState(false);
  const [hasDraft, onDraftChange] = useState(false);
  return createPortal(
    <DraftFormModal
      formId={draftFormId}
      title={title}
      eyebrow={eyebrow}
      description={description}
      size="form"
      dockedForm
      busy={busy}
      hasDraft={hasDraft}
      onDismiss={onDismiss}
    >
      {(onCancel) => children({ onCancel, onPending, onDraftChange })}
    </DraftFormModal>,
    document.body,
  );
}
