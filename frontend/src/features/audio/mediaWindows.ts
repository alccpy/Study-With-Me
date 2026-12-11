export type MediaKind = 'youtube' | 'spotify';

/** Only these two real sites can be opened. The address is fixed here; nothing the user types ever reaches window.open. */
export const MEDIA_SITES: Record<MediaKind, { name: string; url: string }> = {
  youtube: { name: 'YouTube', url: 'https://www.youtube.com/' },
  spotify: { name: 'Spotify', url: 'https://open.spotify.com/' },
};

export const WINDOW_FEATURES = 'popup=yes,width=560,height=780,left=80,top=60,resizable=yes,scrollbars=yes';

export interface WindowLike { closed: boolean; focus: () => void; opener?: unknown }

/**
 * Keeps track of the separate YouTube / Spotify windows. The windows belong to the sites, so the game cannot read them;
 * it only learns whether each one is still open (the one thing the browser allows) so it can pause its own sound meanwhile.
 */
export class MediaWindows {
  private open = new Map<MediaKind, WindowLike>();
  constructor(private opener: (url: string, name: string, features: string) => WindowLike | null, private onChange: (open: MediaKind[]) => void) {}

  /** Opens the site, or brings its window to the front if it is already open. Returns false when the browser blocked the pop-up. */
  launch(kind: MediaKind): boolean {
    const existing = this.open.get(kind);
    if (existing && !existing.closed) { existing.focus(); return true; }
    const w = this.opener(MEDIA_SITES[kind].url, `studyhaven-${kind}`, WINDOW_FEATURES);
    if (!w) return false;
    try { w.opener = null; } catch { /* the site is then allowed to see this page; nothing else depends on it */ }
    this.open.set(kind, w);
    this.onChange(this.kinds());
    return true;
  }

  /** Called every second or so: drops windows the user has closed. */
  poll(): void {
    let changed = false;
    for (const [k, w] of this.open) if (w.closed) { this.open.delete(k); changed = true; }
    if (changed) this.onChange(this.kinds());
  }

  kinds(): MediaKind[] { return Array.from(this.open.keys()); }
}
