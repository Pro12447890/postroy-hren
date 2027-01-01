import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import '@fontsource/unbounded/500.css';
import '@fontsource/unbounded/600.css';
import '@fontsource/unbounded/700.css';
import '@fontsource/unbounded/800.css';
import '@fontsource/unbounded/900.css';
import './style.css';
import * as THREE from 'three';
import { GameWorld } from './world/World';
import { PlayerController } from './world/Player';
import { VehicleWorkshop } from './game/workshop';
import { WeaponSystem, type WeaponId } from './game/weapons';
import { GameInterface, type Panel } from './ui/Interface';
import { WorkshopPanel } from './ui/WorkshopPanel';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
const uiRoot = document.querySelector<HTMLDivElement>('#ui-root');
if (!canvas || !uiRoot) throw new Error('Game canvas or UI root is missing');

let world: GameWorld;
try {
  world = new GameWorld(canvas);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  uiRoot.innerHTML = `<div class="boot-error"><b>3D-МИР НЕ ЗАГРУЗИЛСЯ.</b><p>${message}</p><small>Проверь WebGL в Chrome/Edge и обнови страницу.</small></div>`;
  throw error;
}

const player = new PlayerController(world);
const weapons = new WeaponSystem(world.camera, world.scene, player);
const workshop = new VehicleWorkshop(world.scene);
world.addProjectileTarget(workshop.root);
let workshopPanel: WorkshopPanel | undefined;

const ui = new GameInterface(uiRoot, {
  onStart: weapon => {
    player.setActive(true);
    weapons.switchWeapon(weapon);
    world.renderer.domElement.focus({ preventScroll: true });
    requestLock();
  },
  onSlot: index => {
    if (index < 3) {
      weapons.switchWeapon((['dm72', 'rtx', 'potatnik'] as const)[index]);
      if (ui.panel === 'inventory') ui.show(null);
      return;
    }
    if (index === 3) {
      if (workshop.addPart('block')) ui.toast('Блок 2 × 2 добавлен на верстак');
      else ui.toast('Достигнут предел сборки — 96 деталей');
    } else if (index === 4) {
      ui.show('workshop');
    } else if (index === 5) {
      weapons.refill();
      ui.toast('Боезапас пополнен. Бухгалтерию потом.');
    } else {
      workshop.downloadBuild();
      ui.toast('Чертёж сборки скачан в JSON');
    }
    if (ui.panel === 'inventory') ui.show(null);
  },
  onPanel: (panel: Panel | null) => {
    player.setActive(ui.started && !panel);
    workshopPanel?.show(panel === 'workshop');
    if (panel) {
      weapons.trigger(false);
      weapons.aim(false);
      if (document.pointerLockElement) document.exitPointerLock();
    } else if (ui.started) {
      requestLock();
    }
  },
  onSettings: () => {
    player.sensitivity = ui.sensitivity;
    weapons.volumeScale = ui.volume;
    applyQuality(ui.quality, false);
  },
  onRespawn: () => player.reset(),
});

workshopPanel = new WorkshopPanel(uiRoot, workshop);
player.sensitivity = ui.sensitivity;
weapons.volumeScale = ui.volume;
applyQuality(ui.quality, false);
workshop.onChange = () => {
  ui.setBuildCount(workshop.parts.length, 96);
  if (ui.panel === 'workshop') workshopPanel?.refresh();
};
weapons.onChange = (info, mode) => ui.setWeapon(info, mode);
ui.setBuildCount(workshop.parts.length, 96);

function requestLock() {
  if (document.pointerLockElement === world.renderer.domElement) return;
  try {
    const result = world.renderer.domElement.requestPointerLock();
    if (result instanceof Promise) void result.catch(() => undefined);
  } catch { /* Headless WebGL and browser policies can deny pointer lock. */ }
}

function applyQuality(level: string, announce = true) {
  const pixelRatio = level === 'ultra' ? 1.35 : level === 'balanced' ? 0.85 : 1.1;
  world.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatio));
  world.renderer.shadowMap.enabled = level !== 'balanced';
  if (announce && ui.started) ui.toast(`Качество: ${level === 'ultra' ? '«а потянет?»' : level === 'balanced' ? 'разумно' : 'красиво'}`);
}

let hasCapturedPointer = false;
const pointerLockChange = () => {
  const locked = document.pointerLockElement === world.renderer.domElement;
  if (locked) hasCapturedPointer = true;
  if (locked && ui.panel === 'pause') {
    ui.show(null);
  } else if (!locked && hasCapturedPointer && ui.started && ui.panel === null) {
    ui.show('pause');
  }
};
document.addEventListener('pointerlockchange', pointerLockChange);

const onMouseDown = (event: MouseEvent) => {
  if (!ui.started || ui.panel) return;
  if (event.button === 0) weapons.trigger(true);
  else if (event.button === 2) weapons.aim(true);
};
const onMouseUp = (event: MouseEvent) => {
  if (event.button === 0) weapons.trigger(false);
  else if (event.button === 2) weapons.aim(false);
};
const onContextMenu = (event: MouseEvent) => event.preventDefault();
document.addEventListener('mousedown', onMouseDown);
document.addEventListener('mouseup', onMouseUp);
document.addEventListener('contextmenu', onContextMenu);

const onKeyDown = (event: KeyboardEvent) => {
  if (!ui.started || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;

  if (event.code === 'Escape') {
    if (ui.panel) ui.show(null);
    else ui.show('pause');
    return;
  }
  if (event.code === 'KeyO') {
    ui.show(ui.panel === 'settings' ? null : 'settings');
    return;
  }
  if (event.code === 'F1') {
    event.preventDefault();
    ui.show(ui.panel === 'help' ? null : 'help');
    return;
  }
  if (ui.panel) {
    if (event.code === 'Tab' || event.code === 'KeyB') {
      event.preventDefault();
      ui.show(null);
    }
    return;
  }

  if (event.code === 'KeyR') {
    ui.toast(`Режим огня: ${weapons.cycleMode()}`);
  } else if (event.code === 'KeyB') {
    ui.show('workshop');
  } else if (event.code === 'Tab') {
    event.preventDefault();
    ui.show('inventory');
  } else if (event.code === 'KeyE' && player.position.distanceTo(workshop.root.position) < 12) {
    ui.show('workshop');
  } else if (event.code === 'KeyF') {
    weapons.refill();
    ui.toast('Боезапас пополнен');
  } else if (/^Digit[1-7]$/.test(event.code)) {
    ui.selectSlot(Number(event.code.slice(-1)) - 1);
  }
};
document.addEventListener('keydown', onKeyDown);

const onCanvasClick = () => {
  if (ui.started && !ui.panel && document.pointerLockElement !== world.renderer.domElement) requestLock();
};
world.renderer.domElement.addEventListener('click', onCanvasClick);

let previousTime = performance.now();
let fpsStart = previousTime;
let fpsFrames = 0;
let disposed = false;
const animate = (now: number) => {
  if (disposed) return;
  requestAnimationFrame(animate);
  const delta = Math.max(0, (now - previousTime) / 1000);
  previousTime = now;
  const environment = world.update(delta, player.position);
  if (ui.started && !ui.panel) {
    player.update(delta);
    weapons.update(delta);
  }
  ui.setEnvironment(environment);
  ui.setPlayer(player.inputState);
  ui.setNearWorkshop(player.position.distanceTo(workshop.root.position) < 7.2);
  const mapPlayer = uiRoot.querySelector<HTMLElement>('.map-player');
  if (mapPlayer) {
    mapPlayer.style.left = `${THREE.MathUtils.clamp((player.position.x + 2048) / 4096 * 100, 1, 99)}%`;
    mapPlayer.style.top = `${THREE.MathUtils.clamp((player.position.z + 2048) / 4096 * 100, 1, 99)}%`;
  }
  if (++fpsFrames && now - fpsStart >= 700) {
    ui.setFPS(Math.round(fpsFrames * 1000 / (now - fpsStart)));
    fpsStart = now;
    fpsFrames = 0;
  }
  world.render();
};
requestAnimationFrame(animate);

window.addEventListener('beforeunload', () => {
  disposed = true;
  workshopPanel?.dispose();
  player.dispose();
  weapons.dispose();
  workshop.dispose();
  world.removeProjectileTarget(workshop.root);
  world.dispose();
  ui.dispose();
  document.removeEventListener('pointerlockchange', pointerLockChange);
  document.removeEventListener('mousedown', onMouseDown);
  document.removeEventListener('mouseup', onMouseUp);
  document.removeEventListener('contextmenu', onContextMenu);
  document.removeEventListener('keydown', onKeyDown);
  world.renderer.domElement.removeEventListener('click', onCanvasClick);
});
