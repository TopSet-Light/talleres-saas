const sharp = require('sharp');

const MAX_ANGLE = 12;
const MIN_ANGLE = 0.2;

/** Puntos de tinta: más oscuros que su entorno, para que no influyan sombras ni el fondo. */
async function inkPoints(image) {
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
  const points = [];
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
function alignment(points, degrees) {
  const angle = (degrees * Math.PI) / 180;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const rows = new Float64Array(3000);
  for (const [x, y] of points) rows[Math.round(y * cos - x * sin) + 1500] += 1;
  return rows.reduce((total, count) => total + count * count, 0);
}

function bestAngle(points, from, to, step) {
  let best = { degrees: 0, value: -1 };
  for (let degrees = from; degrees <= to + step / 2; degrees += step) {
    const value = alignment(points, degrees);
    if (value > best.value) best = { degrees, value };
  }
  return best.degrees;
}

/** Inclinación en grados, positiva en sentido horario. */
async function measureSkew(image) {
  const points = await inkPoints(image);
  if (points.length < 200) return 0;
  const coarse = bestAngle(points, -MAX_ANGLE, MAX_ANGLE, 0.5);
  return bestAngle(points, coarse - 0.5, coarse + 0.5, 0.1);
}

async function deskew(image) {
  const upright = await sharp(image).rotate().toBuffer();
  const degrees = await measureSkew(upright);
  if (Math.abs(degrees) < MIN_ANGLE) return upright;
  return sharp(upright).rotate(-degrees, { background: '#808080' }).toBuffer();
}

module.exports = { deskew, measureSkew };
