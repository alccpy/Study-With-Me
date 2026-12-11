export interface Pos { left: number; top: number }
export interface Box { width: number; height: number }

/** Keeps a box fully inside the window (an 8px margin from every edge when there is room). */
export function clampPos(pos: Pos, box: Box, view: Box, margin = 8): Pos {
  const maxLeft = Math.max(0, view.width - box.width - margin);
  const maxTop = Math.max(0, view.height - box.height - margin);
  return {
    left: Math.min(Math.max(pos.left, Math.min(margin, maxLeft)), maxLeft),
    top: Math.min(Math.max(pos.top, Math.min(margin, maxTop)), maxTop),
  };
}

const KEY = 'studyhaven.musicPlayerPos';

export function loadPos(): Pos | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Pos>;
    return typeof v.left === 'number' && typeof v.top === 'number' && Number.isFinite(v.left) && Number.isFinite(v.top) ? { left: v.left, top: v.top } : null;
  } catch { return null; }
}

export function savePos(pos: Pos | null): void {
  try {
    if (pos) localStorage.setItem(KEY, JSON.stringify(pos)); else localStorage.removeItem(KEY);
  } catch { /* storage can be unavailable; the position just is not remembered */ }
}
