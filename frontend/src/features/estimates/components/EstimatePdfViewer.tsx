import { useEffect, useRef, useState } from 'react';
import type {
  PDFDocumentProxy,
  PDFDocumentLoadingTask,
  RenderTask,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import AddRounded from '@mui/icons-material/AddRounded';
import RemoveRounded from '@mui/icons-material/RemoveRounded';

const maxZoom = 3;

type DocumentInfo = { doc: PDFDocumentProxy; ratio: number };

export function EstimatePdfViewer({
  pdf,
  href,
  number,
  label = 'PDF del presupuesto ' + number,
}: Readonly<{ pdf: Blob; href: string; number: string; label?: string }>) {
  const [info, setInfo] = useState<DocumentInfo>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let task: PDFDocumentLoadingTask | undefined;
    async function open() {
      const [pdfjs, data] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        pdf.arrayBuffer(),
      ]);
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      task = pdfjs.getDocument({ data });
      const doc = await task.promise;
      const first = await doc.getPage(1);
      const { width, height } = first.getViewport({ scale: 1 });
      if (active) setInfo({ doc, ratio: width / height });
    }
    void open().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      void task?.destroy();
    };
  }, [pdf]);

  const external = (
    <a
      className="button-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Abrir PDF en otra pestaña"
    >
      <OpenInNewRounded fontSize="small" />
      {failed && 'Abrir PDF en otra pestaña'}
    </a>
  );
  if (failed)
    return (
      <div className="estimate-panel">
        <p role="alert">No pudimos mostrar el PDF en este dispositivo.</p>
        {external}
      </div>
    );
  if (!info) return <output>Preparando vista previa…</output>;
  return (
    <Pages {...info} label={label} onFailure={setFailed}>
      {external}
    </Pages>
  );
}

function Pages({
  doc,
  ratio,
  label,
  onFailure,
  children,
}: Readonly<
  DocumentInfo & {
    label: string;
    onFailure: (failed: boolean) => void;
    children: React.ReactNode;
  }
>) {
  const viewport = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);

  // Conservar el punto bajo los dedos o el centro al usar los controles.
  function resize(
    box: HTMLDivElement,
    next: number,
    x = box.clientWidth / 2,
    y = box.clientHeight / 2,
  ) {
    const pages = box.firstElementChild as HTMLElement;
    const scale = Math.max(1, Math.min(maxZoom, next));
    const factor =
      (scale * box.clientWidth) / pages.getBoundingClientRect().width;
    const left = (box.scrollLeft + x) * factor - x;
    const top = (box.scrollTop + y) * factor - y;
    pages.style.width = scale * 100 + '%';
    box.scrollTo(left, top);
    setZoom(scale);
  }

  useEffect(() => {
    const box = viewport.current!;
    let start = 0;
    let initialZoom = 1;
    function distance(a: Touch, b: Touch) {
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    }
    function begin(event: TouchEvent) {
      start = 0;
      if (event.touches.length !== 2) return;
      start = distance(event.touches[0], event.touches[1]);
      initialZoom = box.scrollWidth / box.clientWidth;
    }
    function move(event: TouchEvent) {
      if (!start || event.touches.length !== 2) return;
      event.preventDefault();
      const [a, b] = [event.touches[0], event.touches[1]];
      const rect = box.getBoundingClientRect();
      resize(
        box,
        (initialZoom * distance(a, b)) / start,
        (a.clientX + b.clientX) / 2 - rect.left,
        (a.clientY + b.clientY) / 2 - rect.top,
      );
    }
    box.addEventListener('touchstart', begin, { passive: true });
    box.addEventListener('touchmove', move, { passive: false });
    return () => {
      box.removeEventListener('touchstart', begin);
      box.removeEventListener('touchmove', move);
    };
  }, []);

  return (
    <section className="estimate-viewer" aria-label={label}>
      <div className="estimate-viewer-tools">
        <span>
          Pág. {page} de {doc.numPages}
        </span>
        <button
          type="button"
          className="secondary"
          aria-label="Alejar"
          disabled={zoom <= 1}
          onClick={() => resize(viewport.current!, zoom - 0.5)}
        >
          <RemoveRounded fontSize="small" />
        </button>
        <button
          type="button"
          className="secondary"
          aria-label="Ajustar al ancho"
          onClick={() => resize(viewport.current!, 1)}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="secondary"
          aria-label="Acercar"
          disabled={zoom >= maxZoom}
          onClick={() => resize(viewport.current!, zoom + 0.5)}
        >
          <AddRounded fontSize="small" />
        </button>
        {children}
      </div>
      <div
        ref={viewport}
        className="estimate-viewer-scroll"
        tabIndex={0}
        aria-label="Páginas del PDF"
        role="region"
        onScroll={(event) => {
          const box = event.currentTarget;
          const middle = box.scrollTop + box.clientHeight / 2;
          setPage(
            Math.min(
              doc.numPages,
              Math.floor((middle / box.scrollHeight) * doc.numPages) + 1,
            ),
          );
        }}
      >
        <div>
          {Array.from({ length: doc.numPages }, (_, index) => (
            <Sheet
              key={index}
              doc={doc}
              ratio={ratio}
              index={index + 1}
              visible={Math.abs(page - index - 1) <= 1}
              onFailure={onFailure}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

// Los presupuestos usan hojas A4. Reservar su espacio y dibujar solo la actual y sus vecinas.
function Sheet({
  doc,
  index,
  ratio,
  visible,
  onFailure,
}: Readonly<
  DocumentInfo & {
    index: number;
    visible: boolean;
    onFailure: (failed: boolean) => void;
  }
>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!visible) return;
    const host = ref.current!;
    const canvas = document.createElement('canvas');
    let active = true;
    let render: RenderTask | undefined;
    async function draw() {
      const page = await doc.getPage(index);
      if (!active) return;
      const viewport = page.getViewport({ scale: 2.5 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      render = page.render({ canvas, viewport });
      await render.promise;
      if (active) host.appendChild(canvas);
    }
    void draw().catch(() => {
      if (active) onFailure(true);
    });
    return () => {
      active = false;
      render?.cancel();
      canvas.remove();
      canvas.width = canvas.height = 0;
    };
  }, [visible, doc, index, onFailure]);
  return (
    <div
      ref={ref}
      className="estimate-viewer-sheet"
      style={{ aspectRatio: ratio }}
      role="img"
      aria-label={'Página ' + index}
    />
  );
}
