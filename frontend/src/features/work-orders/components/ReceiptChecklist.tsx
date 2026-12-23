import { useSyncExternalStore } from 'react';
import { useMe } from '../../auth/providers/session';

const fallbackPreferences = new Map<string, boolean>();

function readPreference(key: string) {
  const fallback = fallbackPreferences.get(key);
  if (fallback !== undefined) return fallback;
  try {
    return localStorage.getItem(key) !== '0';
  } catch {
    return true;
  }
}

function subscribe(notify: () => void) {
  window.addEventListener('receipt-preference', notify);
  return () => window.removeEventListener('receipt-preference', notify);
}

export function useReceiptChecklist() {
  const me = useMe();
  const key = 'receipt.checklist.' + me?.workshop.id + '.' + me?.user.id;
  const include = useSyncExternalStore(subscribe, () => readPreference(key));

  function setInclude(enabled: boolean) {
    try {
      localStorage.setItem(key, enabled ? '1' : '0');
      fallbackPreferences.delete(key);
    } catch {
      fallbackPreferences.set(key, enabled);
    }
    window.dispatchEvent(new Event('receipt-preference'));
  }

  return { include, setInclude };
}

export function ReceiptChecklistSwitch({
  checked,
  onChange,
  disabled = false,
}: Readonly<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}>) {
  return (
    <label className="checklist-switch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      Incluir el checklist de la orden en el PDF
    </label>
  );
}
