import { api } from '../../services/http';
import { toLook, type Look } from './look';

export async function getLook(): Promise<Look | null> {
  const r = await api<{ look?: unknown }>('/users/me/appearance');
  return toLook(r.look);
}
export async function saveLook(look: Look): Promise<Look> {
  const r = await api<{ look?: unknown }>('/users/me/appearance', { method: 'PUT', body: look });
  return toLook(r.look) ?? look;
}
