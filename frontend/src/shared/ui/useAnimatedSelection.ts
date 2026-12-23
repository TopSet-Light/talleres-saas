import { useLayoutEffect, useRef } from 'react';
import './animated-selection.css';

/** Positions the selection behind controls of different widths, including scrollable rows. */
export function useAnimatedSelection<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;

    function update() {
      if (!group) return;
      const active = group.querySelector<HTMLElement>(
        ':scope > [aria-pressed="true"], :scope > [aria-current="page"]',
      );
      if (!active || !active.offsetWidth || !active.offsetHeight) {
        group.dataset.selectionReady = 'false';
        return;
      }
      const previous = Number(group.dataset.selectionLeft);
      if (active.offsetLeft !== previous) {
        group.dataset.direction =
          active.offsetLeft < previous ? 'backward' : 'forward';
      }
      group.dataset.selectionLeft = String(active.offsetLeft);
      group.style.setProperty('--selection-left', `${active.offsetLeft}px`);
      group.style.setProperty(
        '--selection-right',
        `${group.clientWidth - active.offsetLeft - active.offsetWidth}px`,
      );
      group.style.setProperty('--selection-top', `${active.offsetTop}px`);
      group.style.setProperty('--selection-height', `${active.offsetHeight}px`);
      group.dataset.selectionReady = 'true';
    }

    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(group);
    for (const child of group.children) observer.observe(child);
    return () => observer.disconnect();
  });

  return ref;
}
