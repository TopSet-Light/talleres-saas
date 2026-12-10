const international = /^[1-9]\d{7,14}$/;
const argentinaLocal = /^(?:11|[23]\d)\d{8}$/;

export function whatsappNumber(phone: string | null | undefined) {
  const input = phone?.trim() ?? '';
  if (!/^\+?[\d\s().-]+$/.test(input)) return null;

  let digits = input.replace(/\D/g, '');
  const explicit = input.startsWith('+') || digits.startsWith('00');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (explicit && !digits.startsWith('54')) {
    return international.test(digits) ? digits : null;
  }

  if (/^549(?:11|[23]\d)\d{8}$/.test(digits)) return digits;
  if (digits.startsWith('54')) digits = digits.slice(2);
  digits = digits.replace(/^0/, '');
  if (digits.length === 12) {
    digits = digits.replace(/^(11|[23]\d{1,3})15(\d{6,8})$/, '$1$2');
  }
  return argentinaLocal.test(digits) ? '549' + digits : null;
}

export function whatsappLink(phone: string, message: string) {
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message);
}
