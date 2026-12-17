import { type RefObject, useLayoutEffect } from 'react';

export function useFormViewport(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  useLayoutEffect(() => {
    const element = ref.current;
    const viewport = window.visualViewport;
    if (!enabled || !element || !viewport) return;

    const updateViewport = () => {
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
      element.style.setProperty('--form-viewport-bottom', `${bottom}px`);
    };
    updateViewport();
    viewport.addEventListener('resize', updateViewport);
    viewport.addEventListener('scroll', updateViewport);
    return () => {
      viewport.removeEventListener('resize', updateViewport);
      viewport.removeEventListener('scroll', updateViewport);
    };
  }, [enabled, ref]);
}
