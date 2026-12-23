/** Opciones excluyentes en una sola barra, como en los tableros de Cobros. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: Readonly<{
  label: string;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  value?: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}>) {
  return (
    <div className="billing-segments" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={disabled || option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
