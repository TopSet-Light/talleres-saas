import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import { Modal } from '../../../shared/ui/Modal';

/** Protege las ediciones de Configuración al navegar o recargar la página. */
export function SettingsUnsavedChanges({
  dirty,
  busy = false,
}: Readonly<{ dirty: boolean; busy?: boolean }>) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) => {
      const sessionRedirect =
        historyAction === 'REPLACE' &&
        (nextLocation.pathname === '/sesion-vencida' ||
          nextLocation.pathname === '/login') &&
        nextLocation.state?.from === currentLocation.pathname;
      return (
        (dirty || busy) &&
        !sessionRedirect &&
        (currentLocation.pathname !== nextLocation.pathname ||
          currentLocation.search !== nextLocation.search)
      );
    },
  );

  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  useEffect(() => {
    if (blocker.state === 'blocked' && !dirty && !busy) blocker.proceed();
  }, [blocker, dirty, busy]);

  if (blocker.state !== 'blocked') return null;

  return (
    <Modal
      title="¿Descartar los cambios?"
      confirm={{ tone: 'warning' }}
      busy={busy}
      hideCloseButton
      onDismiss={blocker.reset}
    >
      <p className="workspace-modal-message" data-tone="warning">
        {busy
          ? 'Hay una operación en curso. Esperá a que termine antes de salir.'
          : 'Tenés cambios sin guardar. Si salís de esta pantalla, perderás los cambios pendientes.'}
      </p>
      <div className="workspace-modal-actions settings-confirm-actions">
        <button
          type="button"
          className="danger-solid"
          disabled={busy}
          onClick={blocker.proceed}
        >
          Descartar cambios
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={blocker.reset}
        >
          Seguir editando
        </button>
      </div>
    </Modal>
  );
}
