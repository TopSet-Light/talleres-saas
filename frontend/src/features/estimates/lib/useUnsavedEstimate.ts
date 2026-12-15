import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';

export function useUnsavedEstimate(dirty: boolean, busy: boolean) {
  const saved = useRef(false);
  useBlocker(() => {
    if (saved.current) return false;
    return (
      busy ||
      (dirty &&
        !window.confirm('¿Salir sin guardar los cambios del presupuesto?'))
    );
  });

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

  return () => {
    saved.current = true;
  };
}
