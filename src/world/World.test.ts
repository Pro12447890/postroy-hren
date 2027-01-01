import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { canOccupy, DAY_LENGTH_SECONDS, environmentAt, regionAt } from './World';
import { REGIONS, REGION_SIZE } from './regions';

describe('world terrain and airport placement', () => {
  it('addresses differently-sized raster rows independently', () => {
    const miniature = ['WWWF', 'LL', 'WLLW', 'FFFFFF'];
    expect(regionAt(-2047, -2047, miniature, 4)).toBe('W');
    expect(regionAt(1536, 1536, miniature, 4)).toBe('F');
    expect(regionAt(-2047, 1536, miniature, 4)).toBe('F');
    expect(regionAt(5000, 5000, miniature, 4)).toBe('F');
    expect(regionAt(0, 0, [], 4)).toBe('L');
  });

  it('keeps the authored map on land at the player and workshop pad', () => {
    const get = (x: number, z: number) => regionAt(x, z, REGIONS, REGION_SIZE);
    expect(['W'].includes(get(-570, 1260))).toBe(false);
    expect(['W'].includes(get(-573, 1254))).toBe(false);
    expect(REGIONS.length).toBe(64);
    expect(REGIONS.every(line => line.length === 64)).toBe(true);
  });

  it('blocks solid terminal geometry but leaves the spawn/workbench corridor open', () => {
    const tower = new THREE.Box3(new THREE.Vector3(-317,0,1154), new THREE.Vector3(-293,58,1178));
    const hangar = new THREE.Box3(new THREE.Vector3(-728.5,0,1137), new THREE.Vector3(-671.5,15,1183));
    const boxes = [tower, hangar];
    expect(canOccupy(-570, 1260, 0.55, 0, boxes, () => 'L')).toBe(true);
    expect(canOccupy(-305, 1160, 0.55, 0, boxes, () => 'L')).toBe(false);
    expect(canOccupy(-700, 1160, 0.55, 0, boxes, () => 'L')).toBe(false);
    expect(canOccupy(2048, 0, 0.55, 0, [], () => 'L')).toBe(false);
  });

  it('respects vertical collider clearance when jumping over low scenery', () => {
    const barrier = new THREE.Box3(new THREE.Vector3(-1,0,-1), new THREE.Vector3(1,1.5,1));
    expect(canOccupy(0,0,0.55,0,[barrier],()=>'L')).toBe(false);
    expect(canOccupy(0,0,0.55,2,[barrier],()=>'L')).toBe(true);
  });

  it('blocks water throughout the circular player footprint, including diagonal shores', () => {
    expect(canOccupy(0,0,0.55,0,[],(x,z) => x > 0.25 && z > 0.25 ? 'W' : 'L')).toBe(false);
    expect(canOccupy(0,0,0.55,0,[],() => 'L')).toBe(true);
  });
});

describe('fifteen-minute environment cycle', () => {
  it('advances a full 24 hours every 900 seconds', () => {
    const start = environmentAt(0.28, 0);
    const fullDay = environmentAt(0.28, DAY_LENGTH_SECONDS);
    expect(DAY_LENGTH_SECONDS).toBe(15 * 60);
    expect(fullDay.phase).toBeCloseTo(start.phase, 10);
    expect(fullDay.clockText).toBe(start.clockText);
  });

  it('does not silently lose time when frame delta is larger than 60 ms', () => {
    const later = environmentAt(0.28, 60);
    const afterGap = environmentAt(0.28, 3600);
    expect(later.clockText).not.toBe('06:43');
    const wrappedDelta = (afterGap.phase - later.phase + 1) % 1;
    expect(wrappedDelta).toBeCloseTo((3540 / 900) % 1, 8);
  });

  it('covers daylight and the midnight wrap without NaN values', () => {
    const samples = Array.from({ length: 48 }, (_, i) => environmentAt(0.28, i * 450 / 2));
    expect(samples.some(sample => sample.daylight > 0.8)).toBe(true);
    expect(samples.some(sample => sample.daylight < 0.1)).toBe(true);
    expect(samples.every(sample => Number.isFinite(sample.phase) && Number.isFinite(sample.daylight) && /^\d\d:\d\d$/.test(sample.clockText))).toBe(true);
    expect(environmentAt(0.99, 30).phase).toBeLessThan(1);
  });
});
