import { describe, expect, it, vi } from 'vitest';
import { MEDIA_SITES, MediaWindows, type WindowLike } from './mediaWindows';

const win = (): WindowLike & { focus: ReturnType<typeof vi.fn> } => ({ closed: false, focus: vi.fn(), opener: {} });

describe('MediaWindows', () => {
  it('opens only the fixed YouTube and Spotify addresses', () => {
    expect(MEDIA_SITES.youtube.url).toBe('https://www.youtube.com/');
    expect(MEDIA_SITES.spotify.url).toBe('https://open.spotify.com/');
    const opener = vi.fn(() => win());
    const m = new MediaWindows(opener, () => {});
    expect(m.launch('youtube')).toBe(true);
    expect(opener).toHaveBeenCalledWith('https://www.youtube.com/', 'studyhaven-youtube', expect.stringContaining('popup'));
  });

  it('cuts the new window off from this page and reports it as open', () => {
    const w = win(); const seen: string[][] = [];
    const m = new MediaWindows(() => w, (k) => seen.push(k));
    m.launch('spotify');
    expect(w.opener).toBeNull();
    expect(seen).toEqual([['spotify']]);
  });

  it('reports a blocked pop-up', () => {
    const seen: string[][] = [];
    const m = new MediaWindows(() => null, (k) => seen.push(k));
    expect(m.launch('youtube')).toBe(false);
    expect(seen).toEqual([]);
  });

  it('brings an already open window to the front instead of opening another', () => {
    const w = win(); const opener = vi.fn(() => w);
    const m = new MediaWindows(opener, () => {});
    m.launch('youtube'); m.launch('youtube');
    expect(opener).toHaveBeenCalledTimes(1);
    expect(w.focus).toHaveBeenCalledTimes(1);
  });

  it('notices when the user closes the window, and only then', () => {
    const w = win(); const seen: string[][] = [];
    const m = new MediaWindows(() => w, (k) => seen.push(k));
    m.launch('youtube'); m.poll();
    expect(seen).toEqual([['youtube']]);
    w.closed = true; m.poll(); m.poll();
    expect(seen).toEqual([['youtube'], []]);
    expect(m.kinds()).toEqual([]);
  });

  it('opens a fresh window after the old one was closed', () => {
    const a = win(), b = win(); const list = [a, b]; const opener = vi.fn(() => list.shift()!);
    const m = new MediaWindows(opener, () => {});
    m.launch('youtube'); a.closed = true;
    expect(m.launch('youtube')).toBe(true);
    expect(opener).toHaveBeenCalledTimes(2);
  });
});
