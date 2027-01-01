import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PART_IDS, PAINTS, PRESETS, type BuildPartId } from './parts';
import { createPart } from './partModels';

function inspectPart(id: BuildPartId, paint: keyof typeof PAINTS) {
  const root = createPart(id, paint);
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh);
  });

  const bounds = new THREE.Box3().setFromObject(root);
  const values = [
    bounds.min.x, bounds.min.y, bounds.min.z,
    bounds.max.x, bounds.max.y, bounds.max.z,
  ];
  const materials = meshes.flatMap((mesh) => Array.isArray(mesh.material) ? mesh.material : [mesh.material]);
  const colors = materials.flatMap((material) => 'color' in material ? [(material as THREE.Material & { color: THREE.Color }).color.getHex()] : []);
  const paintableMeshes = materials.filter((material) => 'color' in material && (material as THREE.Material & { color: THREE.Color }).color.getHex() === PAINTS[paint].color).length;

  return { root, meshes, bounds, values, colors, paintableMeshes };
}

describe('3D catalogue models', () => {
  it('renders every catalog entry as non-empty finite geometry in every vehicle preset', () => {
    expect(PART_IDS).toHaveLength(48);
    for (const preset of Object.values(PRESETS)) {
      for (const id of preset) expect(PART_IDS).toContain(id);
    }

    for (const id of PART_IDS) {
      const { root, meshes, values } = inspectPart(id, 'moss');
      expect(root.name, id).toBe(id);
      expect(meshes.length, `${id} should have at least one visible mesh`).toBeGreaterThan(0);
      expect(values.every(Number.isFinite), `${id} has non-finite bounds`).toBe(true);
      expect(values.some((value) => Math.abs(value) > 1e-5), `${id} has zero-size bounds`).toBe(true);
      root.traverse((node) => {
        expect(node.position.toArray().every(Number.isFinite), `${id} has invalid mesh position`).toBe(true);
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          expect(mesh.geometry.getAttribute('position').count, `${id} has empty geometry`).toBeGreaterThan(0);
          expect(mesh.geometry.boundingBox?.min.toArray().every(Number.isFinite), `${id} has invalid geometry bounds`).toBe(true);
        }
      });
      root.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) ((node as THREE.Mesh).material as THREE.Material).dispose();
        if ((node as THREE.Mesh).isMesh) ((node as THREE.Mesh).geometry as THREE.BufferGeometry).dispose();
      });
    }
  });

  it('uses the requested palette color on paintable shells', () => {
    for (const id of PART_IDS) {
      const model = inspectPart(id, 'signal');
      expect(model.colors.length, `${id} is missing a material`).toBeGreaterThan(0);
      expect(model.paintableMeshes, `${id} has no shell material using the chosen paint`).toBeGreaterThan(0);
      expect(model.colors.every((color) => Number.isInteger(color) && color >= 0 && color <= 0xffffff)).toBe(true);
      model.root.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          mesh.geometry.dispose();
          for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
        }
      });
    }
  });

  it('provides recognizable track, rocket nozzle and fuel tank assemblies', () => {
    const track = inspectPart('track', 'coal');
    const nozzle = inspectPart('nozzle', 'signal');
    const tank = inspectPart('tank', 'ice');
    expect(track.meshes.length).toBeGreaterThanOrEqual(20);
    expect(nozzle.meshes.length).toBeGreaterThanOrEqual(5);
    expect(tank.meshes.length).toBeGreaterThanOrEqual(3);
    expect(track.bounds.getSize(new THREE.Vector3()).z).toBeGreaterThan(3);
    expect(nozzle.bounds.getSize(new THREE.Vector3()).x).toBeGreaterThan(1);
    expect(tank.bounds.getSize(new THREE.Vector3()).z).toBeGreaterThan(2);

    for (const { root } of [track, nozzle, tank]) root.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        mesh.geometry.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
      }
    });
  });
});
