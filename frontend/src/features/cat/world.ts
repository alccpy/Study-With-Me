import { BOUNDS, COLLIDERS, FOOD_BOWL, WATER_BOWL } from '../room/layout';
import type { CatWorld } from './catSim';

export function createCatWorld(): CatWorld {
  return {
    colliders: COLLIDERS,
    bounds: BOUNDS,
    food: { ...FOOD_BOWL, amount: 100 },
    water: { ...WATER_BOWL, amount: 100 },
    spots: [
      { id: 'rug', kind: 'rest', approach: { x: 0, z: 0.5 }, face: 0.6 },
      { id: 'tree-mid', kind: 'rest', approach: { x: 3.5, z: 1.5 }, perch: { x: 4.3, y: 1.15, z: 1.2 }, face: -Math.PI / 2 },
      { id: 'tree-top', kind: 'rest', approach: { x: 3.5, z: 1.5 }, perch: { x: 4.3, y: 1.75, z: 1.2 }, face: -Math.PI / 2 },
      { id: 'tree-scratch', kind: 'scratch', approach: { x: 3.5, z: 0.8 }, face: Math.PI / 2 },
    ],
  };
}
