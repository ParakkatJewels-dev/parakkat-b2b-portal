import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { PiBedBold } from 'react-icons/pi';

const SIZE = 60;
const EDGE = 12;

/**
 * Phones: a round button with the number of rooms picked, at the right edge halfway down.
 * It can be dragged anywhere and settles against the nearer side; a tap opens Review & Book.
 */
export function CartBubble({ count, onOpen }: { count: number; onOpen: () => void }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ dx: number; dy: number; startX: number; startY: number; moved: boolean } | null>(null);

  // Starts at the right edge, centred top to bottom.
  useEffect(() => {
    setPos({ x: window.innerWidth - SIZE - EDGE, y: Math.round(window.innerHeight / 2 - SIZE / 2) });
  }, []);

  const clamp = (x: number, y: number) => ({
    x: Math.min(Math.max(EDGE, x), window.innerWidth - SIZE - EDGE),
    y: Math.min(Math.max(80, y), window.innerHeight - SIZE - 110),
  });

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (!pos) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, startX: e.clientX, startY: e.clientY, moved: false };
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) > 6) {
      d.moved = true;
      setDragging(true);
    }
    if (d.moved) setPos(clamp(e.clientX - d.dx, e.clientY - d.dy));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d || !pos) return;
    if (!d.moved) {
      onOpen();
      return;
    }
    // Settles against the nearer side.
    setPos(clamp(pos.x + SIZE / 2 < window.innerWidth / 2 ? EDGE : window.innerWidth - SIZE - EDGE, pos.y));
  };

  if (!pos) return null;
  return (
    <button
      type="button"
      aria-label={`Review & Book, ${count} room${count === 1 ? '' : 's'} picked`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (drag.current = null)}
      style={{ left: pos.x, top: pos.y, width: SIZE, height: SIZE }}
      className={`fixed z-[45] flex touch-none select-none items-center justify-center rounded-full border-4 border-white bg-[#eef36b] text-[#151515] shadow-[0_8px_24px_rgba(0,0,0,0.22)] dark:border-[#151515] md:hidden ${dragging ? '' : 'transition-[left,top] duration-200'}`}
    >
      <PiBedBold aria-hidden className="h-6 w-6" />
      <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white bg-[#151515] px-1 text-xs font-bold text-white dark:border-[#151515]">{count}</span>
    </button>
  );
}
