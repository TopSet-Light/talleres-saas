import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url';
import { ApiError } from '../../../shared/api/http';

const MAX_SIDE = 2000;
const MAX_FILE_BYTES = 40_000_000;
/** Lo que ofrece el selector; en el iPhone, además, convierte las fotos HEIC a JPG. */
export const acceptedFiles =
  'image/jpeg,image/png,image/webp,application/pdf,.pdf';

const cannotOpen = () =>
  new ApiError(
    0,
    'No pudimos abrir ese archivo. Elegí una foto JPG o PNG, o un PDF.',
  );

function canvasOf(width: number, height: number) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw cannotOpen();
  // Las imágenes con transparencia quedan sobre blanco, como el papel.
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

async function drawImage(file: File) {
  const image = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  const { canvas, context } = canvasOf(image.width, image.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return { canvas, pages: 1 };
}

async function drawPdf(file: File) {
  const [pdfjs, data] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    file.arrayBuffer(),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: MAX_SIDE / Math.max(width, height),
    });
    const { canvas } = canvasOf(viewport.width, viewport.height);
    await page.render({ canvas, viewport }).promise;
    return { canvas, pages: pdf.numPages };
  } finally {
    void task.destroy();
  }
}

/**
 * Achica la foto antes de subirla, para que salga rápido con datos del celular. De un PDF se usa
 * la primera página: las facturas electrónicas repiten la misma en original y duplicado.
 */
export async function preparePhoto(file: File) {
  if (file.size > MAX_FILE_BYTES) throw cannotOpen();
  try {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const { canvas, pages } = await (isPdf ? drawPdf(file) : drawImage(file));
    const photo = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85),
    );
    if (!photo) throw cannotOpen();
    return { photo, pages };
  } catch {
    throw cannotOpen();
  }
}
