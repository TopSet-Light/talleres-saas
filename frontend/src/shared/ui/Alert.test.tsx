import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Alert, NoticeProvider, useSuccessNotice } from './Alert';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Save() {
  const notify = useSuccessNotice();
  return <button onClick={() => notify('Datos guardados.')}>Guardar</button>;
}

it('TS-68 · el éxito se cierra solo y se puede volver a mostrar', () => {
  vi.useFakeTimers();
  render(
    <NoticeProvider>
      <Save />
    </NoticeProvider>,
  );
  fireEvent.click(screen.getByText('Guardar'));
  expect(screen.getByRole('status')).toHaveTextContent('Datos guardados.');
  act(() => vi.advanceTimersByTime(5100));
  expect(screen.queryByRole('status')).toBeNull();
  fireEvent.click(screen.getByText('Guardar'));
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
  expect(screen.queryByRole('status')).toBeNull();
});

it('TS-68 · evita superponer avisos y conserva la acción de reintento', () => {
  const retry = vi.fn();
  render(
    <NoticeProvider>
      <Alert tone="error">No se cargó la agenda.</Alert>
      <Alert tone="error">
        Falló la consulta. <button onClick={retry}>Reintentar</button>
      </Alert>
    </NoticeProvider>,
  );
  expect(screen.getAllByRole('alert')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(retry).toHaveBeenCalledOnce();
});

it('TS-68 · vuelve a abrir el aviso cuando cambia el resultado en la misma ficha', () => {
  const notice = (balance: number) => (
    <NoticeProvider>
      <Alert tone="success">Existencia confirmada: {balance}.</Alert>
    </NoticeProvider>
  );
  const view = render(notice(2));
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
  expect(screen.queryByRole('status')).toBeNull();
  view.rerender(notice(3));
  expect(screen.getByRole('status')).toHaveTextContent(
    'Existencia confirmada: 3.',
  );
});

it.each([
  [true, 'BottomLeft'],
  [false, 'TopCenter'],
] as const)(
  'TS-68 · ubica el aviso en %s escritorio (%s)',
  (desktop, position) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: desktop && query === '(min-width: 900px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      render(<Alert tone="error">Falló la operación.</Alert>);
      expect(
        screen.getByRole('alert').closest('.workspace-notice'),
      ).toHaveClass('MuiSnackbar-anchorOrigin' + position);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
