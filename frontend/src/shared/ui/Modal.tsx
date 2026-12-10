import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

import './modal.css';

export function Modal({
  title,
  busy,
  size,
  onDismiss,
  children,
}: Readonly<{
  title: string;
  busy: boolean;
  size?: 'form' | 'wide';
  onDismiss: () => void;
  children: ReactNode;
}>) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={`workspace-modal${size ? ` workspace-modal-${size}` : ''}`}
      aria-labelledby={id}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
    >
      <header className="workspace-modal-header">
        <h2 id={id} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onDismiss}
        >
          Cerrar
        </button>
      </header>
      <div className="workspace-modal-body">{children}</div>
    </dialog>
  );
}
