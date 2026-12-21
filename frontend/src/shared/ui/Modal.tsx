import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import ArchiveOutlined from '@mui/icons-material/ArchiveOutlined';
import Close from '@mui/icons-material/Close';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined';
import './modal.css';
import { useFormViewport } from './useFormViewport';

export type ModalTone = 'info' | 'danger' | 'warning';

const toneIcons = {
  info: ArchiveOutlined,
  danger: DeleteOutlined,
  warning: WarningAmberOutlined,
};

function ToneIcon({ tone }: Readonly<{ tone: ModalTone }>) {
  const Icon = toneIcons[tone];
  return (
    <span className="workspace-modal-icon" data-tone={tone} aria-hidden="true">
      <Icon fontSize="small" />
    </span>
  );
}

export function Modal({
  title,
  eyebrow,
  description,
  confirm,
  busy,
  hideCloseButton,
  size,
  hasDraft,
  dockedForm,
  onDismiss,
  children,
}: Readonly<{
  title: string;
  /** Sección en chico sobre el título, por ejemplo «Clientes». */
  eyebrow?: string;
  /** Una línea bajo el título, por ejemplo qué registro se edita. */
  description?: ReactNode;
  /** Confirmación: ícono según el riesgo y el registro afectado bajo el título. */
  confirm?: { tone: ModalTone; subject?: ReactNode };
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
  const dismissRef = useRef<() => void>(() => undefined);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const trigger = document.activeElement;
    element.showModal();
    heading.current?.focus({ preventScroll: true });
    let mounted = true;
    // Chrome cierra el diálogo sin aviso ante un segundo Escape seguido: se
    // vuelve a abrir y se sigue el mismo camino que con «Cerrar».
    const reopen = () => {
      if (!mounted || element.open) return;
      element.showModal();
      dismissRef.current();
    };
    element.addEventListener('close', reopen);
    return () => {
      mounted = false;
      element.removeEventListener('close', reopen);
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);

  useLayoutEffect(() => {
    if (confirming) keepEditing.current?.focus();
    else previousFocus.current?.focus();
  }, [confirming]);

  useFormViewport(dialog, true);

  useLayoutEffect(() => {
    dismissRef.current = requestDismiss;
  });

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
      className={`workspace-modal${size ? ` workspace-modal-${size}` : ''}${dockedForm ? ' workspace-modal-docked' : ''}${confirm ? ' workspace-modal-confirm' : ''}`}
      aria-labelledby={id}
      aria-modal="true"
      onCancel={(event) => {
        // Si no se puede frenar, el navegador lo cierra y lo atiende «close».
        if (!event.cancelable) return;
        event.preventDefault();
        requestDismiss();
      }}
    >
      <header className="workspace-modal-header">
        {confirm && <ToneIcon tone={confirm.tone} />}
        <div className="workspace-modal-title">
          {!confirm && (
            <span className="workspace-modal-stripe" aria-hidden="true" />
          )}
          {eyebrow && <p className="workspace-modal-eyebrow">{eyebrow}</p>}
          <h2 id={id} ref={heading} tabIndex={-1}>
            {title}
          </h2>
          {description && (
            <p className="workspace-modal-description">{description}</p>
          )}
          {confirm?.subject && (
            <p className="workspace-modal-subject">{confirm.subject}</p>
          )}
        </div>
        {!hideCloseButton && (
          <button
            type="button"
            className="secondary workspace-modal-close"
            aria-label="Cerrar"
            title="Cerrar"
            disabled={busy}
            onClick={requestDismiss}
          >
            <Close fontSize="small" aria-hidden="true" />
          </button>
        )}
      </header>
      <div className="workspace-modal-body" hidden={confirming}>
        {typeof children === 'function' ? children(requestDismiss) : children}
      </div>
      {confirming && (
        <div className="workspace-modal-body workspace-modal-discard">
          <div className="workspace-modal-discard-message">
            <ToneIcon tone="warning" />
            <div>
              <h3>¿Descartar los cambios?</h3>
              <p>
                Si cerrás el formulario, se perderán los cambios sin guardar.
              </p>
            </div>
          </div>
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
