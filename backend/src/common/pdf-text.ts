// Utilidades de texto compartidas por los PDF de la API (OT y presupuestos).

/** CUIT con guiones: «20-12345678-6». Otros valores se devuelven sin cambios. */
export function formatTaxId(taxId: string) {
  return /^\d{11}$/.test(taxId)
    ? `${taxId.slice(0, 2)}-${taxId.slice(2, 10)}-${taxId.slice(10)}`
    : taxId;
}

/**
 * Las fuentes estándar del PDF usan WinAnsi: los caracteres que no existen en esa tabla
 * (emojis, flechas, otros alfabetos) se reemplazan para no imprimir símbolos rotos.
 */
export function printable(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(
      /[^\n\u0020-\u007e\u00a0-\u00ff\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178]/gu,
      '?',
    );
}
