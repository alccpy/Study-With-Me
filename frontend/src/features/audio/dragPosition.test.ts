import { describe, expect, it } from 'vitest';
import { clampPos } from './dragPosition';

const view = { width: 1000, height: 600 };
describe('clampPos', () => {
  it('leaves a position that fits unchanged', () => {
    expect(clampPos({ left: 300, top: 200 }, { width: 100, height: 50 }, view)).toEqual({ left: 300, top: 200 });
  });
  it('pulls a box dragged off the right and bottom edges back in', () => {
    expect(clampPos({ left: 990, top: 590 }, { width: 100, height: 50 }, view)).toEqual({ left: 892, top: 542 });
  });
  it('pulls a box dragged off the left and top edges back in', () => {
    expect(clampPos({ left: -40, top: -9 }, { width: 100, height: 50 }, view)).toEqual({ left: 8, top: 8 });
  });
  it('copes with a window smaller than the box', () => {
    expect(clampPos({ left: 50, top: 50 }, { width: 400, height: 300 }, { width: 300, height: 200 })).toEqual({ left: 0, top: 0 });
  });
});
