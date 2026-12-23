import AttachMoneyRounded from '@mui/icons-material/AttachMoneyRounded';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import NoteAddOutlined from '@mui/icons-material/NoteAddOutlined';
import PlaylistAddRounded from '@mui/icons-material/PlaylistAddRounded';
import RestartAltRounded from '@mui/icons-material/RestartAltRounded';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import Tooltip from '@mui/material/Tooltip';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Modal } from '../../../shared/ui/Modal';
import { useMe } from '../../auth/providers/session';
import { pesos } from '../../estimates/lib/format';
import type { BillingRow } from '../api/billing';
import { resetBillingLabel } from './BillingDialogs';

type Action = {
  label: string;
  hint: string;
  Icon: typeof AttachMoneyRounded;
  danger?: boolean;
  to?: string;
  onClick?: () => void;
};

/** Acciones visibles en escritorio y hoja de acciones en móvil. */
export function BillingRowActions({
  item,
  url,
  desktop,
  onQuick,
  onReset,
}: Readonly<{
  item: BillingRow;
  url: string;
  desktop: boolean;
  onQuick: (item: BillingRow) => void;
  onReset: (item: BillingRow) => void;
}>) {
  const permissions = useMe()?.permissions;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const name = item.settlementNumber ?? item.number;
  const canPay =
    !!permissions?.includes('payments.register') && item.canRegisterPayment;

  const actions: Action[] = [];
  if (canPay)
    actions.push({
      label: 'Registrar cobro',
      hint:
        item.balance === null
          ? 'Total por definir'
          : 'Saldo ' + pesos(item.balance),
      Icon: AttachMoneyRounded,
      to: url + '#registrar-cobro',
    });
  if (item.canSettle && !item.cancelled)
    actions.push({
      label: 'Agregar liquidación',
      hint: 'Fija el total sin registrar un pago',
      Icon: NoteAddOutlined,
      onClick: () => onQuick(item),
    });
  if (item.total !== null && !item.cancelled)
    actions.push({
      label: 'Agregar complementaria',
      hint: 'Suma un importe a la liquidación',
      Icon: PlaylistAddRounded,
      to: url + '#complementaria',
    });
  actions.push({
    label: 'Ver detalle',
    hint: 'Liquidación, cobros y comprobantes',
    Icon: VisibilityOutlined,
    to: url + '#historial',
  });
  if (
    permissions?.includes('payments.adjust') &&
    (item.settlementNumber !== null || item.hasPayments)
  )
    actions.push({
      label: resetBillingLabel,
      hint: 'Definitivo; pide confirmación',
      Icon: RestartAltRounded,
      danger: true,
      onClick: () => onReset(item),
    });

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  if (desktop)
    return (
      <div
        className="billing-actions"
        role="group"
        aria-label={'Acciones de ' + name}
      >
        {actions.map(({ label, Icon, danger, to, onClick }) => {
          const accessibleLabel =
            (label === 'Registrar cobro'
              ? 'Cobrar'
              : label === 'Ver detalle'
                ? 'Ver'
                : label) +
            ' ' +
            name;
          return (
            <Tooltip key={label} title={label} describeChild arrow>
              {to ? (
                <Link
                  className="billing-button billing-action-icon"
                  aria-label={accessibleLabel}
                  to={to}
                >
                  <Icon aria-hidden="true" fontSize="small" />
                </Link>
              ) : (
                <button
                  type="button"
                  className="billing-button billing-action-icon"
                  aria-label={accessibleLabel}
                  data-danger={danger}
                  onClick={onClick}
                >
                  <Icon aria-hidden="true" fontSize="small" />
                </button>
              )}
            </Tooltip>
          );
        })}
      </div>
    );

  return (
    <div className="billing-actions">
      <Tooltip
        title={canPay ? 'Registrar cobro' : 'Ver detalle'}
        describeChild
        arrow
      >
        <Link
          className="billing-button billing-action-icon"
          aria-label={(canPay ? 'Cobrar ' : 'Ver ') + name}
          to={url + (canPay ? '#registrar-cobro' : '#historial')}
        >
          {canPay ? (
            <AttachMoneyRounded aria-hidden="true" />
          ) : (
            <VisibilityOutlined aria-hidden="true" />
          )}
        </Link>
      </Tooltip>
      <button
        type="button"
        className="billing-more"
        ref={trigger}
        aria-label={'Más acciones de ' + name}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreHorizRounded aria-hidden="true" />
      </button>
      {open && (
        <RowSheet
          title={name}
          description={[
            item.settlementNumber && item.number,
            item.customerName || 'Sin cliente',
          ]
            .filter(Boolean)
            .join(' · ')}
          actions={actions}
          close={close}
        />
      )}
    </div>
  );
}

type ListProps = { actions: Action[]; close: () => void };

function RowSheet({
  title,
  description,
  actions,
  close,
}: Readonly<ListProps & { title: string; description: string }>) {
  const navigate = useNavigate();
  return (
    <Modal
      title={title}
      description={description}
      busy={false}
      onDismiss={close}
    >
      <div className="billing-sheet-actions">
        {actions.map(({ label, hint, Icon, danger, to, onClick }) => (
          <button
            key={label}
            type="button"
            data-danger={danger}
            onClick={() => {
              close();
              if (to) void navigate(to);
              else onClick?.();
            }}
          >
            <Icon aria-hidden="true" />
            <span>
              <strong>{label}</strong>
              <small>{hint}</small>
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
