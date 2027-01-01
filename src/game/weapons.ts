import * as THREE from 'three';
import { PlayerController } from '../world/Player';

export type WeaponId = 'dm72' | 'rtx' | 'potatnik';
export type FireMode = 'single' | 'burst' | 'auto';
export type WeaponInfo = {
  id: WeaponId;
  name: string;
  tagline: string;
  ammoLabel: string;
  damage: number;
  color: string;
  modes: FireMode[];
  ammo: number;
  heat: number;
};

export const WEAPONS: Record<WeaponId, Omit<WeaponInfo, 'ammo' | 'heat'>> = {
  dm72: {
    id: 'dm72',
    name: 'Деймиксашников DM-72(12)',
    tagline: 'Автомат с магазином короче собственной ручки. Калибр: «ну, примерно».',
    ammoLabel: '12 заряжено · пачка 60',
    damage: 18,
    color: '#b8f35b',
    modes: ['single', 'burst', 'auto'],
  },
  rtx: {
    id: 'rtx',
    name: 'RTX 7077 Ti Super Radeon Pulsara',
    tagline: 'Видеокарта, которая делает яичницу. Температура — часть игрового баланса.',
    ammoLabel: '8 яиц · запас в коробке',
    damage: 28,
    color: '#ffb65c',
    modes: ['single', 'auto'],
  },
  potatnik: {
    id: 'potatnik',
    name: 'Поблатник',
    tagline: 'Геометрически угольный аппарат. Отдаёт по три клубня за полсекунды.',
    ammoLabel: '21 картофелина · 7 очередей',
    damage: 12,
    color: '#c6924f',
    modes: ['burst'],
  },
};

export const WEAPON_AMMO_CAPACITY: Readonly<Record<WeaponId, number>> = {
  dm72: 60,
  rtx: 8,
  potatnik: 21,
};

type Projectile = {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  gravity: number;
  life: number;
  damage: number;
  kind: WeaponId;
  spin: THREE.Vector3;
};

type ImpactParticle = { velocity: THREE.Vector3; remaining: number; position: THREE.Vector3 };
const MAX_IMPACT_PARTICLES = 80;

const MODE_LABEL: Record<FireMode, string> = { single: 'ОДИНОЧНЫЙ', burst: 'ОЧЕРЕДЬ', auto: 'АВТО' };
const RTX_EGG_GEOMETRY = new THREE.SphereGeometry(0.28, 10, 7);
const RTX_EGG_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xffd992 });

export class WeaponSystem {
  readonly mount = new THREE.Group();
  readonly current: WeaponInfo = { ...WEAPONS.dm72, ammo: WEAPON_AMMO_CAPACITY.dm72, heat: 0 };
  mode: FireMode = 'single';
  isFiring = false;
  isAiming = false;
  volumeScale = 0.58;
  onChange?: (info: WeaponInfo, mode: FireMode) => void;
  onShot?: (weapon: WeaponId, position: THREE.Vector3, direction: THREE.Vector3) => void;
  onImpact?: (weapon: WeaponId, position: THREE.Vector3) => void;
  private readonly model = new THREE.Group();
  private readonly muzzle = new THREE.Group();
  private readonly muzzleLight = new THREE.PointLight(0xffa548, 0, 5);
  private readonly projectiles: Projectile[] = [];
  private readonly impactParticles: ImpactParticle[] = [];
  private readonly impactMesh: THREE.InstancedMesh;
  private readonly impactDummy = new THREE.Object3D();
  private readonly fireQueue: WeaponId[] = [];
  private readonly shotRay = new THREE.Raycaster();
  private readonly dummy = new THREE.Object3D();
  private readonly clock = new THREE.Clock();
  private audio?: AudioContext;
  private fireTimer = 0;
  private burstTimer = 0;
  private burstRemaining = 0;
  private potatoCooldown = 0;
  private flashTimer = 0;
  private readonly shellGroup = new THREE.Group();
  private readonly recoilTarget = new THREE.Vector3();
  private readonly recoilCurrent = new THREE.Vector3();
  private readonly gunParts = new Map<WeaponId, THREE.Group>();
  private readonly touch = new THREE.Vector2();
  private readonly ammoByWeapon: Record<WeaponId, number> = { ...WEAPON_AMMO_CAPACITY };
  private burstWeapon: WeaponId = 'dm72';

  constructor(private readonly camera: THREE.Camera, private readonly scene: THREE.Scene, private readonly player: PlayerController) {
    this.mount.position.set(0.49, -0.39, -0.72);
    this.mount.rotation.set(-0.08, 0.02, 0);
    this.camera.add(this.mount);
    this.mount.add(this.model, this.muzzleLight);
    this.muzzle.position.set(0, 0, -1.05);
    this.muzzleLight.position.copy(this.muzzle.position);
    this.makeDM72();
    this.makeRTX();
    this.makePotatnik();
    this.impactMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xffb869 }), MAX_IMPACT_PARTICLES);
    this.impactMesh.count = 0;
    this.scene.add(this.impactMesh);
    this.switchWeapon('dm72', true);
    this.scene.add(this.shellGroup);
    this.shellGroup.visible = false;
    this.emitChange();
  }

  private metal(color: number, roughness = 0.42, metalness = 0.76) {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness });
  }

  private makeDM72() {
    const group = new THREE.Group();
    const graphite = this.metal(0x292d2c);
    const polymer = this.metal(0x41433a, 0.72, 0.18);
    const rail = this.metal(0x161b1c, 0.25, 0.9);
    const brass = this.metal(0x9f7743, 0.43, 0.62);
    this.box(group, [0.22, 0.24, 0.8], [0, 0, -0.15], graphite);
    this.box(group, [0.2, 0.18, 0.4], [0, 0.02, -0.74], rail);
    this.box(group, [0.075, 0.045, 0.45], [0, 0.165, -0.23], rail);
    // Distinctive short magazine that ends above a long handguard.
    this.box(group, [0.135, 0.32, 0.19], [0, -0.265, -0.22], polymer, 0.12);
    this.box(group, [0.14, 0.17, 0.56], [0, 0.01, -0.5], polymer);
    this.box(group, [0.09, 0.15, 0.33], [0, -0.16, -0.63], graphite);
    this.box(group, [0.12, 0.14, 0.31], [0, 0.015, 0.35], polymer);
    this.box(group, [0.1, 0.32, 0.1], [0, -0.27, 0.1], polymer);
    this.box(group, [0.08, 0.06, 0.59], [0, 0.13, -0.64], rail);
    this.box(group, [0.065, 0.065, 0.29], [0, 0.015, -1.0], brass);
    this.box(group, [0.09, 0.12, 0.065], [0, 0.16, -0.96], rail);
    this.box(group, [0.14, 0.09, 0.12], [0, -0.125, 0.36], brass, 0.03);
    const front = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 8), graphite);
    front.rotation.x = Math.PI / 2;
    front.position.set(0, 0.015, -1.13);
    group.add(front);
    this.box(group, [0.18, 0.13, 0.12], [0.14, 0.08, -0.35], rail);
    this.gunParts.set('dm72', group);
  }

  private makeRTX() {
    const group = new THREE.Group();
    const pcb = this.metal(0x18302d, 0.5, 0.47);
    const shroud = this.metal(0x56605b, 0.34, 0.56);
    const neon = new THREE.MeshStandardMaterial({ color: 0x9bf75a, emissive: 0x45df5b, emissiveIntensity: 1.8, metalness: 0.4, roughness: 0.27 });
    const gold = this.metal(0xb98939, 0.3, 0.78);
    this.box(group, [0.42, 0.36, 0.83], [0, 0, -0.22], pcb);
    this.box(group, [0.46, 0.1, 0.88], [0, 0.2, -0.22], shroud);
    this.box(group, [0.47, 0.1, 0.88], [0, -0.2, -0.22], shroud);
    this.box(group, [0.1, 0.37, 0.82], [-0.2, 0, -0.22], shroud);
    this.box(group, [0.1, 0.37, 0.82], [0.2, 0, -0.22], shroud);
    this.box(group, [0.48, 0.04, 0.88], [0, 0.26, -0.22], neon);
    for (const x of [-0.12, 0.12]) {
      const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.035, 28), this.metal(0x17201e, 0.24, 0.91));
      fan.rotation.z = Math.PI / 2;
      fan.position.set(x, 0, -0.22);
      group.add(fan);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), neon);
      hub.position.set(-0.22 - 0.024, 0, -0.22);
      group.add(hub);
      for (let a = 0; a < 7; a++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.025, 0.1), this.metal(0x89938d, 0.35, 0.65));
        const angle = a * Math.PI * 2 / 7;
        blade.position.set(x - 0.025, Math.cos(angle) * 0.085, -0.22 + Math.sin(angle) * 0.085);
        blade.rotation.x = -angle;
        group.add(blade);
      }
    }
    // Ceramic egg chamber and bronze launch barrel.
    const chamber = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 12), this.metal(0xffdcad, 0.2, 0.03));
    chamber.position.set(0, -0.02, -0.85);
    chamber.scale.set(0.95, 0.82, 1.12);
    group.add(chamber);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.38, 14), gold);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, -0.02, -0.99);
    group.add(barrel);
    this.box(group, [0.29, 0.12, 0.35], [0, -0.27, 0.2], pcb);
    this.box(group, [0.12, 0.26, 0.18], [0, -0.19, 0.34], shroud);
    this.gunParts.set('rtx', group);
  }

  private makePotatnik() {
    const group = new THREE.Group();
    const coal = new THREE.MeshStandardMaterial({ color: 0x212522, roughness: 0.92, metalness: 0.04, flatShading: true });
    const edge = this.metal(0x60645d, 0.35, 0.48);
    const warm = new THREE.MeshStandardMaterial({ color: 0xa57136, emissive: 0x4b250a, emissiveIntensity: 0.18, roughness: 0.62, flatShading: true });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.29, 0), coal);
    core.scale.set(1.35, 0.85, 1.7);
    core.position.set(0, 0, -0.28);
    group.add(core);
    this.box(group, [0.16, 0.15, 0.77], [0, 0.02, -0.81], edge);
    this.box(group, [0.24, 0.2, 0.39], [0, 0, -0.34], coal);
    this.box(group, [0.17, 0.34, 0.16], [0, -0.27, 0.05], coal);
    this.box(group, [0.25, 0.13, 0.36], [0, -0.41, 0.15], edge, 0.02);
    this.box(group, [0.13, 0.14, 0.23], [0, 0.15, 0.16], coal);
    for (let i = 0; i < 5; i++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 4), warm);
      tooth.position.set((i - 2) * 0.07, 0, -1.21 - (i % 2) * 0.05);
      tooth.rotation.x = Math.PI / 2;
      group.add(tooth);
    }
    for (let i = 0; i < 6; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.23, 5), coal);
      const x = Math.cos(i * Math.PI / 3) * 0.26;
      const y = Math.sin(i * Math.PI / 3) * 0.25;
      spike.position.set(x, y, -0.37 + ((i % 2) - 0.5) * 0.14);
      group.add(spike);
    }
    this.gunParts.set('potatnik', group);
  }

  private box(group: THREE.Group, size: [number, number, number], position: [number, number, number], mat: THREE.Material, bevel = 0) {
    const geometry = new THREE.BoxGeometry(...size);
    if (bevel > 0) geometry.translate(0, 0, 0);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...position);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  }

  switchWeapon(id: WeaponId, silent = false) {
    const data = WEAPONS[id];
    const changedWeapon = this.current.id !== id;
    this.ammoByWeapon[this.current.id] = this.current.ammo;
    if (changedWeapon) {
      this.fireTimer = 0;
      this.burstTimer = 0;
      this.burstRemaining = 0;
      this.fireQueue.length = 0;
    }
    this.current.id = id;
    this.current.name = data.name;
    this.current.tagline = data.tagline;
    this.current.ammoLabel = data.ammoLabel;
    this.current.damage = data.damage;
    this.current.color = data.color;
    this.current.modes = data.modes;
    this.current.ammo = this.ammoByWeapon[id];
    this.current.heat = 0;
    if (!data.modes.includes(this.mode)) this.mode = data.modes[0];
    this.model.clear();
    this.model.add(this.gunParts.get(id)!);
    if (!silent) this.playSwitchSound();
    this.emitChange();
  }

  refill() {
    const id = this.current.id;
    this.current.ammo = WEAPON_AMMO_CAPACITY[id];
    this.ammoByWeapon[id] = this.current.ammo;
    this.emitChange();
  }

  cycleMode() {
    const modes = this.current.modes;
    const currentIndex = modes.indexOf(this.mode);
    this.mode = modes[(currentIndex + 1) % modes.length];
    this.emitChange();
    this.playTone(460, 0.045, 'sine', 0.025);
    return this.mode;
  }

  aim(active: boolean) {
    this.isAiming = active;
    this.mount.position.lerp(new THREE.Vector3(active ? 0.13 : 0.49, active ? -0.33 : -0.39, active ? -0.58 : -0.72), 0.72);
  }

  trigger(active: boolean) {
    this.isFiring = active;
    if (active && this.mode === 'single') this.fireOnce();
    if (active && this.mode === 'burst' && this.burstRemaining === 0 && this.fireTimer <= 0) {
      const id = this.current.id;
      const rounds = id === 'potatnik' ? 3 : Math.min(3, this.current.ammo);
      if (rounds === 0 || (id === 'potatnik' && this.current.ammo < rounds)) {
        this.playTone(130, 0.07, 'square', 0.02);
        return;
      }
      this.burstWeapon = id;
      this.burstRemaining = rounds;
      this.burstTimer = 0;
      this.fireTimer = id === 'potatnik' ? 0.52 : 0.32;
      if (id === 'potatnik') {
        this.spendAmmo(id, rounds);
        this.fireQueue.length = 0;
        for (let i = 0; i < rounds; i++) this.fireQueue.push(id);
        this.playShotFeedback(id);
      }
    }
    if (active && this.mode === 'auto' && this.fireTimer <= 0) this.fireOnce();
  }

  private fireOnce() {
    if (this.fireTimer > 0 || this.current.ammo <= 0) {
      if (this.current.ammo <= 0) this.playTone(130, 0.07, 'square', 0.02);
      return;
    }
    if (this.current.id === 'rtx' && this.current.heat > 92) {
      this.playTone(160, 0.13, 'sawtooth', 0.02);
      this.fireTimer = 0.35;
      return;
    }

    const id = this.current.id;
    if (id === 'potatnik') {
      if (this.potatoCooldown > 0) return;
      this.spendAmmo(id, 3);
      this.potatoCooldown = 0.5;
      for (let i = 0; i < 3; i++) this.fireQueue.push(id);
      this.fireTimer = 0.52;
    } else {
      this.spendAmmo(id, 1);
      this.spawnProjectile(id);
      this.fireTimer = id === 'rtx' ? 0.42 : 0.135;
      if (id === 'rtx') this.current.heat = Math.min(100, this.current.heat + 17);
    }

    this.playShotFeedback(id);
  }

  private spendAmmo(id: WeaponId, amount: number) {
    this.ammoByWeapon[id] = Math.max(0, this.ammoByWeapon[id] - amount);
    if (this.current.id === id) this.current.ammo = this.ammoByWeapon[id];
  }

  private playShotFeedback(id: WeaponId) {
    this.recoilTarget.set(0, 0.018, 0.085 + (id === 'rtx' ? 0.06 : id === 'potatnik' ? 0.048 : 0.025));
    this.playShotSound(id);
    this.flashTimer = 0.075;
    this.muzzleLight.intensity = id === 'rtx' ? 4.8 : 2.2;
    this.emitChange();
  }

  private spawnProjectile(id: WeaponId) {
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(direction);
    const cone = id === 'potatnik' ? 0.14 : id === 'rtx' ? 0.045 : this.mode === 'burst' ? 0.024 : 0.01;
    direction.x += (Math.random() - 0.5) * cone;
    direction.y += (Math.random() - 0.5) * cone;
    direction.z += (Math.random() - 0.5) * cone;
    direction.normalize();

    let mesh: THREE.Mesh;
    const velocity = 38;
    let gravity = 6.5;
    if (id === 'dm72') {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffcf78 }));
      gravity = 0.6;
    } else if (id === 'rtx') {
      // Reuse prebuilt light-weight projectile resources: no shader compilation or GPU allocation on the first egg shot.
      mesh = new THREE.Mesh(RTX_EGG_GEOMETRY, RTX_EGG_MATERIAL);
    } else {
      mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.23, 0), new THREE.MeshStandardMaterial({ color: 0x9d7340, roughness: 0.94, flatShading: true }));
    }
    mesh.position.copy(origin).addScaledVector(direction, 0.78);
    mesh.castShadow = id !== 'dm72';
    this.scene.add(mesh);
    this.projectiles.push({ mesh, velocity: direction.multiplyScalar(velocity), gravity, life: id === 'dm72' ? 3 : 6, damage: this.current.damage, kind: id, spin: new THREE.Vector3(Math.random() * 6, Math.random() * 4, Math.random() * 5) });
    this.onShot?.(id, mesh.position.clone(), direction.clone());
  }

  private playShotSound(id: WeaponId) {
    const ctx = this.getAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (id === 'dm72') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(56, now + 0.095);
      gain.gain.setValueAtTime(0.1 * this.volumeScale, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.13);
      this.noiseBurst(0.034, 0.065, 0.09);
    } else if (id === 'rtx') {
      this.playTone(410, 0.12, 'triangle', 0.075);
      this.playTone(670, 0.17, 'sine', 0.035);
    } else {
      this.playTone(98, 0.085, 'sawtooth', 0.065);
      this.playTone(64, 0.12, 'triangle', 0.04);
    }
  }

  private playSwitchSound() {
    this.playTone(720, 0.032, 'square', 0.016);
    window.setTimeout(() => this.playTone(920, 0.04, 'sine', 0.013), 38);
  }

  private getAudio() {
    try {
      if (!this.audio) this.audio = new AudioContext();
      if (this.audio.state === 'suspended') void this.audio.resume();
      return this.audio;
    } catch {
      return undefined;
    }
  }

  private playTone(frequency: number, duration: number, type: OscillatorType, volume: number) {
    const ctx = this.getAudio();
    if (!ctx) return;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume * this.volumeScale, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + duration);
  }

  private noiseBurst(frequency: number, duration: number, volume: number) {
    const ctx = this.getAudio();
    if (!ctx) return;
    const size = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / size, 2);
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = 1700 + frequency * 24000;
    gain.gain.value = volume * this.volumeScale;
    source.buffer = buffer;
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  }

  private emitChange() {
    this.onChange?.({ ...this.current, modes: [...this.current.modes] }, this.mode);
  }

  update(delta: number) {
    const dt = Math.min(delta, 0.05);
    this.fireTimer = Math.max(0, this.fireTimer - dt);
    this.burstTimer -= dt;
    this.potatoCooldown = Math.max(0, this.potatoCooldown - dt);
    this.current.heat = Math.max(0, this.current.heat - dt * (this.current.id === 'rtx' ? 14 : 32));
    if (this.isFiring && this.mode === 'auto' && this.fireTimer <= 0) this.fireOnce();
    if (this.burstRemaining > 0 && this.burstTimer <= 0) {
      if (this.burstWeapon === 'potatnik') {
        const item = this.fireQueue.shift();
        if (item) this.spawnProjectile(item);
        this.burstRemaining -= 1;
        this.burstTimer = 0.13;
      } else {
        const id = this.burstWeapon;
        if (this.ammoByWeapon[id] <= 0) {
          this.burstRemaining = 0;
          this.fireQueue.length = 0;
        } else {
          this.spawnProjectile(id);
          this.spendAmmo(id, 1);
          this.playShotFeedback(id);
          this.burstRemaining -= 1;
          this.burstTimer = 0.105;
        }
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const projectile = this.projectiles[i];
      const old = projectile.mesh.position.clone();
      projectile.velocity.y -= projectile.gravity * dt;
      projectile.mesh.position.addScaledVector(projectile.velocity, dt);
      projectile.mesh.rotation.x += projectile.spin.x * dt;
      projectile.mesh.rotation.y += projectile.spin.y * dt;
      projectile.mesh.rotation.z += projectile.spin.z * dt;
      projectile.life -= dt;
      const floorHit = projectile.mesh.position.y <= 0.12;
      this.shotRay.set(old, projectile.velocity.clone().normalize());
      this.shotRay.far = old.distanceTo(projectile.mesh.position) + 0.1;
      const scenery = this.shotRay.intersectObjects(this.player.projectileTargets ?? [], true).find((hit) => hit.distance > 0.06);
      if (floorHit || scenery) {
        const at = scenery?.point ?? projectile.mesh.position.clone();
        this.onImpact?.(projectile.kind, at);
        if (projectile.kind !== 'dm72') this.makeImpact(at, projectile.kind);
        this.scene.remove(projectile.mesh);
        if (projectile.kind !== 'rtx') {
          projectile.mesh.geometry.dispose();
          (projectile.mesh.material as THREE.Material).dispose();
        }
        this.projectiles.splice(i, 1);
      } else if (projectile.life <= 0) {
        this.scene.remove(projectile.mesh);
        if (projectile.kind !== 'rtx') {
          projectile.mesh.geometry.dispose();
          (projectile.mesh.material as THREE.Material).dispose();
        }
        this.projectiles.splice(i, 1);
      }
    }

    this.updateImpactParticles(dt);

    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.muzzleLight.intensity = this.flashTimer > 0 ? this.muzzleLight.intensity * 0.81 : 0;
    this.recoilTarget.multiplyScalar(Math.exp(-10 * dt));
    this.recoilCurrent.lerp(this.recoilTarget, 1 - Math.exp(-21 * dt));
    this.model.position.copy(this.recoilCurrent);
    this.model.rotation.x = -this.recoilCurrent.z * 0.48;
    this.model.position.y = Math.sin(performance.now() * 0.0018) * (this.player.inputState.moving ? 0.008 : 0.003);
    const rtx = this.gunParts.get('rtx');
    if (rtx) {
      const fanSpeed = 2 + this.current.heat * 0.08;
      rtx.children.forEach((child, index) => {
        if (child instanceof THREE.Mesh && child.geometry instanceof THREE.CylinderGeometry && index > 5) child.rotation.x += dt * fanSpeed;
      });
    }
  }

  private makeImpact(position: THREE.Vector3, id: WeaponId) {
    for (let i = 0; i < 4 && this.impactParticles.length < MAX_IMPACT_PARTICLES; i++) {
      const direction = new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).normalize();
      const velocity = direction.multiplyScalar(2.5 + Math.random() * 4.5);
      this.impactParticles.push({ position: position.clone(), velocity, remaining: 0.28 + Math.random() * 0.12 });
    }
    this.syncImpactParticles();
  }

  private updateImpactParticles(dt: number) {
    for (let i = this.impactParticles.length - 1; i >= 0; i--) {
      const particle = this.impactParticles[i];
      particle.remaining -= dt;
      if (particle.remaining <= 0) {
        this.impactParticles.splice(i, 1);
      } else {
        particle.velocity.y -= 7 * dt;
        particle.position.addScaledVector(particle.velocity, dt);
      }
    }
    this.syncImpactParticles();
  }

  private syncImpactParticles() {
    this.impactMesh.count = this.impactParticles.length;
    for (let i = 0; i < this.impactParticles.length; i++) {
      const particle = this.impactParticles[i];
      this.impactDummy.position.copy(particle.position);
      this.impactDummy.scale.setScalar(Math.min(1, particle.remaining / 0.13));
      this.impactDummy.updateMatrix();
      this.impactMesh.setMatrixAt(i, this.impactDummy.matrix);
    }
    this.impactMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const projectile of this.projectiles) {
      this.scene.remove(projectile.mesh);
      if (projectile.kind !== 'rtx') {
        projectile.mesh.geometry.dispose();
        (projectile.mesh.material as THREE.Material).dispose();
      }
    }
    this.scene.remove(this.impactMesh);
    this.impactMesh.geometry.dispose();
    (this.impactMesh.material as THREE.Material).dispose();
    this.impactParticles.length = 0;
    this.scene.remove(this.shellGroup);
    this.camera.remove(this.mount);
    this.audio?.close();
  }
}

export { MODE_LABEL };
