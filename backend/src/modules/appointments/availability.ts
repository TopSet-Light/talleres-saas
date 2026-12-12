import { BadRequestException } from '@nestjs/common';
import type { WindowDto } from './dto';

export function minutes(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}
export function clock(value: number) {
  return [Math.floor(value / 60), value % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}
export function sortedWindows(windows: WindowDto[]) {
  const ordered = [...windows].sort(
    (a, b) => a.weekday - b.weekday || minutes(a.start) - minutes(b.start),
  );
  for (const [i, current] of ordered.entries()) {
    const previous = ordered[i - 1];
    if (
      current.start >= current.end ||
      (previous?.weekday === current.weekday && previous.end > current.start)
    ) {
      throw new BadRequestException(
        'Revisá las franjas invertidas o superpuestas.',
      );
    }
  }
  return ordered.map(({ weekday, start, end }) => ({ weekday, start, end }));
}

// Una franja libre admite cualquier inicio que deje lugar para la duración completa.
// Contar variaciones por minuto conserva los extremos [inicio, fin) aun con cupos múltiples.
export function freeRanges(
  windows: WindowDto[],
  capacity: number,
  bookings: { startMinute: number; endMinute: number }[],
  duration: number,
) {
  const changes = new Int32Array(1441);
  for (const { startMinute, endMinute } of bookings) {
    changes[startMinute]++;
    changes[endMinute]--;
  }
  for (let i = 1; i < 1440; i++) changes[i] += changes[i - 1];
  const ranges: { start: string; end: string }[] = [];
  for (const window of windows) {
    const end = minutes(window.end);
    let first = minutes(window.start);
    for (let i = first; i <= end; i++) {
      if (i < end && changes[i] < capacity) continue;
      if (i - first >= duration)
        ranges.push({ start: clock(first), end: clock(i) });
      first = i + 1;
    }
  }
  return ranges;
}
