import { describe, expect, it } from 'vitest';
import { activityStatus, applyEvent, wsUrl, type LivePlayer, type RoomEvent } from './liveRoom';

const ev = (type: string, senderId: string, payload: Record<string, unknown> = {}): RoomEvent => ({ id: 'e', type, roomId: 'r', senderId, timestamp: '', payload });
const person = (id: string, username = id) => ({ id, username, displayName: username });
const none = new Map<string, LivePlayer>();

describe('applyEvent', () => {
  it('room.state replaces everything and leaves you out', () => {
    const m = applyEvent(new Map([['old', { id: 'old' } as LivePlayer]]), ev('room.state', 'me', { players: [{ person: person('me'), x: 1, z: 1 }, { person: person('b'), x: 2, z: -1, heading: 0.5, moving: true, status: 'focus' }] }), 'me');
    expect([...m.keys()]).toEqual(['b']); expect(m.get('b')).toMatchObject({ x: 2, z: -1, moving: true, status: 'focus' });
  });
  it('a person entering is added; you entering is ignored', () => {
    expect(applyEvent(none, ev('player.entered', 'b', { person: person('b', 'bee'), x: 0, z: 1.5 }), 'me').get('b')?.username).toBe('bee');
    expect(applyEvent(none, ev('player.entered', 'me', { person: person('me') }), 'me').size).toBe(0);
  });
  it('moves and statuses update only people who are here', () => {
    const here = applyEvent(none, ev('player.entered', 'b', { person: person('b') }), 'me');
    const moved = applyEvent(here, ev('player.position.updated', 'b', { x: 3, z: 2, heading: 1, moving: true }), 'me');
    expect(moved.get('b')).toMatchObject({ x: 3, z: 2, heading: 1, moving: true });
    expect(applyEvent(moved, ev('player.status.updated', 'b', { status: 'break' }), 'me').get('b')?.status).toBe('break');
    expect(applyEvent(moved, ev('player.status.updated', 'b', { status: 'flying' }), 'me').get('b')?.status).toBe('idle');
    expect(applyEvent(none, ev('player.position.updated', 'ghost', { x: 1, z: 1 }), 'me').size).toBe(0);
  });
  it('leaving removes the person, and bad numbers fall back', () => {
    const here = applyEvent(none, ev('player.entered', 'b', { person: person('b') }), 'me');
    expect(applyEvent(here, ev('player.left', 'b'), 'me').size).toBe(0);
    expect(applyEvent(here, ev('room.member.left', 'b'), 'me').size).toBe(0);
    expect(applyEvent(here, ev('player.position.updated', 'b', { x: 'NaN', z: null }), 'me').get('b')).toMatchObject({ x: 0, z: 1.5 });
  });
  it('does not change the map it was given', () => {
    const here = applyEvent(none, ev('player.entered', 'b', { person: person('b') }), 'me');
    applyEvent(here, ev('player.left', 'b'), 'me'); expect(here.size).toBe(1);
  });
});

describe('activityStatus', () => {
  it('maps the timer to what others see', () => {
    expect(activityStatus({ mode: 'pomodoro', status: 'RUNNING', phase: 'focus' })).toBe('focus');
    expect(activityStatus({ mode: 'pomodoro', status: 'RUNNING', phase: 'short' })).toBe('break');
    expect(activityStatus({ mode: 'pomodoro', status: 'RUNNING', phase: 'long' })).toBe('break');
    expect(activityStatus({ mode: 'stopwatch', status: 'RUNNING', phase: 'focus' })).toBe('focus');
    expect(activityStatus({ mode: 'pomodoro', status: 'PAUSED', phase: 'focus' })).toBe('idle');
    expect(activityStatus({ mode: 'countdown', status: 'IDLE', phase: 'focus' })).toBe('idle');
  });
});

describe('wsUrl', () => {
  const loc = { protocol: 'https:', host: 'app.example.com' };
  it('uses the page origin by default and the API address when set', () => {
    expect(wsUrl('', loc)).toBe('wss://app.example.com/ws');
    expect(wsUrl('http://localhost:8080', loc)).toBe('ws://localhost:8080/ws');
    expect(wsUrl('https://api.example.com/', loc)).toBe('wss://api.example.com/ws');
  });
});
