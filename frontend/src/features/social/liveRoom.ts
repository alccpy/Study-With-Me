import { Client } from '@stomp/stompjs';
import { freshAccessToken } from '../../services/http';
import type { TimerState } from '../productivity/timerState';
import { toLook, type Look } from '../character/look';

export type ActivityStatus = 'idle' | 'focus' | 'break';
export type ConnState = 'connecting' | 'live' | 'reconnecting' | 'closed';
/** What you may see of someone else's cat: how it looks, its name, where it is and what it is doing. Never its needs. */
export interface LiveCat { variantId: number; name: string; x: number; z: number; heading: number; state: string }
export interface LivePlayer { id: string; username: string; displayName: string; x: number; z: number; heading: number; moving: boolean; status: ActivityStatus; cat: LiveCat | null; look: Look | null }

export interface RoomEvent { id: string; type: string; roomId: string; senderId: string; timestamp: string; payload: Record<string, unknown> }

/** What your own timer says you are doing: focusing, on a break, or neither. */
export function activityStatus(t: Pick<TimerState, 'mode' | 'status' | 'phase'>): ActivityStatus {
  if (t.status !== 'RUNNING') return 'idle';
  if (t.mode === 'pomodoro') return t.phase === 'focus' ? 'focus' : 'break';
  return 'focus';
}

const isStatus = (s: unknown): s is ActivityStatus => s === 'idle' || s === 'focus' || s === 'break';
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const CAT_STATES = new Set(['IDLE', 'WALKING', 'SITTING', 'SLEEPING', 'EATING', 'DRINKING', 'GROOMING', 'STRETCHING', 'SCRATCHING', 'PLAYING', 'SEEKING_ATTENTION', 'BEING_PETTED']);
export function toCat(w: unknown): LiveCat | null {
  const c = (w ?? {}) as Record<string, unknown>;
  if (typeof c.variantId !== 'number' || !Number.isInteger(c.variantId) || c.variantId < 1 || c.variantId > 90) return null;
  if (typeof c.name !== 'string' || !c.name.trim() || typeof c.state !== 'string' || !CAT_STATES.has(c.state)) return null;
  return { variantId: c.variantId, name: c.name.slice(0, 40), x: num(c.x), z: num(c.z, 1.5), heading: num(c.heading), state: c.state };
}
interface WirePlayer { person?: { id?: string; username?: string; displayName?: string }; x?: unknown; z?: unknown; heading?: unknown; moving?: unknown; status?: unknown; cat?: unknown; look?: unknown }
const toPlayer = (w: WirePlayer): LivePlayer | null => (w.person?.id && w.person.username
  ? { id: w.person.id, username: w.person.username, displayName: w.person.displayName ?? w.person.username, x: num(w.x), z: num(w.z, 1.5), heading: num(w.heading), moving: w.moving === true, status: isStatus(w.status) ? w.status : 'idle', cat: toCat(w.cat), look: toLook(w.look) }
  : null);

/** Applies one server event to the set of people in the room (you are not in it: you are drawn locally). Pure, so it is easy to test. */
export function applyEvent(players: ReadonlyMap<string, LivePlayer>, e: RoomEvent, me: string): Map<string, LivePlayer> {
  const next = new Map(players);
  const p = e.payload ?? {};
  switch (e.type) {
    case 'room.state': {
      next.clear();
      for (const w of (Array.isArray(p.players) ? p.players : []) as WirePlayer[]) { const q = toPlayer(w); if (q && q.id !== me) next.set(q.id, q); }
      break;
    }
    case 'player.entered': { const q = toPlayer(p as WirePlayer); if (q && q.id !== me) next.set(q.id, q); break; }
    case 'player.left': next.delete(e.senderId); break;
    case 'room.member.left': next.delete(e.senderId); break;
    case 'player.position.updated': {
      const q = next.get(e.senderId);
      if (q) next.set(q.id, { ...q, x: num(p.x, q.x), z: num(p.z, q.z), heading: num(p.heading, q.heading), moving: p.moving === true });
      break;
    }
    case 'player.look.updated': {
      const q = next.get(e.senderId), l = toLook(p.look);
      if (q && l) next.set(q.id, { ...q, look: l });
      break;
    }
    case 'cat.state.updated': {
      const q = next.get(e.senderId), c = toCat(p);
      if (q && c) next.set(q.id, { ...q, cat: c });
      break;
    }
    case 'player.status.updated': {
      const q = next.get(e.senderId);
      if (q && isStatus(p.status)) next.set(q.id, { ...q, status: p.status });
      break;
    }
  }
  return next;
}

export function wsUrl(base = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '', loc: Pick<Location, 'protocol' | 'host'> = window.location): string {
  const origin = base || `${loc.protocol}//${loc.host}`;
  return origin.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
}

export interface LiveHandlers { onEvent: (e: RoomEvent) => void; onConn: (s: ConnState) => void; onRemoved: () => void }

/** One connection to one shared room. It reconnects by itself, with a fresh access token each time. */
export class LiveRoom {
  private client: Client;
  private closed = false;
  private status: ActivityStatus = 'idle';

  constructor(private roomId: string, private h: LiveHandlers) {
    this.client = new Client({
      brokerURL: wsUrl(), reconnectDelay: 3000, heartbeatIncoming: 25000, heartbeatOutgoing: 25000,
      beforeConnect: async () => {
        const t = await freshAccessToken();
        if (!t) { this.close(); return; }
        this.client.connectHeaders = { Authorization: `Bearer ${t}` };
      },
      onConnect: () => {
        // the private channel first, so the room's current state reaches us when we enter
        this.client.subscribe('/user/queue/notifications', (m) => this.receive(m.body));
        this.client.subscribe(`/topic/rooms/${roomId}`, (m) => this.receive(m.body));
        this.h.onConn('live');
        if (this.status !== 'idle') this.sendStatus(this.status);
      },
      onWebSocketClose: () => { if (!this.closed) this.h.onConn('reconnecting'); },
      onStompError: (f) => { if (/not in that room/i.test(f.headers.message ?? '')) { this.close(); this.h.onRemoved(); } },
    });
  }

  private receive(body: string) {
    let e: RoomEvent;
    try { e = JSON.parse(body); } catch { return; }
    if (e.type === 'room.removed' && e.roomId === this.roomId) { this.close(); this.h.onRemoved(); return; }
    if (e.roomId === this.roomId || e.type === 'room.state') this.h.onEvent(e);
  }

  connect() { this.h.onConn('connecting'); this.client.activate(); }
  close() { if (this.closed) return; this.closed = true; this.h.onConn('closed'); void this.client.deactivate(); }
  private send(dest: string, body: unknown) { if (this.client.connected) this.client.publish({ destination: `/app/rooms/${this.roomId}/${dest}`, body: JSON.stringify(body) }); }
  sendMove(x: number, z: number, heading: number, moving: boolean) { this.send('move', { x, z, heading, moving }); }
  sendCat(c: LiveCat) { this.send('cat', c); }
  sendPet(ownerId: string) { this.send('cat/pet', { ownerId }); }
  sendStatus(s: ActivityStatus) { this.status = s; this.send('status', { status: s }); }
}
