import useAutocomplete from '@mui/material/useAutocomplete';
import { useId, type ReactNode } from 'react';
import './record-combo.css';

export function RecordCombo<T extends { id: string }>({
  label,
  placeholder,
  options,
  selected,
  display,
  renderOption = display,
  search,
  onSearch,
  onSelect,
  loading,
  empty,
  hint,
  error,
  required,
  maxLength,
}: Readonly<{
  label: string;
  placeholder: string;
  options: T[];
  selected?: T;
  display: (item: T) => string;
  /** Cómo se ve cada resultado; por defecto, igual que al elegirlo. */
  renderOption?: (item: T) => ReactNode;
  search: string;
  onSearch: (text: string) => void;
  onSelect: (item?: T) => void;
  loading?: string;
  empty?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  maxLength: number;
}>) {
  const id = useId();
  const {
    getRootProps,
    getInputProps,
    getListboxProps,
    getOptionProps,
    popupOpen,
  } = useAutocomplete<T>({
    id,
    options,
    value: selected ?? null,
    inputValue: selected ? display(selected) : search,
    openOnFocus: true,
    clearOnBlur: false,
    selectOnFocus: true,
    filterOptions: (items) => items,
    getOptionKey: (item) => item.id,
    getOptionLabel: display,
    isOptionEqualToValue: (a, b) => a.id === b.id,
    onInputChange: (_, text, reason) => {
      if (reason !== 'input') return;
      if (selected) onSelect(undefined);
      onSearch(text);
    },
    onChange: (_, item) => {
      onSearch('');
      onSelect(item ?? undefined);
    },
  });
  return (
    <div className="field record-combo-picker" {...getRootProps()}>
      <label htmlFor={id}>{label}</label>
      <input
        {...getInputProps()}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + '-error' : undefined}
      />
      {popupOpen && options.length > 0 && (
        <ul
          {...getListboxProps()}
          aria-label={label}
          className="record-combo-options"
        >
          {options.map((option, index) => {
            const { key, ...props } = getOptionProps({ option, index });
            return (
              <li key={key} {...props}>
                {renderOption(option)}
              </li>
            );
          })}
          {hint && (
            <li role="presentation" className="record-combo-hint">
              {hint}
            </li>
          )}
        </ul>
      )}
      {popupOpen && !options.length && (loading || empty) && (
        <output>{loading || empty}</output>
      )}
      {error && (
        <p id={id + '-error'} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
