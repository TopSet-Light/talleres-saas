import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import type { WorkOrderCard, WorkOrderStatus } from '../api/work-orders';

type Gesture = {
  order: WorkOrderCard;
  handle: HTMLButtonElement;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  dragging: boolean;
  over?: WorkOrderStatus;
};

function destination({ order, x, y }: Gesture) {
  const column = document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>('[data-board-status]');
  return order.allowedTransitions.find(
    (status) => status === column?.dataset.boardStatus,
  );
}

export function useBoardDrag(
  onDrop: (order: WorkOrderCard, status: WorkOrderStatus) => void,
) {
  const gesture = useRef<Gesture>(null);
  const frame = useRef(0);
  const suppressClick = useRef(false);
  const preview = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{
    order: WorkOrderCard;
    over?: WorkOrderStatus;
  }>();

  const reset = useCallback(() => {
    const current = gesture.current;
    gesture.current = null;
    cancelAnimationFrame(frame.current);
    if (current?.handle.hasPointerCapture?.(current.pointerId)) {
      current.handle.releasePointerCapture(current.pointerId);
    }
    setDrag(undefined);
  }, []);

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && gesture.current) reset();
    }
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
      cancelAnimationFrame(frame.current);
    };
  }, [reset]);

  function track() {
    const current = gesture.current;
    if (!current) return;
    const edge = 80;
    const board = current.handle.closest('.work-order-columns-board');
    if (board && board.scrollWidth > board.clientWidth) {
      const rect = board.getBoundingClientRect();
      const delta =
        current.x < rect.left + edge
          ? current.x - rect.left - edge
          : Math.max(0, current.x - rect.right + edge);
      if (delta) board.scrollLeft += Math.round(delta / 5);
    }
    const distance =
      current.y < edge
        ? current.y - edge
        : Math.max(0, current.y - window.innerHeight + edge);
    if (distance) window.scrollBy(0, Math.round(distance / 5));
    if (preview.current) {
      const x = Math.max(
        8,
        Math.min(
          current.x + 12,
          window.innerWidth - preview.current.offsetWidth - 8,
        ),
      );
      const y = Math.max(
        8,
        Math.min(
          current.y + 12,
          window.innerHeight - preview.current.offsetHeight - 8,
        ),
      );
      preview.current.style.transform = `translate(${x}px, ${y}px)`;
    }
    const over = destination(current);
    if (current.over !== over) {
      current.over = over;
      setDrag({ order: current.order, over });
    }
    frame.current = requestAnimationFrame(track);
  }

  function start(event: PointerEvent<HTMLButtonElement>, order: WorkOrderCard) {
    if (event.button !== 0 || gesture.current) return;
    suppressClick.current = false;
    const handle = event.currentTarget;
    gesture.current = {
      order,
      handle,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      dragging: false,
    };
    handle.setPointerCapture?.(event.pointerId);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.x = event.clientX;
    current.y = event.clientY;
    if (
      !current.dragging &&
      Math.hypot(current.x - current.startX, current.y - current.startY) >= 6
    ) {
      current.dragging = true;
      suppressClick.current = true;
      setDrag({ order: current.order });
      frame.current = requestAnimationFrame(track);
    }
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.x = event.clientX;
    current.y = event.clientY;
    const status = current.dragging ? destination(current) : undefined;
    reset();
    if (status) onDrop(current.order, status);
  }

  function cancel(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.pointerId === event.pointerId) reset();
  }

  function ignoreClick(detail: number) {
    return detail > 0 && suppressClick.current;
  }

  return { drag, preview, start, move, end, cancel, ignoreClick };
}
