import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';
import { DiscardChangesDialog } from '../../../shared/ui/DiscardChangesDialog';

/** Avisa antes de salir con cambios sin guardar; `leave` navega sin preguntar. */
export function useDraftGuard(dirty: boolean, busy: boolean) {
  const leaving = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !leaving.current &&
      (dirty || busy) &&
      currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  return {
    leave(go: () => void) {
      leaving.current = true;
      go();
    },
    dialog: blocker.state === 'blocked' && (
      <DiscardChangesDialog
        busy={busy}
        onKeepEditing={() => blocker.reset()}
        onDiscard={() => blocker.proceed()}
      />
    ),
  };
}
