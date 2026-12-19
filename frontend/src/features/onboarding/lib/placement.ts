export type Box = { top: number; left: number; width: number; height: number };
type Size = { width: number; height: number };

const GAP = 14;
const MARGIN = 16;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Ubica la tarjeta junto al destino: a la derecha si es angosto y entra
 * (barra lateral), debajo si hay lugar y, si no, arriba (barra inferior móvil).
 */
export function placeCard(target: Box, card: Size, viewport: Size) {
  const right = target.left + target.width;
  const bottom = target.top + target.height;
  const centeredLeft = clamp(
    target.left + target.width / 2 - card.width / 2,
    MARGIN,
    viewport.width - card.width - MARGIN,
  );
  if (
    target.width < viewport.width / 3 &&
    right + GAP + card.width + MARGIN <= viewport.width
  )
    return {
      placement: 'right' as const,
      left: right + GAP,
      top: clamp(
        target.top + target.height / 2 - card.height / 2,
        MARGIN,
        viewport.height - card.height - MARGIN,
      ),
    };
  if (bottom + GAP + card.height + MARGIN <= viewport.height)
    return {
      placement: 'bottom' as const,
      left: centeredLeft,
      top: bottom + GAP,
    };
  return {
    placement: 'top' as const,
    left: centeredLeft,
    top: Math.max(MARGIN, target.top - GAP - card.height),
  };
}

/** Primer destino `data-tour` que se ve en pantalla. */
export function findTarget(targets: string[]) {
  for (const name of targets) {
    for (const element of document.querySelectorAll<HTMLElement>(
      `[data-tour="${name}"]`,
    )) {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return element;
    }
  }
  return null;
}
