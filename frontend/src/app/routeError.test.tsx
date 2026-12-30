import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { routes } from './routes';

it('muestra una recuperación segura y deriva el fallo de ruta una vez', async () => {
  const error = new Error('detalle privado');
  const report = vi.fn();
  const router = createMemoryRouter([
    {
      path: '/',
      loader: () => {
        throw error;
      },
      errorElement: routes[0].errorElement,
      element: <div />,
      hydrateFallbackElement: <div />,
    },
  ]);
  const view = render(<RouterProvider router={router} onError={report} />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No pudimos mostrar esta pantalla',
  );
  expect(screen.queryByText(/privado/)).toBeNull();
  expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute(
    'href',
    '/',
  );
  expect(report).toHaveBeenCalledTimes(1);
  expect(report.mock.calls[0][0]).toBe(error);
  view.unmount();
  router.dispose();
});
