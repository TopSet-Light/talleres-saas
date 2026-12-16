import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import './modal.css';
import { useFormViewport } from './useFormViewport';

export function Modal({
  title,
  busy,
  hideCloseButton,
  size,
  hasDraft,
  dockedForm,
  onDismiss,
  children,
}: Readonly<{
  title: string;
  busy: boolean;
  hideCloseButton?: boolean;
  size?: 'form' | 'wide';
  hasDraft?: boolean;
  dockedForm?: boolean;
  onDismiss: () => void;
  children: ReactNode | ((requestDismiss: () => void) => ReactNode);
}>) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [confirming, setConfirming] = useState(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const trigger = document.activeElement;
    element.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);

  useLayoutEffect(() => {
    if (confirming) keepEditing.current?.focus();
    else previousFocus.current?.focus();
  }, [confirming]);

  useFormViewport(dialog, Boolean(dockedForm));

  function requestDismiss() {
    if (busy) return;
    if (confirming) {
      setConfirming(false);
    } else if (hasDraft) {
      const active = document.activeElement;
      previousFocus.current = active instanceof HTMLElement ? active : null;
      setConfirming(true);
    } else {
      onDismiss();
    }
  }

  return (
    <dialog
      ref={dialog}
      className={`workspace-modal${size ? ` workspace-modal-${size}` : ''}${dockedForm ? ' workspace-modal-docked' : ''}`}
      aria-labelledby={id}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        requestDismiss();
      }}
    >
      <header className="workspace-modal-header">
        <h2 id={id} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {!hideCloseButton && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={requestDismiss}
          >
            Cerrar
          </button>
        )}
      </header>
      <div className="workspace-modal-body" hidden={confirming}>
        {typeof children === 'function' ? children(requestDismiss) : children}
      </div>
      {confirming && (
        <div className="workspace-modal-body">
          <p>Si cerrás el formulario, se perderán los cambios sin guardar.</p>
          <div className="workspace-modal-actions">
            <button
              type="button"
              className="secondary"
              ref={keepEditing}
              onClick={requestDismiss}
            >
              Seguir editando
            </button>
            <button type="button" className="danger" onClick={onDismiss}>
              Descartar cambios
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
