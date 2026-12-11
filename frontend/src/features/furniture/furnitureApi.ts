import { api } from '../../services/http';

/** furniture goes in rooms; food, water and toys go on the cat. */
export type ItemKind = 'furniture' | 'food' | 'water' | 'toy';
export interface ShopItem { id: string; name: string; category: string; description: string; price: number; assetPath: string; width: number; depth: number; walkable: boolean; kind: ItemKind; effect: number; owned: boolean }
export interface OwnedItem { inventoryId: string; furnitureId: string; name: string; category: string; assetPath: string; width: number; depth: number; walkable: boolean; kind: ItemKind; effect: number; placed: boolean; placedInRoom: string | null; equipped: boolean }
export interface PlacedItem { inventoryId: string; furnitureId: string; name: string; assetPath: string; width: number; depth: number; walkable: boolean; x: number; z: number; rotationY: number }
export interface PlaceRequest { x: number; z: number; rotationY: number }

/** Where a layout lives: your own room, or a shared room you host. */
export type Where = { kind: 'personal' } | { kind: 'room'; roomId: string };

const base = (w: Where) => (w.kind === 'personal' ? '/users/me/room/furniture' : `/rooms/${w.roomId}/furniture`);

export const getShop = () => api<ShopItem[]>('/furniture');
export const getInventory = () => api<OwnedItem[]>('/inventory');
export const buyFurniture = (furnitureId: string) => api<{ inventoryId: string; furnitureId: string; coinsLeft: number }>('/furniture/purchase', { method: 'POST', body: { furnitureId } });
export const getLayout = (w: Where) => api<PlacedItem[]>(base(w));
export const placeItem = (w: Where, inventoryId: string, p: PlaceRequest) => api<PlacedItem>(`${base(w)}/${inventoryId}`, { method: 'PUT', body: p });
export const removeItem = (w: Where, inventoryId: string) => api(`${base(w)}/${inventoryId}`, { method: 'DELETE' });

export interface Equipped { furnitureId: string; name: string; assetPath: string; effect: number }
export interface CatItems { food: Equipped | null; water: Equipped | null; toy: Equipped | null }
export const getRoomTheme = () => api<{ theme: string }>('/users/me/room/theme');
export const setRoomTheme = (theme: string) => api<{ theme: string }>('/users/me/room/theme', { method: 'PUT', body: { theme } });
export const getCatItems = () => api<CatItems>('/cats/me/items');
/** Equip (an owned item id) or take off (null) the cat's food, water or toy. Fields left out stay as they are. */
export async function equipCatItems(change: Partial<Record<'food' | 'water' | 'toy', string | null>>) {
  const cat = await api<{ id: string }>('/cats/me');
  return api<CatItems>(`/cats/${cat.id}/items`, { method: 'PATCH', body: change });
}

export function explainFurniture(e: unknown): string {
  const x = e as { status?: number; code?: string; message?: string };
  switch (x.code) {
    case 'ALREADY_OWNED': return 'You already own this item.';
    case 'NOT_ENOUGH_COINS': return x.message ?? 'You do not have enough coins yet.';
    case 'OVERLAP': return 'Another item is in the way.';
  }
  if (x.status === 403) return 'Only the host can change this room.';
  if (x.status === 404) return x.message ?? 'Not found.';
  if (x.status === 400) return x.message ?? 'That does not fit there.';
  return 'Something went wrong. Check your connection and try again.';
}
