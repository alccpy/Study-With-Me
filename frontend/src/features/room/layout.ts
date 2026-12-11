import { boxAt, type Box, type Interactable } from './spatial';

export const ROOM = { w: 10, d: 8, h: 3.2 };
export const BOUNDS: Box = boxAt(0, 0, ROOM.w, ROOM.d);
export const PLAYER_RADIUS = 0.3;
export const PLAYER_START = { x: 0, z: 1.5 };

/** Furniture footprints (x, z, width, depth) that block the player. Back wall is at z = -4; window wall faces +Z. */
export const COLLIDERS: Box[] = [
  boxAt(-2.5, -3.3, 2.2, 0.9),   // desk
  boxAt(-4.45, -0.3, 0.9, 2.2),  // second desk, along the left wall
  boxAt(4.4, -1.4, 0.9, 1.8),    // sofa, along the right wall
  boxAt(3.6, -3.6, 1.8, 0.6),    // bookshelf
  boxAt(-4.4, -3.4, 0.6, 0.6),   // floor lamp
  boxAt(4.3, 1.2, 1.0, 1.0),     // cat tree (static furniture; cat arrives in Phase 4)
  boxAt(-4.4, 2.6, 0.7, 0.7),    // plant
  boxAt(1.2, 3.6, 0.5, 0.5),     // food bowl
  boxAt(1.9, 3.6, 0.5, 0.5),     // water bowl
  ...[[-3.0, -2.45], [-2.0, -2.45], [-3.65, -0.85], [-3.65, 0.25]].map(([x, z]) => boxAt(x, z, 0.5, 0.5)),   // the four desk chairs: you sit by pressing E, you cannot stand in one
];

/** Six places to sit: four at the two desks (each with its own laptop) and two on the sofa. `out` is where you stand after getting up. */
export interface Seat { id: string; kind: 'desk' | 'sofa'; x: number; z: number; facing: number; out: { x: number; z: number }; label: string }
export const SEATS: Seat[] = [
  { id: 'desk-1', kind: 'desk', x: -3.0, z: -2.45, facing: Math.PI, out: { x: -3.0, z: -1.5 }, label: 'Sit at the desk' },
  { id: 'desk-2', kind: 'desk', x: -2.0, z: -2.45, facing: Math.PI, out: { x: -2.0, z: -1.5 }, label: 'Sit at the desk' },
  { id: 'desk-3', kind: 'desk', x: -3.65, z: -0.85, facing: -Math.PI / 2, out: { x: -2.7, z: -0.85 }, label: 'Sit at the desk' },
  { id: 'desk-4', kind: 'desk', x: -3.65, z: 0.25, facing: -Math.PI / 2, out: { x: -2.7, z: 0.25 }, label: 'Sit at the desk' },
  { id: 'sofa-1', kind: 'sofa', x: 4.3, z: -1.8, facing: -Math.PI / 2, out: { x: 3.3, z: -1.8 }, label: 'Sit on the sofa' },
  { id: 'sofa-2', kind: 'sofa', x: 4.3, z: -1.0, facing: -Math.PI / 2, out: { x: 3.3, z: -1.0 }, label: 'Sit on the sofa' },
];
/** How close someone has to stand to a seat (and not be moving) to count as sitting in it. */
export const SEAT_TOLERANCE = 0.12;

export type InteractionId = 'chair' | 'lamp' | 'curtains' | 'computer' | 'bookshelf';
export interface RoomInteractable extends Interactable { id: InteractionId; label: string; seat?: string }

export const INTERACTABLES: RoomInteractable[] = [
  ...SEATS.map((s): RoomInteractable => ({ id: 'chair', seat: s.id, x: s.x, z: s.z, radius: 0.95, label: s.label })),
  ...SEATS.filter((s) => s.kind === 'desk').map((s): RoomInteractable => ({ id: 'computer', seat: s.id, x: s.x, z: s.z, radius: 0.95, label: 'Use the computer' })),
  { id: 'lamp', x: -4.4, z: -2.6, radius: 1.3, label: 'Toggle the lamp' },
  { id: 'bookshelf', x: 3.6, z: -2.8, radius: 1.3, label: 'Browse the bookshelf' },
  { id: 'curtains', x: 0, z: -3.1, radius: 1.6, label: 'Open or close the curtains' },
];

/** The seat someone is sitting in, judged from where they stand (people show their seat to others just by standing in it). */
export function seatAt(x: number, z: number): Seat | null {
  return SEATS.find((s) => Math.abs(s.x - x) <= SEAT_TOLERANCE && Math.abs(s.z - z) <= SEAT_TOLERANCE) ?? null;
}

/* ---------- cat world (Phase 4) ---------- */
export const FOOD_BOWL = { x: 1.2, z: 3.6, approach: { x: 1.2, z: 3.05 } };
export const WATER_BOWL = { x: 1.9, z: 3.6, approach: { x: 1.9, z: 3.05 } };
export const CAT_START = { x: 2.5, z: 1.5 };

/** Where a cat toy lies (Phase 10d); moved to the nearest free spot if a placed item is in the way. */
export const TOY_SPOT = { x: -1.2, z: 2.4 };
