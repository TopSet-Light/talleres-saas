import sharp from 'sharp';
import { detectImageFormat } from '../files/image-format';

const MAX_DECODED_PIXELS = 24_000_000;
const JPEG_END = Buffer.from([0xff, 0xd9]);

function hasPngEnd(content: Buffer) {
  // Cada bloque tiene longitud, tipo, datos y CRC. IEND debe estar completo,
  // aunque el decodificador ya pueda producir todos los píxeles sin ese bloque.
  for (let offset = 8; offset + 12 <= content.length;) {
    const size = content.readUInt32BE(offset);
    const next = offset + 12 + size;
    if (next > content.length) return false;
    if (content.toString('ascii', offset + 4, offset + 8) === 'IEND') {
      return size === 0 && content.readUInt32BE(offset + 8) === 0xae426082;
    }
    offset = next;
  }
  return false;
}

export async function validateVehiclePhoto(content: Buffer) {
  const format = detectImageFormat(content);
  if (!format) return null;

  // Algunos decodificadores toleran que falten bytes al final del contenedor.
  switch (format.extension) {
    case 'jpg':
      if (!content.subarray(-2).equals(JPEG_END)) return null;
      break;
    case 'png':
      if (!hasPngEnd(content)) return null;
      break;
    case 'webp':
      if (content.readUInt32LE(4) + 8 > content.length) return null;
      break;
  }

  try {
    await sharp(content, {
      animated: true,
      failOn: 'warning',
      limitInputPixels: MAX_DECODED_PIXELS,
    })
      .raw()
      .toBuffer();
    return format;
  } catch {
    return null;
  }
}
