import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';

export function useUnsavedEstimate(dirty: boolean, busy: boolean) {
  const saved = useRef(false);
  const blocker = useBlocker(() => !saved.current && (dirty || busy));

  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(event: BeforeUnloadEvent) {
      if (saved.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  function markSaved() {
    saved.current = true;
    if (blocker.state === 'blocked') {
      blocker.proceed();
      return true;
    }
    return false;
  }

  return { blocker, markSaved };
}
