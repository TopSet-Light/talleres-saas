import sharp from 'sharp';
import { detectImageFormat } from '../files/image-format';

const MAX_PIXELS = 40_000_000;
const MAX_SIDE = 2000;
const MAX_ANGLE = 12;
const MIN_ANGLE = 0.2;

/**
 * Foto lista para guardar: derecha según la cámara, de tamaño acotado y sin metadatos, que pueden
 * traer la ubicación. `null` si el archivo no es una imagen que se pueda abrir.
 */
export async function normalizePhoto(content: Buffer) {
  if (!detectImageFormat(content)) return null;
  try {
    return await sharp(content, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({
        width: MAX_SIDE,
        height: MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    return null;
  }
}

type Point = [x: number, y: number];

/** Puntos de tinta: más oscuros que su entorno, para que no influyan sombras ni el fondo. */
async function inkPoints(image: Buffer) {
  const { data, info } = await sharp(image)
    .resize({ width: 1000, height: 1000, fit: 'inside' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const around = await sharp(data, { raw: { width, height, channels } })
    .blur(8)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const points: Point[] = [];
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const local = around.data[index * around.info.channels];
      if (local - data[index * channels] > 18)
        points.push([x - width / 2, y - height / 2]);
    }
  return points;
}

/** Con el ángulo correcto, el texto se concentra en pocas filas y el puntaje es máximo. */
function alignment(points: Point[], degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const rows = new Float64Array(3000);
  for (const [x, y] of points) rows[Math.round(y * cos - x * sin) + 1500] += 1;
  return rows.reduce((total, count) => total + count * count, 0);
}

function bestAngle(points: Point[], from: number, to: number, step: number) {
  let best = { degrees: 0, value: -1 };
  for (let degrees = from; degrees <= to + step / 2; degrees += step) {
    const value = alignment(points, degrees);
    if (value > best.value) best = { degrees, value };
  }
  return best.degrees;
}

/**
 * Endereza una foto inclinada, hasta 12° para cada lado. Sin esto el modelo asigna cantidades y
 * costos al renglón vecino (docs/operacion/prueba-lectura-facturas.md).
 */
export async function straighten(image: Buffer) {
  const points = await inkPoints(image);
  if (points.length < 200) return image;
  const coarse = bestAngle(points, -MAX_ANGLE, MAX_ANGLE, 0.5);
  const degrees = bestAngle(points, coarse - 0.5, coarse + 0.5, 0.1);
  if (Math.abs(degrees) < MIN_ANGLE) return image;
  const straight = await sharp(image)
    .rotate(-degrees, { background: '#808080' })
    .toBuffer();
  return sharp(straight)
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside' })
    .jpeg({ quality: 88 })
    .toBuffer();
}
