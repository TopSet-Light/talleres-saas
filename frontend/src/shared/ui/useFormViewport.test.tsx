import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';

describe('viewport visible de los modales', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([false, true])(
    'desplaza al campo enfocado antes de escribir (dockedForm: %s)',
    (dockedForm) => {
      vi.useFakeTimers();
      const viewport = Object.assign(new EventTarget(), {
        height: 800,
        offsetTop: 0,
        scale: 1,
      });
      vi.stubGlobal('visualViewport', viewport);
      vi.stubGlobal('innerHeight', 800);

      render(
        <Modal
          title="Editar"
          busy={false}
          dockedForm={dockedForm}
          onDismiss={vi.fn()}
        >
          <input aria-label="Dirección" defaultValue="" />
          <textarea aria-label="Notas" defaultValue="Nota existente" />
        </Modal>,
      );
      const notes = screen.getByRole('textbox', { name: 'Notas' });
      const address = screen.getByRole('textbox', { name: 'Dirección' });
      notes.scrollIntoView = vi.fn();
      address.scrollIntoView = vi.fn();

      act(() => {
        notes.focus();
        viewport.height = 350;
        viewport.dispatchEvent(new Event('resize'));
        vi.advanceTimersByTime(32);
      });
      expect(notes.scrollIntoView).toHaveBeenCalledWith({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'instant',
      });
      expect(notes).toHaveValue('Nota existente');

      act(() => {
        address.focus();
        vi.advanceTimersByTime(32);
      });
      expect(address.scrollIntoView).toHaveBeenCalledTimes(1);
      expect(address).toHaveValue('');

      act(() => {
        viewport.dispatchEvent(new Event('scroll'));
        vi.advanceTimersByTime(32);
      });
      expect(address.scrollIntoView).toHaveBeenCalledTimes(1);
    },
  );

  it.each([false, true])(
    'adapta el modal al teclado (dockedForm: %s)',
    (dockedForm) => {
      const viewport = Object.assign(new EventTarget(), {
        height: 800,
        offsetTop: 0,
        scale: 1,
      });
      vi.stubGlobal('visualViewport', viewport);
      vi.stubGlobal('innerHeight', 800);

      const { unmount } = render(
        <Modal
          title="Editar"
          busy={false}
          dockedForm={dockedForm}
          onDismiss={vi.fn()}
        >
          <input aria-label="Nombre" />
        </Modal>,
      );
      const dialog = screen.getByRole('dialog');
      expect(dialog.style.getPropertyValue('--form-viewport-height')).toBe(
        '800px',
      );

      act(() => {
        viewport.height = 350;
        viewport.offsetTop = 80;
        viewport.dispatchEvent(new Event('resize'));
      });
      expect(dialog.style.getPropertyValue('--form-viewport-height')).toBe(
        '350px',
      );
      expect(dialog.style.getPropertyValue('--form-viewport-top')).toBe('80px');
      expect(dialog.style.getPropertyValue('--form-viewport-bottom')).toBe(
        '370px',
      );

      act(() => {
        viewport.scale = 2;
        viewport.dispatchEvent(new Event('resize'));
      });
      expect(dialog.style.getPropertyValue('--form-viewport-height')).toBe('');

      act(() => {
        viewport.scale = 1;
        viewport.height = 800;
        viewport.offsetTop = 0;
        viewport.dispatchEvent(new Event('scroll'));
      });
      expect(dialog.style.getPropertyValue('--form-viewport-height')).toBe(
        '800px',
      );
      expect(dialog.style.getPropertyValue('--form-viewport-bottom')).toBe(
        '0px',
      );
      unmount();
      expect(dialog.style.getPropertyValue('--form-viewport-height')).toBe('');
    },
  );
});
