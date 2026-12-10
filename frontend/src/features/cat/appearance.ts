import type { CatVariant } from './variants';

export type Pattern = 'solid' | 'tabby' | 'marbled' | 'spotted' | 'points' | 'bicolor' | 'tuxedo' | 'calico' | 'tortie';

export interface Look {
  pattern: Pattern;
  body: number; head: number; ears: number; paws: number; tail: number; chest: number; muzzle: number;
  mark: number;            // stripe / spot / patch colour
  eyes: number; nose: number;
  size: number; width: number; legLen: number; fluff: number;
  earType: 'normal' | 'fold' | 'big'; snub: boolean;
}

interface Coat { pattern: Pattern; base: number; mark?: number }
const WHITE = 0xf4f1ea, BLACK = 0x2b2b2e, ORANGE = 0xd9792f;

/** Colour recipes for the 42 colour names used across the 15 breeds. */
const COATS: Record<string, Coat> = {
  'Orange tabby': { pattern: 'tabby', base: 0xe08a3c, mark: 0xb4621f },
  'Grey tabby': { pattern: 'tabby', base: 0x9a9aa0, mark: 0x5d5d63 },
  'Brown tabby': { pattern: 'tabby', base: 0x8a6a4a, mark: 0x4a3626 },
  'Red tabby': { pattern: 'tabby', base: 0xd9792f, mark: 0xa24f17 },
  'Silver tabby': { pattern: 'tabby', base: 0xc5c8cd, mark: 0x6b6e75 },
  'Brown marbled': { pattern: 'marbled', base: 0xa77b4e, mark: 0x3f2c1d },
  'Brown spotted': { pattern: 'spotted', base: 0xc29a62, mark: 0x4b3524 },
  'Snow spotted': { pattern: 'spotted', base: 0xefe6d8, mark: 0xb08a5e },
  'Silver spotted': { pattern: 'spotted', base: 0xcfd2d6, mark: 0x4a4d53 },
  'Black': { pattern: 'solid', base: BLACK },
  'White': { pattern: 'solid', base: WHITE },
  'Blue': { pattern: 'solid', base: 0x8b94a3 },
  'Cream': { pattern: 'solid', base: 0xecd5ae },
  'Red': { pattern: 'solid', base: ORANGE },
  'Lilac': { pattern: 'solid', base: 0xb9a9b5 },
  'Charcoal': { pattern: 'solid', base: 0x4a4a50 },
  'Silver': { pattern: 'solid', base: 0xb9bcc2 },
  'Chocolate': { pattern: 'solid', base: 0x6b4535 },
  'Fawn': { pattern: 'solid', base: 0xcfae8a },
  'Sorrel': { pattern: 'solid', base: 0xb5622f },
  'Ruddy': { pattern: 'solid', base: 0xa8683a },
  'Sable': { pattern: 'solid', base: 0x5a3b2c },
  'Champagne': { pattern: 'solid', base: 0xc9a98b },
  'Platinum': { pattern: 'solid', base: 0xc8c3c6 },
  'Chinchilla silver': { pattern: 'solid', base: 0xebe8e3 },
  'Seal point': { pattern: 'points', base: 0xefe3d0, mark: 0x4a3428 },
  'Blue point': { pattern: 'points', base: 0xeef0f2, mark: 0x7d8796 },
  'Chocolate point': { pattern: 'points', base: 0xf1e8dc, mark: 0x7a5240 },
  'Lilac point': { pattern: 'points', base: 0xf2eeee, mark: 0xa8999f },
  'Flame point': { pattern: 'points', base: 0xf3e6d3, mark: 0xd9803c },
  'Red point': { pattern: 'points', base: 0xf3e6d3, mark: 0xd9803c },
  'Cream point': { pattern: 'points', base: 0xf5ecde, mark: 0xe0c79a },
  'Seal bicolor': { pattern: 'bicolor', base: WHITE, mark: 0x4a3428 },
  'Blue bicolor': { pattern: 'bicolor', base: WHITE, mark: 0x7d8796 },
  'Chocolate bicolor': { pattern: 'bicolor', base: WHITE, mark: 0x7a5240 },
  'Lilac bicolor': { pattern: 'bicolor', base: WHITE, mark: 0xa8999f },
  'Red bicolor': { pattern: 'bicolor', base: WHITE, mark: 0xd9803c },
  'Cream bicolor': { pattern: 'bicolor', base: WHITE, mark: 0xe0c79a },
  'Black and white': { pattern: 'bicolor', base: WHITE, mark: BLACK },
  'Tuxedo': { pattern: 'tuxedo', base: BLACK, mark: WHITE },
  'Calico': { pattern: 'calico', base: WHITE, mark: ORANGE },
  'Tortoiseshell': { pattern: 'tortie', base: BLACK, mark: 0xd9792f },
};

interface Shape { size: number; width: number; legLen: number; fluff: number; earType: Look['earType']; snub: boolean; blueEyes?: boolean }
/** Breed build traits. Approximate and stylised: a first pass until real breed models are sourced. */
const SHAPES: Record<string, Shape> = {
  'Domestic Shorthair': { size: 1.0, width: 1.0, legLen: 1.0, fluff: 1.0, earType: 'normal', snub: false },
  'Maine Coon': { size: 1.25, width: 1.1, legLen: 1.05, fluff: 1.3, earType: 'big', snub: false },
  'Persian': { size: 1.0, width: 1.15, legLen: 0.8, fluff: 1.35, earType: 'normal', snub: true },
  'Siamese': { size: 0.95, width: 0.8, legLen: 1.2, fluff: 0.9, earType: 'big', snub: false, blueEyes: true },
  'British Shorthair': { size: 1.05, width: 1.25, legLen: 0.85, fluff: 1.05, earType: 'normal', snub: false },
  'Ragdoll': { size: 1.2, width: 1.1, legLen: 1.0, fluff: 1.2, earType: 'normal', snub: false, blueEyes: true },
  'Bengal': { size: 1.05, width: 0.95, legLen: 1.1, fluff: 1.0, earType: 'normal', snub: false },
  'Scottish Fold': { size: 1.0, width: 1.15, legLen: 0.9, fluff: 1.05, earType: 'fold', snub: false },
  'Abyssinian': { size: 0.95, width: 0.85, legLen: 1.1, fluff: 0.95, earType: 'big', snub: false },
  'Norwegian Forest Cat': { size: 1.2, width: 1.05, legLen: 1.05, fluff: 1.3, earType: 'normal', snub: false },
  'Birman': { size: 1.05, width: 1.0, legLen: 0.95, fluff: 1.2, earType: 'normal', snub: false, blueEyes: true },
  'American Shorthair': { size: 1.02, width: 1.05, legLen: 1.0, fluff: 1.0, earType: 'normal', snub: false },
  'Turkish Angora': { size: 0.98, width: 0.85, legLen: 1.05, fluff: 1.15, earType: 'normal', snub: false },
  'Devon Rex': { size: 0.9, width: 0.85, legLen: 1.05, fluff: 0.8, earType: 'big', snub: false },
  'Burmese': { size: 0.95, width: 1.05, legLen: 0.95, fluff: 0.95, earType: 'normal', snub: false },
};

const WARM = new Set(['Orange tabby', 'Red tabby', 'Brown tabby', 'Red', 'Flame point', 'Red point', 'Sorrel', 'Ruddy', 'Brown marbled', 'Brown spotted', 'Red bicolor']);

export function lookFor(v: CatVariant): Look {
  const c = COATS[v.color] ?? COATS['Black'];
  const s = SHAPES[v.breed] ?? SHAPES['Domestic Shorthair'];
  const mark = c.mark ?? c.base;
  let body = c.base, head = c.base, ears = c.base, paws = c.base, tail = c.base, chest = c.base, muzzle = c.base;
  switch (c.pattern) {
    case 'points': head = ears = paws = tail = mark; muzzle = mark; break;
    case 'bicolor': body = head = ears = tail = mark; paws = chest = muzzle = WHITE; break;
    case 'tuxedo': paws = chest = muzzle = WHITE; break;
    case 'calico': paws = chest = muzzle = WHITE; break;
    default: break;
  }
  const blue = s.blueEyes || c.pattern === 'points';
  return {
    pattern: c.pattern, body, head, ears, paws, tail, chest, muzzle, mark,
    eyes: blue ? 0x5b9bd5 : (WARM.has(v.color) ? 0xd9a441 : 0x6bb36b),
    nose: 0xe39a9a,
    size: s.size, width: s.width, legLen: s.legLen, fluff: s.fluff, earType: s.earType, snub: s.snub,
  };
}
