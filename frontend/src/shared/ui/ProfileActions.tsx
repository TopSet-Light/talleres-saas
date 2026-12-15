import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import './profile-actions.css';

export function ProfileActions({
  edit,
  archive,
  children,
}: Readonly<{
  edit?: { to: string; label: string; state?: unknown };
  archive?: { label: string; onClick: () => void };
  children?: ReactNode;
}>) {
  const [open, setOpen] = useState(false);
  const dropdown = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !dropdown.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  if (!edit && !archive && !children) return null;
  return (
    <div className="profile-actions">
      {edit && (
        <Link className="button-link primary" to={edit.to} state={edit.state}>
          {edit.label}
        </Link>
      )}
      {children}
      {archive && (
        <div
          className="profile-more"
          ref={dropdown}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              setOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && open) {
              event.preventDefault();
              setOpen(false);
              trigger.current?.focus();
            }
          }}
        >
          <button
            className="secondary profile-more-trigger"
            type="button"
            ref={trigger}
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
          >
            Más acciones <span aria-hidden="true">▾</span>
          </button>
          <div className="profile-more-panel" id={id} hidden={!open}>
            <button
              type="button"
              className="danger"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
                archive.onClick();
              }}
            >
              {archive.label}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
