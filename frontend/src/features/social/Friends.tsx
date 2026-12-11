import { useCallback, useEffect, useState } from 'react';
import { Button, Card } from '../../components/ui';
import { THEMES } from '../room/themes';
import {
  answerFriendRequest, answerInvitation, createRoom, explain, getFriends, getInvitations, getRooms, inviteToRoom, joinByCode, joinRoom, leaveRoom, normalizeCode, removeFriend, sendFriendRequest,
  DEFAULT_ROOM_SIZE, MAX_ROOM_SIZE, MIN_ROOM_SIZE, ROOM_NAME_MAX, type FriendList, type Invitation, type Person, type Room,
} from './socialApi';

const who = (p: Person) => (p.displayName && p.displayName !== p.username ? `${p.displayName} (@${p.username})` : `@${p.username}`);
const EMPTY: FriendList = { friends: [], incoming: [], outgoing: [] };

export default function Friends() {
  const [fl, setFl] = useState<FriendList>(EMPTY);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      const [f, r, i] = await Promise.all([getFriends(), getRooms(), getInvitations()]);
      setFl(f); setRooms(r); setInvites(i); setLoadError(false);
    } catch { setLoadError(true); }
    setLoaded(true);
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  /** Runs an action, shows its outcome in plain words, then refreshes the lists. */
  const act = async <T,>(fn: () => Promise<T>, okText: string | ((r: T) => string)) => {
    setNote(null);
    try { const r = await fn(); setNote({ ok: true, text: typeof okText === 'string' ? okText : okText(r) }); } catch (e) { setNote({ ok: false, text: explain(e) }); }
    await reload();
  };

  const [username, setUsername] = useState('');
  const [roomName, setRoomName] = useState(''), [roomType, setRoomType] = useState<'public' | 'private'>('public'), [roomSize, setRoomSize] = useState(DEFAULT_ROOM_SIZE), [roomLook, setRoomLook] = useState('study');
  const [code, setCode] = useState('');
  const mine = rooms.filter((r) => r.member), others = rooms.filter((r) => !r.member);

  return (
    <>
      <h1>Friends</h1>
      {note && <p role="status" className={note.ok ? 'social-note' : 'error'}>{note.text}</p>}
      {loadError && <p role="alert" className="error">Could not load your friends and rooms. <Button variant="secondary" onClick={() => void reload()}>Try again</Button></p>}

      <Card title="Add a friend">
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const u = username.trim(); if (!u) return; void act(async () => { const r = await sendFriendRequest(u); setUsername(''); return r; }, (r) => (r.status === 'accepted' ? `You are now friends with @${u}.` : `Request sent to @${u}.`)); }}>
          <label>Username<input value={username} maxLength={40} onChange={(e) => setUsername(e.target.value)} placeholder="Their exact username" /></label>
          <Button type="submit" disabled={!username.trim()}>Send request</Button>
        </form>
        <p className="muted small">You need their exact username. Users cannot be searched or browsed.</p>
      </Card>

      {(fl.incoming.length > 0 || invites.length > 0) && (
        <Card title="Waiting for you">
          <ul className="plain-list">
            {fl.incoming.map((r) => (
              <li key={r.requestId}><span>{who(r.person)} wants to be your friend</span>
                <Button onClick={() => void act(() => answerFriendRequest(r.requestId, 'accept'), `You are now friends with @${r.person.username}.`)}>Accept</Button>
                <Button variant="secondary" onClick={() => void act(() => answerFriendRequest(r.requestId, 'decline'), 'Request declined.')}>Decline</Button></li>
            ))}
            {invites.map((i) => (
              <li key={i.id}><span>{who(i.from)} invited you to <b>{i.roomName}</b></span>
                <Button onClick={() => void act(() => answerInvitation(i.id, 'accept'), `You joined ${i.roomName}.`)}>Join</Button>
                <Button variant="secondary" onClick={() => void act(() => answerInvitation(i.id, 'decline'), 'Invitation declined.')}>Decline</Button></li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={`Your friends (${fl.friends.length})`}>
        {!loaded ? <p className="muted">Loading…</p> : fl.friends.length === 0 ? <p className="muted">No friends yet. Send a request with their username.</p> : (
          <ul className="plain-list">
            {fl.friends.map((f) => (
              <li key={f.person.id}><span>{who(f.person)} · level {f.person.level} · {f.person.studyStreak}-day streak</span>
                <Button variant="secondary" aria-label={`Remove ${f.person.username}`} onClick={() => { if (window.confirm(`Remove @${f.person.username} from your friends?`)) void act(() => removeFriend(f.person.id), 'Friend removed.'); }}>Remove</Button></li>
            ))}
          </ul>
        )}
        {fl.outgoing.length > 0 && (
          <>
            <h3>Requests you sent</h3>
            <ul className="plain-list">
              {fl.outgoing.map((r) => (
                <li key={r.requestId}><span>{who(r.person)} · waiting for an answer</span>
                  <Button variant="secondary" aria-label={`Cancel request to ${r.person.username}`} onClick={() => void act(() => removeFriend(r.person.id), 'Request cancelled.')}>Cancel</Button></li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card title="Create a room">
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const n = roomName.trim(); if (!n) return; void act(async () => { await createRoom(n, roomType, roomSize, roomLook); setRoomName(''); }, `Room “${n}” created.`); }}>
          <label>Room name<input value={roomName} maxLength={ROOM_NAME_MAX} onChange={(e) => setRoomName(e.target.value)} /></label>
          <label>Type
            <select value={roomType} onChange={(e) => setRoomType(e.target.value as 'public' | 'private')}>
              <option value="public">Public (anyone can join)</option><option value="private">Private (invitation or code)</option>
            </select>
          </label>
          <label>Look
            <select value={roomLook} onChange={(e) => setRoomLook(e.target.value)}>
              {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label>People up to
            <select value={roomSize} onChange={(e) => setRoomSize(+e.target.value)}>
              {Array.from({ length: MAX_ROOM_SIZE - MIN_ROOM_SIZE + 1 }, (_, i) => MIN_ROOM_SIZE + i).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <Button type="submit" disabled={!roomName.trim()}>Create room</Button>
        </form>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const c = normalizeCode(code); if (!c) return; void act(async () => { await joinByCode(c); setCode(''); }, 'You joined the room.'); }}>
          <label>Join with a code<input value={code} maxLength={12} onChange={(e) => setCode(e.target.value)} placeholder="Room or invitation code" autoCapitalize="characters" /></label>
          <Button type="submit" variant="secondary" disabled={!normalizeCode(code)}>Join</Button>
        </form>
      </Card>

      <Card title={`Your rooms (${mine.length})`}>
        {!loaded ? <p className="muted">Loading…</p> : mine.length === 0 ? <p className="muted">You are not in any room.</p> : (
          <ul className="rooms">{mine.map((r) => <RoomItem key={r.id} room={r} friends={fl} act={act} />)}</ul>
        )}
      </Card>

      <Card title="Public rooms">
        {!loaded ? <p className="muted">Loading…</p> : others.length === 0 ? <p className="muted">No public rooms to join right now.</p> : (
          <ul className="rooms">
            {others.map((r) => (
              <li key={r.id}><div><b>{r.name}</b> <span className="muted small">{r.memberCount} of {r.maximumMembers} people</span></div>
                <Button disabled={r.memberCount >= r.maximumMembers} onClick={() => void act(() => joinRoom(r.id), `You joined ${r.name}.`)}>{r.memberCount >= r.maximumMembers ? 'Full' : 'Join'}</Button></li>
            ))}
          </ul>
        )}
      </Card>
      <p><Button variant="secondary" onClick={() => void reload()}>Refresh</Button></p>
    </>
  );
}

function RoomItem({ room: r, friends, act }: { room: Room; friends: FriendList; act: (fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  const [friend, setFriend] = useState('');
  const inRoom = new Set((r.members ?? []).map((m) => m.person.username));
  const invitable = friends.friends.filter((f) => !inRoom.has(f.person.username));
  return (
    <li>
      <div>
        <b>{r.name}</b> <span className="muted small">{r.type === 'private' ? 'Private' : 'Public'} · {r.memberCount} of {r.maximumMembers} people</span>
        {r.code && <div className="small">Room code: <code>{r.code}</code></div>}
        <ul className="members" aria-label={`People in ${r.name}`}>
          {(r.members ?? []).map((m) => <li key={m.person.id}>{who(m.person)}{m.role === 'host' ? ' · host' : ''}</li>)}
        </ul>
      </div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (friend) void act(async () => { await inviteToRoom(r.id, friend); setFriend(''); }, `Invitation sent to @${friend}.`); }}>
        <label>Invite a friend
          <select value={friend} onChange={(e) => setFriend(e.target.value)} disabled={invitable.length === 0}>
            <option value="">{invitable.length ? 'Choose…' : 'No friends to invite'}</option>
            {invitable.map((f) => <option key={f.person.id} value={f.person.username}>{who(f.person)}</option>)}
          </select>
        </label>
        <Button type="submit" variant="secondary" disabled={!friend}>Invite</Button>
      </form>
      <Button variant="secondary" aria-label={`Leave ${r.name}`} onClick={() => { if (window.confirm(`Leave ${r.name}?${r.host && r.memberCount > 1 ? ' Hosting passes to the person who has been here longest.' : ''}`)) void act(() => leaveRoom(r.id), `You left ${r.name}.`); }}>Leave</Button>
    </li>
  );
}
