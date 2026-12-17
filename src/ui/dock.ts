import { useCallback, useEffect, useState } from 'react';

/**
 * Pop-up windows (height, hole, fillet …) sit at the left edge like SolidWorks' PropertyManager instead
 * of on top of the model, and can be dragged by their title. The place is remembered per key.
 */
export interface DockPos {
  left: number;
  top: number;
}

const KEY = 'forma.dock';
export const DOCK_DEFAULT: DockPos = { left: 12, top: 72 };

function load(id: string): DockPos | null {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, DockPos>;
    const p = all[id];
    return p && Number.isFinite(p.left) && Number.isFinite(p.top) ? p : null;
  } catch {
    return null;
  }
}

function save(id: string, p: DockPos | null) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, DockPos>;
    if (p) all[id] = p;
    else delete all[id];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode: not remembered */
  }
}

/** Keeps a window of this size inside the screen. */
export function clampDock(p: DockPos, w: number, h: number): DockPos {
  const W = typeof window === 'undefined' ? 1920 : window.innerWidth;
  const H = typeof window === 'undefined' ? 1080 : window.innerHeight;
  return { left: Math.round(Math.min(Math.max(p.left, 4), Math.max(4, W - w - 4))), top: Math.round(Math.min(Math.max(p.top, 60), Math.max(60, H - Math.min(h, 120)))) };
}

/** Position of a docked window and the pointer-down handler for its title bar (double click: back to the edge). */
export function useDock(id: string) {
  const [pos, setPos] = useState<DockPos>(() => load(id) ?? DOCK_DEFAULT);
  useEffect(() => setPos(load(id) ?? DOCK_DEFAULT), [id]);
  const onGrab = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, select, textarea')) return;
      const box = (e.currentTarget.closest('[data-dock]') as HTMLElement | null) ?? e.currentTarget;
      const r = box.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      e.preventDefault();
      let last = pos;
      const move = (ev: PointerEvent) => {
        last = clampDock({ left: ev.clientX - dx, top: ev.clientY - dy }, r.width, r.height);
        setPos(last);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        save(id, last);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    },
    [id, pos],
  );
  const reset = useCallback(() => {
    save(id, null);
    setPos(DOCK_DEFAULT);
  }, [id]);
  return { pos, onGrab, reset };
}
