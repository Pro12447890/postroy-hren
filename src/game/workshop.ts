import * as THREE from 'three';
import { PARTS, PRESETS, isPaint, isPart, type BuildPartId, type PaintId, type XYZ } from './parts';
import { createPart } from './partModels';

export type Piece = { id: BuildPartId; at: XYZ; turns: XYZ; paint?: PaintId };
export type BuildSnapshot = { version: 2; parts: Piece[]; paint: PaintId; rotation: number };
export const LIMIT = 96;
const KEY = 'postroy-hren-build-v2';
const step = (n: number) => Math.max(-12, Math.min(12, Math.round(n * 2) / 2));
const turn = (n: number) => ((Math.round(n) % 4) + 4) % 4;
const vector = (v: unknown): v is XYZ => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

function piece(id: BuildPartId, existing: Piece[]): Piece {
  const at: XYZ = [...PARTS[id].origin];
  const occupied = () => existing.some(p => p.id === id && p.at.every((c, i) => c === at[i]));
  if (at[0] && occupied()) at[0] *= -1;
  if (occupied()) {
    for (let i = 1; i < LIMIT; i++) {
      at[1] = step(PARTS[id].origin[1] + ((i - 1) % 10 + 1) * 0.5);
      at[2] = step(PARTS[id].origin[2] + Math.floor((i - 1) / 10) * 0.5);
      if (!occupied()) break;
    }
  }
  return { id, at, turns: [0, 0, 0] };
}

export function parseBuild(value: unknown): BuildSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if ((data.version !== 1 && data.version !== 2) || !Array.isArray(data.parts) || data.parts.length > LIMIT) return null;
  const parts: Piece[] = [];
  for (const item of data.parts) {
    if (data.version === 1 && isPart(item)) parts.push(piece(item, parts));
    else if (data.version === 2 && item && isPart(item.id) && vector(item.at) && vector(item.turns)) {
      parts.push({ id: item.id, at: item.at.map(step) as XYZ, turns: item.turns.map(turn) as XYZ,
        paint: isPaint(item.paint) ? item.paint : undefined });
    } else return null;
  }
  return { version: 2, parts, paint: isPaint(data.paint) ? data.paint : 'moss',
    rotation: typeof data.rotation === 'number' && Number.isFinite(data.rotation) ? data.rotation % (2 * Math.PI) : 0 };
}

function disposeGeometry(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry.dispose();
    for (const mat of [obj.material].flat()) materials.add(mat);
  });
  materials.forEach(m => m.dispose());
}

export class VehicleWorkshop {
  readonly root = new THREE.Group();
  readonly vehicle = new THREE.Group();
  parts: Piece[] = [];
  selected = -1;
  paint: PaintId = 'moss';
  saved = true;
  onChange?: () => void;
  private readonly undoStack: { build: BuildSnapshot; index: number }[] = [];

  constructor(private readonly scene: THREE.Scene) {
    this.root.position.set(-573, 0, 1254);
    this.root.name = 'Сборочная площадка';
    this.root.add(this.vehicle);
    this.scene.add(this.root);
    let build: BuildSnapshot | null = null;
    try {
      const raw = localStorage.getItem(KEY) ?? localStorage.getItem('postroy-hren-build-v1');
      if (raw) build = parseBuild(JSON.parse(raw));
    } catch { this.saved = false; }
    if (build) this.restore(build);
    else this.preset('plane', false);
  }

  private remember() {
    this.undoStack.push({ build: this.snapshot(), index: this.selected });
    if (this.undoStack.length > 32) this.undoStack.shift();
  }

  private renderPart(index: number) {
    const part = this.parts[index];
    const model = createPart(part.id, part.paint ?? this.paint);
    model.userData.index = index;
    model.position.set(...part.at);
    model.rotation.set(...part.turns.map(n => n * Math.PI / 2) as XYZ);
    return model;
  }

  private updateModel() {
    // Preserve unchanged meshes by their serialized placement, not array index.
    const previous = [...this.vehicle.children];
    this.vehicle.clear();
    this.parts.forEach((part, i) => {
      const key = JSON.stringify([part.id, part.at, part.turns, part.paint ?? this.paint]);
      const oldIndex = previous.findIndex(model => model.userData.key === key);
      const model = oldIndex < 0 ? this.renderPart(i) : previous.splice(oldIndex, 1)[0];
      model.userData.index = i;
      model.userData.key = key;
      model.position.set(...part.at);
      model.rotation.set(...part.turns.map(n => n * Math.PI / 2) as XYZ);
      this.vehicle.add(model);
    });
    previous.forEach(disposeGeometry);
    this.vehicle.position.y = 0;
    const bounds = new THREE.Box3().setFromObject(this.vehicle);
    if (!bounds.isEmpty()) this.vehicle.position.y = this.root.position.y + 0.15 - bounds.min.y;
  }

  private commit(persist = true) {
    this.updateModel();
    if (persist) {
      try { localStorage.setItem(KEY, JSON.stringify(this.snapshot())); this.saved = true; }
      catch { this.saved = false; }
    }
    this.onChange?.();
  }

  get current() { return this.parts[this.selected]; }
  get canUndo() { return this.undoStack.length > 0; }
  select(index: number) {
    if (Number.isInteger(index) && this.parts[index]) { this.selected = index; this.onChange?.(); }
  }
  addPart(id: BuildPartId) {
    if (this.parts.length >= LIMIT || !isPart(id)) return false;
    this.remember();
    this.parts.push(piece(id, this.parts));
    this.selected = this.parts.length - 1;
    this.commit();
    return true;
  }
  removeSelected() {
    if (!this.current) return;
    this.remember();
    this.parts.splice(this.selected, 1);
    this.selected = Math.min(this.selected, this.parts.length - 1);
    this.commit();
  }
  move(axis: 0 | 1 | 2, direction: number) {
    if (!this.current) return;
    this.remember();
    this.current.at[axis] = step(this.current.at[axis] + Math.sign(direction) / 2);
    this.commit();
  }
  turn(axis: 0 | 1 | 2) {
    if (!this.current) return;
    this.remember();
    this.current.turns[axis] = turn(this.current.turns[axis] + 1);
    this.commit();
  }
  setPaint(id: PaintId, one = false) {
    if (!isPaint(id) || (one && !this.current)) return;
    this.remember();
    if (one) this.current.paint = id;
    else { this.paint = id; this.parts.forEach(p => delete p.paint); }
    this.commit();
  }
  rotate() {
    this.remember();
    this.vehicle.rotation.y = (this.vehicle.rotation.y + Math.PI / 4) % (2 * Math.PI);
    this.commit();
  }
  preset(name: keyof typeof PRESETS | 'empty', persist = true) {
    if (persist) this.remember();
    this.parts = [];
    if (name !== 'empty') for (const id of PRESETS[name]) this.parts.push(piece(id, this.parts));
    this.selected = this.parts.length - 1;
    this.vehicle.rotation.y = 0;
    this.commit(persist);
  }
  randomize() {
    const ids = Object.keys(PARTS) as BuildPartId[];
    return this.addPart(ids[Math.floor(Math.random() * ids.length)]);
  }
  undo() {
    const old = this.undoStack.pop();
    if (old) this.restore(old.build, old.index, true);
  }
  private restore(data: BuildSnapshot, index = data.parts.length - 1, persist = false) {
    this.parts = structuredClone(data.parts);
    this.selected = index;
    this.paint = data.paint;
    this.vehicle.rotation.y = data.rotation;
    this.commit(persist);
  }
  stats() {
    const result = { mass: 0, thrust: 0, price: 0, parts: this.parts.length };
    for (const { id } of this.parts) {
      const def = PARTS[id];
      result.mass += def.mass; result.thrust += def.thrust; result.price += def.cost;
    }
    return result;
  }
  snapshot(): BuildSnapshot {
    return { version: 2, parts: structuredClone(this.parts), paint: this.paint, rotation: this.vehicle.rotation.y };
  }
  exportBuild() { return JSON.stringify({ game: 'Построй хрень', ...this.snapshot(), stats: this.stats() }, null, 2); }
  downloadBuild() {
    const url = URL.createObjectURL(new Blob([this.exportBuild()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'моё-чудо-юдо.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  dispose() { this.scene.remove(this.root); disposeGeometry(this.vehicle); }
}
