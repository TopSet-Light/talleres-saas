import { type RefObject, useLayoutEffect } from 'react';

export function useFormViewport(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  useLayoutEffect(() => {
    const element = ref.current;
    const viewport = window.visualViewport;
    if (!enabled || !element || !viewport) return;
    let focusFrame = 0;

    const clearViewport = () => {
      element.style.removeProperty('--form-offset-top');
      element.style.removeProperty('--form-viewport-top');
      element.style.removeProperty('--form-viewport-height');
      element.style.removeProperty('--form-viewport-bottom');
    };

    const updateViewport = () => {
      // El zoom manual reduce el viewport visible sin abrir el teclado.
      if (Math.abs(viewport.scale - 1) > 0.01) {
        clearViewport();
        return;
      }
      const viewportTop = Math.max(0, viewport.offsetTop);
      if (element.tagName === 'FORM') {
        const top = Math.max(
          0,
          element.getBoundingClientRect().top - viewport.offsetTop,
        );
        element.style.setProperty('--form-offset-top', top + 'px');
      }
      const bottom = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      );
      element.style.setProperty(
        '--form-viewport-height',
        `${viewport.height}px`,
      );
      element.style.setProperty('--form-viewport-top', `${viewportTop}px`);
      element.style.setProperty('--form-viewport-bottom', `${bottom}px`);
    };

    const revealFocusedField = () => {
      window.cancelAnimationFrame(focusFrame);
      if (
        Math.abs(viewport.scale - 1) > 0.01 ||
        viewport.height >= window.innerHeight
      )
        return;

      // Esperar a que se aplique la nueva altura del formulario antes de
      // desplazar el campo: iOS puede haberlo enfocado con la altura anterior.
      focusFrame = window.requestAnimationFrame(() => {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          element.contains(active) &&
          active.matches('input, textarea, [contenteditable="true"]')
        ) {
          active.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior: 'instant',
          });
        }
      });
    };

    const resizeViewport = () => {
      updateViewport();
      revealFocusedField();
    };

    updateViewport();
    viewport.addEventListener('resize', resizeViewport);
    viewport.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', resizeViewport);
    element.addEventListener('focusin', revealFocusedField);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      viewport.removeEventListener('resize', resizeViewport);
      viewport.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', resizeViewport);
      element.removeEventListener('focusin', revealFocusedField);
      clearViewport();
    };
  }, [enabled, ref]);
}
