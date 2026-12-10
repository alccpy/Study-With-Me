// Only recognised YouTube / Spotify links are accepted, and the embed URL is always rebuilt from the extracted ID,
// so pasted text can never choose the iframe's host or add query parameters.
export type Embed =
  | { kind: 'youtube'; video?: string; list?: string }
  | { kind: 'spotify'; type: 'playlist' | 'album' | 'track' | 'episode' | 'show' | 'artist'; id: string };

const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);
const VIDEO = /^[A-Za-z0-9_-]{11}$/, LIST = /^[A-Za-z0-9_-]{10,64}$/, SPOT = /^[A-Za-z0-9]{22}$/;
const SPOT_TYPES = ['playlist', 'album', 'track', 'episode', 'show', 'artist'] as const;

export function parseEmbed(input: string): Embed | null {
  const text = input.trim();
  if (!text || text.length > 300) return null;
  const uri = /^spotify:(playlist|album|track|episode|show|artist):([A-Za-z0-9]+)$/.exec(text);
  if (uri) return SPOT.test(uri[2]) ? { kind: 'spotify', type: uri[1] as Embed extends never ? never : (typeof SPOT_TYPES)[number], id: uri[2] } : null;
  let u: URL;
  try { u = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'open.spotify.com') {
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts[0]?.startsWith('intl-')) parts.shift();
    if (parts[0] === 'embed') parts.shift();
    const [type, id] = parts;
    if ((SPOT_TYPES as readonly string[]).includes(type) && SPOT.test(id ?? '')) return { kind: 'spotify', type: type as (typeof SPOT_TYPES)[number], id };
    return null;
  }
  if (host === 'youtu.be') {
    const id = u.pathname.split('/')[1] ?? '';
    return VIDEO.test(id) ? { kind: 'youtube', video: id } : null;
  }
  if (!YT_HOSTS.has(host)) return null;
  const list = u.searchParams.get('list') ?? undefined;
  const parts = u.pathname.split('/').filter(Boolean);
  let video: string | undefined;
  if (parts[0] === 'watch') video = u.searchParams.get('v') ?? undefined;
  else if (parts[0] === 'embed' && parts[1] && parts[1] !== 'videoseries') video = parts[1];
  else if (parts[0] !== 'playlist' && !(parts[0] === 'embed' && parts[1] === 'videoseries')) return null;
  if (video && !VIDEO.test(video)) return null;
  if (list && !LIST.test(list)) return null;
  if (!video && !list) return null;
  return { kind: 'youtube', video, list };
}

export function embedSrc(e: Embed): string {
  if (e.kind === 'spotify') return `https://open.spotify.com/embed/${e.type}/${e.id}`;
  const q = new URLSearchParams({ rel: '0', playsinline: '1' });
  if (e.list) q.set('list', e.list);
  return `https://www.youtube-nocookie.com/embed/${e.video ?? 'videoseries'}?${q.toString()}`;
}
