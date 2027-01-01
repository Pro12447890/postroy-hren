import * as THREE from 'three';
import type { GameWorld } from './World';

export type PlayerInput = {
  locked: boolean;
  crouching: boolean;
  moving: boolean;
  sprinting: boolean;
  velocity: number;
  thirdPerson: boolean;
};

export type MovementFrame = {
  direction: THREE.Vector3;
  moving: boolean;
  crouching: boolean;
  sprinting: boolean;
  maxSpeed: number;
};

/** Pure keyboard→movement mapping so player movement can be tested without WebGL. */
export function movementFrame(keys: ReadonlySet<string>, yaw: number): MovementFrame {
  const forward = keys.has('KeyW') || keys.has('ArrowUp');
  const backward = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const crouching = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const sprinting = (keys.has('AltLeft') || keys.has('AltRight')) && !crouching;
  const direction = new THREE.Vector3();
  const flatRight = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const forwardAxis = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  if (forward) direction.add(forwardAxis);
  if (backward) direction.sub(forwardAxis);
  if (right) direction.add(flatRight);
  if (left) direction.sub(flatRight);
  const moving = direction.lengthSq() > 0.01;
  if (moving) direction.normalize();
  return { direction, moving, crouching, sprinting, maxSpeed: crouching ? 2.6 : sprinting ? 8.5 : 5.1 };
}

export function jumpAllowed(queued: boolean, grounded: boolean, crouching: boolean) {
  return queued && grounded && !crouching;
}

function material(color: number, roughness = 0.82, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
}

export class PlayerController {
  readonly position = new THREE.Vector3(-570, 0, 1260);
  readonly velocity = new THREE.Vector3();
  readonly avatar = new THREE.Group();
  readonly pitchPivot = new THREE.Object3D();
  readonly yawRoot = new THREE.Group();
  readonly keyStates = new Set<string>();
  readonly inputState: PlayerInput = { locked: false, crouching: false, moving: false, sprinting: false, velocity: 0, thirdPerson: false };
  isThirdPerson = false;
  sensitivity = 1;
  private yaw = 0.96;
  private pitch = -0.09;
  private active = false;
  private queuedJump = false;
  private cameraBlend = 0;
  private verticalSpeed = 0;
  private onGround = true;
  private crouchBlend = 0;
  private walkCycle = 0;
  private disposed = false;
  private readonly boom = new THREE.Ray();
  private readonly hit = new THREE.Vector3();
  private readonly moveScratch = new THREE.Vector3();
  private readonly flatForward = new THREE.Vector3();
  private readonly flatRight = new THREE.Vector3();
  get projectileTargets() { return this.world?.projectileTargets ?? []; }
  private readonly pointerLockChange = () => {
    this.inputState.locked = document.pointerLockElement === this.world.renderer.domElement;
  };
  private readonly keyDown = (event: KeyboardEvent) => {
    if (!this.active || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    this.keyStates.add(event.code);
    if (event.code === 'KeyV' && !event.repeat) this.isThirdPerson = !this.isThirdPerson;
    if (event.code === 'Space' && !event.repeat) this.queuedJump = true;
  };
  private readonly keyUp = (event: KeyboardEvent) => this.keyStates.delete(event.code);
  private readonly mouseMove = (event: MouseEvent) => {
    if (!this.active || (!this.inputState.locked && !(event.buttons & 4))) return;
    const sensitivity = 0.00165 * this.sensitivity;
    this.yaw -= event.movementX * sensitivity;
    this.pitch -= event.movementY * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.48, 1.42);
  };

  constructor(private readonly world: GameWorld) {
    this.createAvatar();
    this.yawRoot.add(this.avatar);
    this.world.playerRoot.position.copy(this.position);
    this.world.playerRoot.add(this.yawRoot, this.pitchPivot);
    this.pitchPivot.add(this.world.camera);
    this.world.camera.position.set(0, 0, 0);
    this.world.camera.rotation.order = 'YXZ';

    document.addEventListener('keydown', this.keyDown);
    document.addEventListener('keyup', this.keyUp);
    document.addEventListener('mousemove', this.mouseMove);
    document.addEventListener('pointerlockchange', this.pointerLockChange);
    window.addEventListener('blur', this.clearKeys);
    this.avatar.visible = false;
    this.applyCamera(0.016);
  }

  private clearKeys = () => {
    this.keyStates.clear();
    this.queuedJump = false;
    this.velocity.set(0, 0, 0);
    Object.assign(this.inputState, { moving: false, crouching: false, sprinting: false, velocity: 0 });
  };

  setActive(active: boolean) {
    this.active = active;
    if (!active) this.clearKeys();
  }

  get heading() { return this.yaw; }

  private createAvatar() {
    const green = material(0x1d7a39, 0.89);
    const greenLight = material(0x45a747, 0.82);
    const greenShade = material(0x13552e, 0.95);
    const cloth = material(0x353936, 0.92);
    const clothLight = material(0x50534e, 0.9);
    const skin = material(0xb88a5b, 0.87);
    const boots = material(0x161b19, 0.72);
    const black = material(0x020504, 0.98);
    const strap = material(0x9b6930, 0.72);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.94, 0.43), green);
    torso.position.y = 1.54;
    torso.castShadow = true;
    this.avatar.add(torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.69, 0.46, 0.08), greenLight);
    chest.position.set(0, 1.68, -0.245);
    chest.castShadow = true;
    this.avatar.add(chest);
    const hood = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), greenLight);
    hood.scale.set(0.9, 1.08, 0.93);
    hood.position.set(0, 2.47, 0);
    hood.castShadow = true;
    this.avatar.add(hood);
    const hoodInner = new THREE.Mesh(new THREE.IcosahedronGeometry(0.225, 1), black);
    hoodInner.scale.set(0.75, 1.0, 0.45);
    hoodInner.position.set(0, 2.46, -0.236);
    this.avatar.add(hoodInner);
    const hoodLip = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.075, 0.14), greenShade);
    hoodLip.position.set(0, 2.275, -0.29);
    this.avatar.add(hoodLip);

    // Softly articulated arms pivot at the shoulders for clean, seam-free motion.
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.45, 1.91, 0);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.55, 3, 6), green);
      sleeve.position.set(side * 0.05, -0.32, 0);
      sleeve.rotation.z = side * -0.12;
      sleeve.castShadow = true;
      shoulder.add(sleeve);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.145, 0.16, 7), greenShade);
      cuff.rotation.z = side * -0.12;
      cuff.position.set(side * 0.06, -0.65, 0);
      shoulder.add(cuff);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.17, 0.22), skin);
      hand.position.set(side * 0.07, -0.78, -0.01);
      hand.castShadow = true;
      shoulder.add(hand);
      this.avatar.add(shoulder);
      shoulder.userData.arm = side;
    }

    // Shoulder strap and a minimal backpack silhouette.
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.59, 0.23), greenShade);
    backpack.position.set(0, 1.61, 0.31);
    backpack.castShadow = true;
    this.avatar.add(backpack);
    const diagonalStrap = new THREE.Mesh(new THREE.BoxGeometry(0.69, 0.105, 0.06), strap);
    diagonalStrap.position.set(0.02, 1.8, -0.28);
    diagonalStrap.rotation.z = 0.29;
    this.avatar.add(diagonalStrap);

    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.2, 1.05, 0);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.54, 3, 7), cloth);
      leg.position.y = -0.34;
      leg.castShadow = true;
      hip.add(leg);
      const kneePatch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.25, 0.08), clothLight);
      kneePatch.position.set(0, -0.46, -0.14);
      hip.add(kneePatch);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.52), boots);
      boot.position.set(0, -0.78, -0.09);
      boot.castShadow = true;
      hip.add(boot);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.065, 0.52), black);
      sole.position.set(0, -0.88, -0.09);
      hip.add(sole);
      hip.userData.leg = side;
      this.avatar.add(hip);
    }

    this.avatar.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) {
        (object as THREE.Mesh).castShadow = true;
        (object as THREE.Mesh).receiveShadow = true;
      }
    });
    this.avatar.scale.setScalar(1.02);
  }

  update(delta: number) {
    if (this.disposed || !this.active) return;
    const dt = Math.min(delta, 0.05);
    const motion = movementFrame(this.keyStates, this.yaw);
    const { direction, moving, crouching, sprinting } = motion;
    const targetCrouch = crouching ? 1 : 0;
    this.crouchBlend = THREE.MathUtils.damp(this.crouchBlend, targetCrouch, 12, dt);

    const desiredX = moving ? direction.x * motion.maxSpeed : 0;
    const desiredZ = moving ? direction.z * motion.maxSpeed : 0;
    const acceleration = moving ? 15 : 12;
    this.velocity.x = THREE.MathUtils.damp(this.velocity.x, desiredX, acceleration, dt);
    this.velocity.z = THREE.MathUtils.damp(this.velocity.z, desiredZ, acceleration, dt);

    const nextX = this.position.x + this.velocity.x * dt;
    const nextZ = this.position.z + this.velocity.z * dt;
    if (this.world.canStandAt(nextX, this.position.z, 0.55, this.position.y)) this.position.x = nextX;
    else this.velocity.x = 0;
    if (this.world.canStandAt(this.position.x, nextZ, 0.55, this.position.y)) this.position.z = nextZ;
    else this.velocity.z = 0;

    if (jumpAllowed(this.queuedJump, this.onGround, crouching)) {
      this.verticalSpeed = 5.7;
      this.onGround = false;
      window.dispatchEvent(new CustomEvent('game:jump'));
    }
    this.queuedJump = false;
    this.verticalSpeed -= 15.5 * dt;
    this.position.y += this.verticalSpeed * dt;
    if (this.position.y <= 0) {
      this.position.y = 0;
      this.verticalSpeed = 0;
      this.onGround = true;
    }

    this.inputState.crouching = crouching;
    this.inputState.moving = moving;
    this.inputState.sprinting = sprinting;
    this.inputState.velocity = this.velocity.length();
    this.inputState.thirdPerson = this.isThirdPerson;
    this.walkCycle += dt * (moving ? 8 + (sprinting ? 4 : 0) : 0);
    this.avatar.scale.y = 1.02 - 0.25 * this.crouchBlend;
    this.avatar.position.y = -0.08 + (moving && this.onGround ? Math.abs(Math.sin(this.walkCycle * 2)) * 0.025 : 0);
    this.avatar.rotation.z = moving ? Math.sin(this.walkCycle) * 0.026 : 0;
    this.avatar.children.forEach((child) => {
      const swing = moving && this.onGround ? Math.sin(this.walkCycle) : 0;
      if (child.userData.leg !== undefined) child.rotation.x = swing * child.userData.leg * 0.42;
      if (child.userData.arm !== undefined) child.rotation.x = -swing * child.userData.arm * 0.3;
    });

    this.world.playerRoot.position.copy(this.position);
    this.yawRoot.rotation.y = this.yaw;
    this.applyCamera(dt);
  }

  private applyCamera(dt: number) {
    const eyeHeight = 2.25 - this.crouchBlend * 0.61;
    const bob = this.inputState.moving && this.onGround ? Math.sin(this.walkCycle * 2) * 0.026 : 0;
    this.pitchPivot.position.set(0, eyeHeight + bob, 0);
    const camera = this.world.camera;
    this.cameraBlend = THREE.MathUtils.damp(this.cameraBlend, this.isThirdPerson ? 1 : 0, 12, dt);
    if (!this.isThirdPerson && this.cameraBlend < 0.001) this.cameraBlend = 0;
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    // The camera is a child of the eye pivot. Only the boom offset is local;
    // the wall test, in contrast, needs a ray in world coordinates.
    camera.position.set(1.16, 0.58, 5.9).applyQuaternion(camera.quaternion).multiplyScalar(this.cameraBlend);
    if (this.cameraBlend > 0) {
      this.boom.origin.copy(this.position).add(this.pitchPivot.position);
      this.boom.direction.copy(camera.position).normalize();
      let distance = camera.position.length();
      if (this.boom.direction.y < 0) distance = Math.min(distance, (0.36 - this.boom.origin.y) / this.boom.direction.y);
      for (const box of this.world.colliders) {
        if (this.boom.intersectBox(box, this.hit)) distance = Math.min(distance, Math.max(0, this.hit.distanceTo(this.boom.origin) - 0.23));
      }
      camera.position.copy(this.boom.direction).multiplyScalar(distance);
    }
    this.avatar.visible = camera.position.lengthSq() > 1.1;
  }

  reset(position = new THREE.Vector3(-570, 0, 1260)) {
    this.clearKeys();
    this.yaw = 0.96;
    this.pitch = -0.09;
    this.position.copy(position);
    this.world.playerRoot.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.verticalSpeed = 0;
    this.onGround = true;
  }

  dispose() {
    this.disposed = true;
    document.removeEventListener('keydown', this.keyDown);
    document.removeEventListener('keyup', this.keyUp);
    document.removeEventListener('mousemove', this.mouseMove);
    document.removeEventListener('pointerlockchange', this.pointerLockChange);
    window.removeEventListener('blur', this.clearKeys);
    if (document.pointerLockElement === this.world.renderer.domElement) document.exitPointerLock();
  }
}
