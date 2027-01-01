import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CATEGORIES, PARTS, PART_IDS, PAINTS, PRESETS, isPart } from './parts';
import { LIMIT, parseBuild, VehicleWorkshop, type BuildSnapshot, type Piece } from './workshop';

const storage = new Map<string, string>();

afterEach(() => {
  vi.unstubAllGlobals();
  storage.clear();
});

describe('assembly catalogue', () => {
  it('offers at least forty cross-category pieces and three mixed presets', () => {
    expect(PART_IDS.length).toBeGreaterThanOrEqual(40);
    expect(CATEGORIES).toHaveLength(6);
    expect(PARTS.nozzle.category).toBe('Тяга');
    expect(PARTS.track.category).toBe('Ходовая');
    expect(PARTS.duck.category).toBe('Диковины');
    expect(PARTS.nozzle.thrust).toBeGreaterThan(0);
    for (const preset of Object.values(PRESETS)) expect(preset.length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(PAINTS).length).toBeGreaterThanOrEqual(6);
  });

  it('migrates version-one assemblies to half-metre piece placements', () => {
    const result = parseBuild({ version: 1, parts: ['body', 'wheel', 'wheel', 'track', 'track', 'nozzle', 'duck'], paint: 'ice', rotation: 1 });
    expect(result?.version).toBe(2);
    expect(result?.parts.map(p => p.id)).toEqual(['body','wheel','wheel','track','track','nozzle','duck']);
    expect(result?.parts[1].at).not.toEqual(result?.parts[2].at);
    expect(result?.parts[3].at[0]).not.toBe(result?.parts[4].at[0]);
    expect(result?.paint).toBe('ice');
  });

  it('round-trips arbitrary pieces, rotation, transforms and per-piece paint', () => {
    const build: BuildSnapshot = {
      version: 2,
      parts: [
        { id: 'body', at: [0, 0, 0], turns: [0, 0, 0] },
        { id: 'track', at: [1.5, -0.5, 0], turns: [0, 0, 0] },
        { id: 'nozzle', at: [-1.5, 0.5, 2.5], turns: [0, 1, 2], paint: 'signal' },
        { id: 'duck', at: [0, 2, -1], turns: [3, 0, 1], paint: 'citrus' },
      ],
      paint: 'coal',
      rotation: Math.PI / 4,
    };
    expect(parseBuild(build)).toEqual(build);
  });

  it('rejects malformed, unknown, non-finite and excessive builds', () => {
    expect(parseBuild(null)).toBeNull();
    expect(parseBuild({ version: 9, parts: [] })).toBeNull();
    expect(parseBuild({ version: 1, parts: ['not-real'] })).toBeNull();
    expect(parseBuild({ version: 2, parts: [{ id: 'nozzle', at: [0, 0, 0], turns: [0, Infinity, 0] }] })).toBeNull();
    expect(parseBuild({ version: 2, parts: Array.from({ length: LIMIT + 1 }, (): Piece => ({ id: 'block', at: [0,0,0], turns: [0,0,0] })) })).toBeNull();
    expect(isPart('__proto__')).toBe(false);
  });

  it('restores an arbitrary mixed build after a fresh workshop instance', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    const scene = new THREE.Scene();
    const first = new VehicleWorkshop(scene);
    first.preset('empty');
    expect(first.addPart('track')).toBe(true);
    expect(first.addPart('nozzle')).toBe(true);
    first.turn(1);
    first.setPaint('signal', true);
    const saved = first.snapshot();
    first.dispose();

    const loaded = new VehicleWorkshop(scene);
    expect(loaded.snapshot()).toEqual(saved);
    expect(loaded.stats().parts).toBe(2);
    expect(loaded.parts.map(part => part.id)).toEqual(['track', 'nozzle']);
    loaded.dispose();
  });

  it('migrates stored v1 projects on startup and replaces corrupt saves with a valid preset', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    const scene = new THREE.Scene();
    storage.set('postroy-hren-build-v2', JSON.stringify({ version: 1, parts: ['hull', 'track', 'track', 'nozzle', 'duck'], paint: 'ice', rotation: 0.25 }));
    const migrated = new VehicleWorkshop(scene);
    expect(migrated.parts.map(part => part.id)).toEqual(['hull', 'track', 'track', 'nozzle', 'duck']);
    expect(migrated.snapshot().version).toBe(2);
    migrated.dispose();

    storage.set('postroy-hren-build-v2', '{broken JSON');
    const recovered = new VehicleWorkshop(scene);
    expect(recovered.parts.map(part => part.id)).toEqual(['body', 'wing', 'engine', 'wheel', 'wheel', 'fin']);
    expect(recovered.saved).toBe(false);
    recovered.dispose();
  });
});
