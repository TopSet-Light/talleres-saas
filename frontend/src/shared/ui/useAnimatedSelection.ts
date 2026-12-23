import { useLayoutEffect, useRef } from 'react';
import './animated-selection.css';

/** Positions the selection behind controls of different widths, including scrollable rows. */
export function useAnimatedSelection<T extends HTMLElement = HTMLDivElement>(
  previousSelector?: string,
) {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;

    function setBounds(element: HTMLElement, prefix: string) {
      if (!group) return;
      group.style.setProperty(`${prefix}-left`, `${element.offsetLeft}px`);
      group.style.setProperty(
        `${prefix}-right`,
        `${group.clientWidth - element.offsetLeft - element.offsetWidth}px`,
      );
      group.style.setProperty(`${prefix}-top`, `${element.offsetTop}px`);
      group.style.setProperty(`${prefix}-height`, `${element.offsetHeight}px`);
    }

    function update() {
      if (!group) return;
      const active = group.querySelector<HTMLElement>(
        ':scope > [aria-pressed="true"], :scope > [aria-current="page"]',
      );
      if (!active || !active.offsetWidth || !active.offsetHeight) {
        group.dataset.selectionReady = 'false';
        return;
      }
      // A navigation can recreate the group. Seed the first transition from
      // the previously selected link in the new group's layout.
      const previousLink =
        !group.dataset.selectionReady && previousSelector
          ? group.querySelector<HTMLElement>(previousSelector)
          : null;
      if (previousLink && previousLink !== active && previousLink.offsetWidth) {
        setBounds(previousLink, '--selection-from');
        group.dataset.selectionFromPrevious = 'true';
      }
      const previous =
        previousLink?.offsetLeft ?? Number(group.dataset.selectionLeft);
      if (active.offsetLeft !== previous) {
        group.dataset.direction =
          active.offsetLeft < previous ? 'backward' : 'forward';
      }
      group.dataset.selectionLeft = String(active.offsetLeft);
      setBounds(active, '--selection');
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
