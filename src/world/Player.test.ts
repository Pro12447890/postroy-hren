import { describe, expect, it } from 'vitest';
import { jumpAllowed, movementFrame } from './Player';

describe('player input mapping', () => {
  it('maps the four WASD axes onto the intended world-relative directions', () => {
    expect(movementFrame(new Set(['KeyW']), 0).direction.toArray()).toEqual([0, 0, -1]);
    expect(movementFrame(new Set(['KeyS']), 0).direction.toArray()).toEqual([0, 0, 1]);
    expect(movementFrame(new Set(['KeyD']), 0).direction.toArray()).toEqual([1, 0, 0]);
    expect(movementFrame(new Set(['KeyA']), 0).direction.toArray()).toEqual([-1, 0, 0]);
  });

  it('normalizes diagonal input and rotates movement with camera yaw', () => {
    const diagonal = movementFrame(new Set(['KeyW', 'KeyD']), 0);
    expect(diagonal.direction.length()).toBeCloseTo(1, 10);
    expect(diagonal.direction.x).toBeCloseTo(Math.SQRT1_2, 10);
    expect(diagonal.direction.z).toBeCloseTo(-Math.SQRT1_2, 10);
    const rotatedForward = movementFrame(new Set(['KeyW']), Math.PI / 2);
    expect(rotatedForward.direction.x).toBeCloseTo(-1, 10);
    expect(rotatedForward.direction.z).toBeCloseTo(0, 10);
  });

  it('makes Shift crouch slower, Alt sprint faster, and Shift wins over Alt', () => {
    const walk = movementFrame(new Set(['KeyW']), 0);
    const crouch = movementFrame(new Set(['KeyW', 'ShiftLeft']), 0);
    const sprint = movementFrame(new Set(['KeyW', 'AltLeft']), 0);
    const both = movementFrame(new Set(['KeyW', 'ShiftRight', 'AltRight']), 0);
    expect(walk.moving).toBe(true);
    expect(crouch.crouching).toBe(true);
    expect(crouch.maxSpeed).toBeLessThan(walk.maxSpeed);
    expect(sprint.sprinting).toBe(true);
    expect(sprint.maxSpeed).toBeGreaterThan(walk.maxSpeed);
    expect(both.sprinting).toBe(false);
    expect(both.maxSpeed).toBe(crouch.maxSpeed);
  });

  it('only jumps on a queued grounded press and never while crouching', () => {
    expect(jumpAllowed(true, true, false)).toBe(true);
    expect(jumpAllowed(false, true, false)).toBe(false);
    expect(jumpAllowed(true, false, false)).toBe(false);
    expect(jumpAllowed(true, true, true)).toBe(false);
  });
});
