import { createPortal } from 'react-dom';
import { useState, type ReactNode } from 'react';
import { Modal } from './Modal';

type FormControls = {
  onCancel: () => void;
  onPending: (pending: boolean) => void;
  onDraftChange: (dirty: boolean) => void;
};

export function ProfileFormModal({
  title,
  onDismiss,
  children,
}: Readonly<{
  title: string;
  onDismiss: () => void;
  children: (controls: FormControls) => ReactNode;
}>) {
  const [busy, onPending] = useState(false);
  const [hasDraft, onDraftChange] = useState(false);
  return createPortal(
    <Modal
      title={title}
      size="form"
      dockedForm
      busy={busy}
      hasDraft={hasDraft}
      onDismiss={onDismiss}
    >
      {(onCancel) => children({ onCancel, onPending, onDraftChange })}
    </Modal>,
    document.body,
  );
}
