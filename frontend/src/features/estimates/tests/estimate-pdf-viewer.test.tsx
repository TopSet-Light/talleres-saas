import { Blob as NodeBlob } from 'node:buffer';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { PdfActions } from '../../work-orders/components/WorkOrderPdf';
import { EstimatePdfViewer } from '../components/EstimatePdfViewer';

const getDocument = vi.hoisted(() => vi.fn());
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  getDocument,
  GlobalWorkerOptions: {},
}));

afterEach(() => {
  cleanup();
  getDocument.mockReset();
});

function preview() {
  render(
    <EstimatePdfViewer
      pdf={new NodeBlob(['%PDF-1.7'], { type: 'application/pdf' }) as Blob}
      href="blob:cotizacion"
      number="PRE-0001"
    />,
  );
}

test('muestra el PDF por páginas y libera el documento al salir', async () => {
  const destroy = vi.fn();
  const renderPage = vi.fn(() => ({
    promise: Promise.resolve(),
    cancel: vi.fn(),
  }));
  const getPage = vi.fn(async () => ({
    getViewport: () => ({ width: 595, height: 842 }),
    render: renderPage,
  }));
  getDocument.mockReturnValue({
    promise: Promise.resolve({ numPages: 5, getPage }),
    destroy,
  });
  preview();
  await screen.findByText('Pág. 1 de 5');
  await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(2));
  const box = screen.getByRole('region', { name: 'Páginas del PDF' });
  Object.defineProperties(box, {
    clientHeight: { value: 300 },
    scrollHeight: { value: 2500 },
    scrollTop: { value: 2200 },
  });
  fireEvent.scroll(box);
  expect(screen.getByText('Pág. 5 de 5')).toBeVisible();
  await waitFor(() => expect(getPage).toHaveBeenCalledWith(5));
  expect(
    screen.getByRole('link', { name: 'Abrir PDF en otra pestaña' }),
  ).toHaveAttribute('href', 'blob:cotizacion');
  cleanup();
  expect(destroy).toHaveBeenCalledOnce();
});

test('si el archivo no se puede interpretar ofrece abrir el PDF en otra pestaña', async () => {
  getDocument.mockImplementation(() => {
    throw new Error('PDF inválido');
  });
  preview();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos mostrar el PDF',
  );
  expect(
    screen.getByRole('link', { name: 'Abrir PDF en otra pestaña' }),
  ).toHaveAttribute('target', '_blank');
});

test('TS-71 ajusta el comprobante al ancho disponible y permite ampliar y restablecer la vista', async () => {
  const getPage = vi.fn(async () => ({
    getViewport: () => ({ width: 595, height: 842 }),
    render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
  }));
  getDocument.mockReturnValue({
    promise: Promise.resolve({ numPages: 2, getPage }),
    destroy: vi.fn(),
  });
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:recibo',
      revokeObjectURL: vi.fn(),
    }),
  );
  try {
    render(
      <PdfActions
        pdf={new NodeBlob(['%PDF-1.7']) as Blob}
        filename="recibo.pdf"
        mobilePreview
      />,
    );
    const view = screen.getByRole('button', { name: 'Ver PDF' });
    expect(view).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('link', { name: 'Abrir para imprimir' }),
    ).toBeNull();
    fireEvent.click(view);
    expect(view).toHaveAttribute('aria-expanded', 'true');
    await screen.findByRole('region', { name: 'Vista previa del comprobante' });
    expect(screen.getByRole('link', { name: 'Descargar PDF' })).toHaveAttribute(
      'download',
      'recibo.pdf',
    );
    const box = screen.getByRole('region', { name: 'Páginas del PDF' });
    Object.defineProperty(box, 'clientWidth', { value: 300 });
    box.scrollTo = vi.fn();
    const group = box.firstElementChild as HTMLElement;
    group.getBoundingClientRect = () => ({ width: 300 }) as DOMRect;
    expect(screen.getByText('Pág. 1 de 2')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(group.style.width).toBe('150%');
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar al ancho' }));
    expect(group.style.width).toBe('100%');
  } finally {
    cleanup();
    vi.unstubAllGlobals();
  }
});
