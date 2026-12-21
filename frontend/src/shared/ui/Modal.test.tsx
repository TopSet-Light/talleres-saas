import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Modal } from './Modal';

afterEach(cleanup);

// Chrome cierra el diálogo sin evento cancel ante un segundo Escape seguido.
function forceClose(dialog: HTMLElement) {
  dialog.removeAttribute('open');
  fireEvent(dialog, new Event('close'));
}

it('muestra la cabecera con sección y cierra con la ×', () => {
  const onDismiss = vi.fn();
  render(
    <Modal
      title="Nuevo cliente"
      eyebrow="Clientes"
      busy={false}
      onDismiss={onDismiss}
    >
      <p>Formulario</p>
    </Modal>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Nuevo cliente' });
  expect(dialog).toHaveTextContent('Clientes');
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(onDismiss).toHaveBeenCalledOnce();
});

it('si el navegador lo cierra con cambios sin guardar, lo reabre y pregunta', () => {
  const onDismiss = vi.fn();
  render(
    <Modal title="Editar cliente" busy={false} hasDraft onDismiss={onDismiss}>
      <p>Formulario</p>
    </Modal>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Editar cliente' });

  forceClose(dialog);
  expect(dialog).toHaveAttribute('open');
  expect(screen.getByText('¿Descartar los cambios?')).toBeVisible();

  forceClose(dialog);
  expect(dialog).toHaveAttribute('open');
  expect(screen.queryByText('¿Descartar los cambios?')).not.toBeInTheDocument();
  expect(screen.getByText('Formulario')).toBeVisible();
  expect(onDismiss).not.toHaveBeenCalled();
});

it('si el navegador lo cierra sin cambios, avisa que se cerró', () => {
  const onDismiss = vi.fn();
  render(
    <Modal title="Detalle" busy={false} onDismiss={onDismiss}>
      <p>Contenido</p>
    </Modal>,
  );
  forceClose(screen.getByRole('dialog', { name: 'Detalle' }));
  expect(onDismiss).toHaveBeenCalledOnce();
});
