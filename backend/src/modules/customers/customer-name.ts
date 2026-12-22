import { Prisma } from '@prisma/client';

// Búsqueda sin distinguir tildes ni mayúsculas: «sofia» encuentra «Sofía».
const ACCENTED = 'áàäâãéèëêíìïîóòöôõúùüûñç';
const PLAIN = 'aaaaaeeeeiiiiooooouuuunc';
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');

/** Condición sobre `cliente.name`; la comparten Clientes y la búsqueda de Vehículos por titular. */
export function customerNameMatches(query: string) {
  // Escapar los comodines de LIKE para buscar el texto literalmente.
  const pattern = `%${fold(query).replace(/[\\%_]/g, '\\$&')}%`;
  return Prisma.sql`translate(lower(name), ${ACCENTED}, ${PLAIN}) LIKE ${pattern}`;
}
