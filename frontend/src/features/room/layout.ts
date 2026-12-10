import { boxAt, type Box, type Interactable } from './spatial';

export const ROOM = { w: 10, d: 8, h: 3.2 };
export const BOUNDS: Box = boxAt(0, 0, ROOM.w, ROOM.d);
export const PLAYER_RADIUS = 0.3;
export const PLAYER_START = { x: 0, z: 1.5 };

/** Furniture footprints (x, z, width, depth) that block the player. Back wall is at z = -4; window wall faces +Z. */
export const COLLIDERS: Box[] = [
  boxAt(-2.5, -3.3, 2.2, 0.9),   // desk
  boxAt(3.6, -3.6, 1.8, 0.6),    // bookshelf
  boxAt(-4.4, -3.4, 0.6, 0.6),   // floor lamp
  boxAt(4.3, 1.2, 1.0, 1.0),     // cat tree (static furniture; cat arrives in Phase 4)
  boxAt(-4.4, 2.6, 0.7, 0.7),    // plant
  boxAt(1.2, 3.6, 0.5, 0.5),     // food bowl
  boxAt(1.9, 3.6, 0.5, 0.5),     // water bowl
];

export type InteractionId = 'chair' | 'lamp' | 'curtains' | 'computer' | 'bookshelf';
export interface RoomInteractable extends Interactable { id: InteractionId; label: string }

export const INTERACTABLES: RoomInteractable[] = [
  { id: 'chair', x: -2.5, z: -2.5, radius: 1.1, label: 'Sit at the desk' },
  { id: 'computer', x: -2.5, z: -2.5, radius: 1.1, label: 'Use the computer' },
  { id: 'lamp', x: -4.4, z: -2.6, radius: 1.3, label: 'Toggle the lamp' },
  { id: 'bookshelf', x: 3.6, z: -2.8, radius: 1.3, label: 'Browse the bookshelf' },
  { id: 'curtains', x: 0, z: -3.1, radius: 1.6, label: 'Open or close the curtains' },
];

export const SEAT = { x: -2.5, z: -2.45 };

/* ---------- cat world (Phase 4) ---------- */
export const FOOD_BOWL = { x: 1.2, z: 3.6, approach: { x: 1.2, z: 3.05 } };
export const WATER_BOWL = { x: 1.9, z: 3.6, approach: { x: 1.9, z: 3.05 } };
export const CAT_START = { x: 2.5, z: 1.5 };

/** Where a cat toy lies (Phase 10d); moved to the nearest free spot if a placed item is in the way. */
export const TOY_SPOT = { x: -1.2, z: 2.4 };
