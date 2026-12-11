import { api } from '../../services/http';

export interface Person { id: string; username: string; displayName: string; avatarId: string | null; level: number; studyStreak: number }
export interface Friend { person: Person; since: string }
export interface FriendRequest { requestId: string; person: Person; createdAt: string }
export interface FriendList { friends: Friend[]; incoming: FriendRequest[]; outgoing: FriendRequest[] }
export interface Member { person: Person; role: 'host' | 'member'; joinedAt: string }
export interface Room { id: string; name: string; type: 'public' | 'private'; status: string; maximumMembers: number; memberCount: number; member: boolean; host: boolean; code: string | null; members: Member[] | null; theme: string }
export interface Invitation { id: string; roomId: string; roomName: string; from: Person; expiresAt: string }

export const ROOM_NAME_MAX = 40, MIN_ROOM_SIZE = 2, MAX_ROOM_SIZE = 8, DEFAULT_ROOM_SIZE = 8;

export const getFriends = () => api<FriendList>('/friends');
export const sendFriendRequest = (username: string) => api<{ status: 'pending' | 'accepted'; person: Person }>('/friends/requests', { method: 'POST', body: { username } });
export const answerFriendRequest = (id: string, action: 'accept' | 'decline') => api(`/friends/requests/${id}`, { method: 'PATCH', body: { action } });
export const removeFriend = (userId: string) => api(`/friends/${userId}`, { method: 'DELETE' });

export const getRooms = () => api<Room[]>('/rooms');
export const createRoom = (name: string, type: 'public' | 'private', maximumMembers: number, theme = 'study') => api<Room>('/rooms', { method: 'POST', body: { name, type, maximumMembers, theme } });
export const joinRoom = (id: string) => api<Room>(`/rooms/${id}/join`, { method: 'POST' });
export const joinByCode = (code: string) => api<Room>('/rooms/join-by-code', { method: 'POST', body: { code } });
export const leaveRoom = (id: string) => api(`/rooms/${id}/leave`, { method: 'POST' });
export const inviteToRoom = (id: string, username: string) => api<Invitation>(`/rooms/${id}/invitations`, { method: 'POST', body: { username } });
export const getInvitations = () => api<Invitation[]>('/invitations');
export const answerInvitation = (id: string, action: 'accept' | 'decline') => api(`/invitations/${id}`, { method: 'PATCH', body: { action } });

/** Plain-language text for the errors a person can cause here. */
export function explain(e: unknown): string {
  const x = e as { status?: number; code?: string; message?: string };
  switch (x.code) {
    case 'ROOM_FULL': return 'This room is full.';
    case 'NOT_FRIENDS': return 'You can only invite your friends.';
    case 'ALREADY_FRIENDS': return 'You are already friends.';
    case 'REQUEST_EXISTS': return 'You already sent a request to that user.';
    case 'ALREADY_MEMBER': return 'That user is already in the room.';
    case 'INVITE_EXISTS': return 'That user already has an invitation to this room.';
    case 'LIMIT_REACHED': return x.message ?? 'A limit was reached.';
    case 'INVALID_CODE': return 'That code is not valid, or it has expired.';
    case 'RATE_LIMITED': return 'Too many tries. Please wait a while and try again.';
  }
  if (x.status === 404) return x.message ?? 'Not found.';
  if (x.status === 400) return x.message ?? 'Please check what you entered.';
  return 'Something went wrong. Check your connection and try again.';
}
/** The codes people type are shown in capitals and never contain 0, O, 1 or I. */
export const normalizeCode = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');
export const getRoom = (id: string) => api<Room>(`/rooms/${id}`);
