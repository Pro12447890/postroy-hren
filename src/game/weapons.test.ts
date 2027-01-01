import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { WEAPON_AMMO_CAPACITY, WeaponSystem, type WeaponId } from './weapons';
import type { PlayerController } from '../world/Player';

const systems: WeaponSystem[] = [];

function createWeapons() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
  camera.position.set(0, 4, 0);
  camera.lookAt(0, 4, -1);
  camera.updateMatrixWorld(true);
  const player = {
    avatar: new THREE.Group(),
    inputState: { moving: false },
  } as unknown as PlayerController;
  const weapons = new WeaponSystem(camera, scene, player);
  systems.push(weapons);
  return weapons;
}

function advanceBurst(weapons: WeaponSystem) {
  for (let i = 0; i < 8; i++) weapons.update(0.05);
}

afterEach(() => {
  for (const weapons of systems.splice(0)) weapons.dispose();
});

describe('WeaponSystem', () => {
  it('fires a three-round DM-72 burst and spends exactly three rounds', () => {
    const weapons = createWeapons();
    const shots: WeaponId[] = [];
    weapons.onShot = id => shots.push(id);
    weapons.cycleMode();

    expect(weapons.mode).toBe('burst');
    weapons.trigger(true);
    advanceBurst(weapons);

    expect(shots).toEqual(['dm72', 'dm72', 'dm72']);
    expect(weapons.current.ammo).toBe(WEAPON_AMMO_CAPACITY.dm72 - 3);
  });

  it('fires and charges all three potatoes in the coal-geometric burst', () => {
    const weapons = createWeapons();
    const shots: WeaponId[] = [];
    weapons.onShot = id => shots.push(id);
    weapons.switchWeapon('potatnik', true);

    expect(weapons.mode).toBe('burst');
    weapons.trigger(true);
    advanceBurst(weapons);

    expect(shots).toEqual(['potatnik', 'potatnik', 'potatnik']);
    expect(weapons.current.ammo).toBe(WEAPON_AMMO_CAPACITY.potatnik - 3);
  });

  it('refills the active weapon and emits the refreshed HUD state', () => {
    const weapons = createWeapons();
    weapons.switchWeapon('rtx', true);
    weapons.trigger(true);
    expect(weapons.current.ammo).toBe(WEAPON_AMMO_CAPACITY.rtx - 1);

    const changes: Array<{ ammo: number; id: WeaponId }> = [];
    weapons.onChange = info => changes.push({ ammo: info.ammo, id: info.id });
    weapons.refill();

    expect(weapons.current.ammo).toBe(WEAPON_AMMO_CAPACITY.rtx);
    expect(changes).toEqual([{ ammo: WEAPON_AMMO_CAPACITY.rtx, id: 'rtx' }]);
  });

  it('preserves spent ammunition independently when switching weapons', () => {
    const weapons = createWeapons();
    weapons.switchWeapon('rtx', true);
    weapons.trigger(true);
    expect(weapons.current.ammo).toBe(WEAPON_AMMO_CAPACITY.rtx - 1);

    weapons.switchWeapon('dm72', true);
    weapons.trigger(true);
    expect(weapons.current.ammo).toBe(WEAPON_AMMO_CAPACITY.dm72 - 1);

    weapons.switchWeapon('rtx', true);
    expect(weapons.current.ammo).toBe(WEAPON_AMMO_CAPACITY.rtx - 1);
  });
});
