import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router';
import { DiscardChangesDialog } from '../../../shared/ui/DiscardChangesDialog';

export function useBillingDraft(
  dirty: boolean,
  pending: boolean,
  onCancel: () => void,
  onDraftChange?: (dirty: boolean) => void,
) {
  const blocker = useBlocker(dirty || pending);
  const [discarding, setDiscarding] = useState(false);

  useEffect(() => {
    onDraftChange?.(dirty);
    return () => onDraftChange?.(false);
  }, [dirty, onDraftChange]);

  useEffect(() => {
    if (!dirty && !pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, pending]);

  function cancel() {
    if (dirty) setDiscarding(true);
    else onCancel();
  }

  const dialog = (discarding || blocker.state === 'blocked') && (
    <DiscardChangesDialog
      busy={pending}
      onKeepEditing={() => {
        setDiscarding(false);
        if (blocker.state === 'blocked') blocker.reset();
      }}
      onDiscard={() => {
        if (blocker.state === 'blocked') blocker.proceed();
        else onCancel();
      }}
    />
  );
  return { cancel, dialog };
}
