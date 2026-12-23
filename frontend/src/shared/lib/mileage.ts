export function formatMileage(value: string) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

const groupedMileage = /^\d{1,3}(?:\.\d{3})+$/;

export function groupMileage(input: HTMLInputElement, event: Event) {
  const value = input.value;
  if (!/^[\d.]+$/.test(value) || value.length > 14) return;
  const editingDigits =
    event instanceof InputEvent &&
    (event.inputType.startsWith('delete') || /^\d+$/.test(event.data ?? ''));
  if (value.includes('.') && !editingDigits && !groupedMileage.test(value))
    return;
  const cursor = input.selectionStart ?? value.length;
  const trailing = value.slice(cursor).replaceAll('.', '').length;
  const digits = value.replaceAll('.', '');
  input.value = formatMileage(digits);
  const position = input.value.length - trailing - Math.floor(trailing / 3);
  input.setSelectionRange(Math.max(0, position), Math.max(0, position));
}

export function normalizeMileage(value: string) {
  return groupedMileage.test(value) ? value.replaceAll('.', '') : value;
}
