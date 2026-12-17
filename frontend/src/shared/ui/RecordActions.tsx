import ArchiveOutlined from '@mui/icons-material/ArchiveOutlined';
import Tooltip from '@mui/material/Tooltip';
import type { ReactElement } from 'react';
import './record-actions.css';

export type RecordAction = 'edit' | 'archive' | 'delete';

export function RecordActions({
  label,
  onEdit,
  onArchive,
  onDelete,
  editOpensDialog = true,
  iconOnly = false,
}: Readonly<{
  label: string;
  onEdit: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
  editOpensDialog?: boolean;
  iconOnly?: boolean;
}>) {
  function withTooltip(title: string, button: ReactElement) {
    return iconOnly ? <Tooltip title={title}>{button}</Tooltip> : button;
  }

  return (
    <div
      className={
        iconOnly ? 'record-actions record-actions-icons' : 'record-actions'
      }
    >
      {withTooltip(
        'Editar',
        <button
          type="button"
          className="secondary record-edit"
          aria-haspopup={editOpensDialog ? 'dialog' : undefined}
          aria-label={`Editar ${label}`}
          title={iconOnly ? undefined : 'Editar'}
          onClick={onEdit}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M13.5 6.5 17.5 10.5M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z" />
          </svg>
        </button>,
      )}
      {onArchive &&
        withTooltip(
          'Archivar',
          <button
            type="button"
            className="secondary record-archive"
            aria-haspopup="dialog"
            aria-label={`Archivar ${label}`}
            title={iconOnly ? undefined : 'Archivar'}
            onClick={onArchive}
          >
            <ArchiveOutlined fontSize="small" />
          </button>,
        )}
      {onDelete &&
        withTooltip(
          'Eliminar',
          <button
            type="button"
            className="secondary"
            aria-haspopup="dialog"
            aria-label={`Eliminar ${label}`}
            title={iconOnly ? undefined : 'Eliminar'}
            onClick={onDelete}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
            </svg>
          </button>,
        )}
    </div>
  );
}
