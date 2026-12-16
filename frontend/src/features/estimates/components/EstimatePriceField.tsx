import { useId, useState, type ChangeEvent } from 'react';

function displayPrice(value: string, editing: boolean) {
  if (!value) return '';
  const [whole, cents] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (!editing) return grouped + ',' + (cents ?? '').padEnd(2, '0');
  return cents === undefined ? grouped : grouped + ',' + cents;
}

export function EstimatePriceField({
  label = 'Precio unitario (ARS)',
  name = 'unitPrice',
  disabled = false,
  value,
  error,
  onChange,
}: Readonly<{
  label?: string;
  name?: string;
  disabled?: boolean;
  value: string;
  error?: string;
  onChange: (price: string) => void;
}>) {
  const id = useId();
  const [editing, setEditing] = useState(false);

  function change(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const cursor = input.selectionStart ?? input.value.length;
    const native = event.nativeEvent as InputEvent;
    let text = input.value;
    // El teclado decimal de algunos celulares inserta un punto.
    if (native.data === '.' && cursor > 0) {
      text = text.slice(0, cursor - 1) + ',' + text.slice(cursor);
    }
    const remaining = text.slice(cursor).replace(/\./g, '').length;
    text = text.trim().replace(/^\$\s*/, '');
    if (native.inputType === 'insertFromPaste' || !native.inputType) {
      if (/^\d+\.\d{1,2}$/.test(text)) text = text.replace('.', ',');
      if (!/^(?:\d*|\d{1,3}(?:\.\d{3})+)(?:,\d{0,2})?$/.test(text)) return;
    }
    const price = text
      .replace(/\./g, '')
      .replace(',', '.')
      .replace(/^\./, '0.');
    if (!/^\d{0,12}(?:\.\d{0,2})?$/.test(price)) return;

    // Mantener el cursor junto al dígito editado al mover los separadores.
    const formatted = displayPrice(price, true);
    let position = formatted.length;
    for (let count = 0; count < remaining && position > 0;) {
      if (formatted[--position] !== '.') count++;
    }
    input.value = formatted;
    input.setSelectionRange(position, position);
    onChange(price);
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="estimate-price-input">
        <span aria-hidden="true">$</span>
        <input
          id={id}
          name={name}
          disabled={disabled}
          required
          inputMode="decimal"
          placeholder="0,00"
          value={displayPrice(value, editing)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id + '-error' : undefined}
          onFocus={() => setEditing(true)}
          onBlur={() => setEditing(false)}
          onChange={change}
        />
      </div>
      {error && (
        <p className="field-error" id={id + '-error'}>
          {error}
        </p>
      )}
    </div>
  );
}
