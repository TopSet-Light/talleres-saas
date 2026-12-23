import AddCardRounded from '@mui/icons-material/AddCardRounded';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import NoteAddOutlined from '@mui/icons-material/NoteAddOutlined';
import PlaylistAddRounded from '@mui/icons-material/PlaylistAddRounded';
import RestartAltRounded from '@mui/icons-material/RestartAltRounded';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate } from 'react-router';
import { Modal } from '../../../shared/ui/Modal';
import { useMe } from '../../auth/providers/session';
import { pesos } from '../../estimates/lib/format';
import type { BillingRow } from '../api/billing';
import { resetBillingLabel } from './BillingDialogs';

type Action = {
  label: string;
  hint: string;
  Icon: typeof AddCardRounded;
  danger?: boolean;
  /** En la PC ya es el botón de la fila; en el celular también va en la hoja. */
  sheetOnly?: boolean;
  to?: string;
  onClick?: () => void;
};

/** Botón principal de la fila y el resto de sus acciones detrás de «•••». */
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
  const container = useRef<HTMLDivElement>(null);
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
      Icon: AddCardRounded,
      sheetOnly: true,
      to: url + '#registrar-cobro',
    });
  actions.push({
    label: 'Ver detalle',
    hint: 'Liquidación, cobros y comprobantes',
    Icon: VisibilityOutlined,
    to: url + '#historial',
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

  return (
    <div
      className="billing-actions"
      ref={container}
      onBlur={(event) => {
        if (desktop && !event.currentTarget.contains(event.relatedTarget))
          setOpen(false);
      }}
    >
      <Link
        className="billing-button"
        aria-label={(canPay ? 'Cobrar ' : 'Ver ') + name}
        to={url + (canPay ? '#registrar-cobro' : '#historial')}
      >
        {canPay ? 'Cobrar' : 'Ver'}
      </Link>
      <button
        type="button"
        className="billing-more"
        ref={trigger}
        aria-label={'Más acciones de ' + name}
        aria-haspopup={desktop ? 'menu' : 'dialog'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreHorizRounded aria-hidden="true" />
      </button>
      {open &&
        (desktop ? (
          <RowMenu
            label={'Acciones de ' + name}
            actions={actions.filter((action) => !action.sheetOnly)}
            container={container}
            close={close}
          />
        ) : (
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
        ))}
    </div>
  );
}

type ListProps = { actions: Action[]; close: () => void };

function RowMenu({
  label,
  actions,
  container,
  close,
}: Readonly<
  ListProps & {
    label: string;
    container: RefObject<HTMLDivElement | null>;
  }
>) {
  const menu = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  });
  useLayoutEffect(() => {
    // En la última fila el menú puede quedar bajo el borde de la pantalla.
    menu.current?.scrollIntoView?.({ block: 'nearest' });
    menu.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
  }, []);
  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !container.current?.contains(event.target)
      )
        closeRef.current();
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [container]);

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]'),
    ];
    const current = items.findIndex((node) => node === document.activeElement);
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next].focus();
  }

  return (
    <div
      className="billing-menu"
      role="menu"
      tabIndex={-1}
      aria-label={label}
      ref={menu}
      onKeyDown={move}
    >
      {actions.map(({ label: text, danger, to, onClick }) =>
        to ? (
          <Link key={text} role="menuitem" tabIndex={-1} to={to}>
            {text}
          </Link>
        ) : (
          <button
            key={text}
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-danger={danger}
            onClick={() => {
              close();
              onClick?.();
            }}
          >
            {text}
          </button>
        ),
      )}
    </div>
  );
}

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
