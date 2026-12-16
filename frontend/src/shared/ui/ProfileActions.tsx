import ArchiveOutlined from '@mui/icons-material/ArchiveOutlined';
import DeleteForeverOutlined from '@mui/icons-material/DeleteForeverOutlined';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import './profile-actions.css';

export function ProfileActions({
  edit,
  archive,
  remove,
  children,
}: Readonly<{
  edit?: { label: string; onClick: () => void };
  remove?: { label: string; onClick: () => void };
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

  if (!edit && !archive && !remove && !children) return null;
  return (
    <div className="profile-actions">
      {edit && (
        <button
          type="button"
          className="primary"
          aria-haspopup="dialog"
          onClick={edit.onClick}
        >
          {edit.label}
        </button>
      )}
      {children}
      {(archive || remove) && (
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
            {[archive, remove].map(
              (action) =>
                action && (
                  <button
                    type="button"
                    key={action.label}
                    className={action === remove ? 'danger' : 'secondary'}
                    onClick={() => {
                      setOpen(false);
                      trigger.current?.focus();
                      action.onClick();
                    }}
                  >
                    {action === remove ? (
                      <DeleteForeverOutlined fontSize="small" />
                    ) : (
                      <ArchiveOutlined fontSize="small" />
                    )}
                    {action.label}
                  </button>
                ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
