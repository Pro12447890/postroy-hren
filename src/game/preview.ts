import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { VehicleWorkshop } from './workshop';

// Share the actual meshes' geometry and materials, but not their scene transforms.
// The workshop owns those resources. The preview only owns its grid and highlight.
export class AssemblyPreview {
  private readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(36, 1, 0.03, 300);
  private readonly renderer: T.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly grid = new T.GridHelper(40, 80, 0x95bb78, 0x384b47);
  private readonly bounds = new T.Box3();
  private readonly highlight = new T.Box3Helper(this.bounds, 0xc2ff53);
  private readonly observer: ResizeObserver;
  private readonly ray = new T.Raycaster();
  private readonly down = new T.Vector2();
  private model = new T.Group();
  private radius = 4;
  private frame = 0;

  constructor(private canvas: HTMLCanvasElement, private workshop: VehicleWorkshop) {
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.camera.position.set(7, 5, -9);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = Math.PI * 0.96;
    this.controls.addEventListener('change', this.invalidate);
    const key = new T.DirectionalLight(0xffefcd, 3.2);
    const rim = new T.DirectionalLight(0xa4e5ff, 2.6);
    key.position.set(2, 5, -4); rim.position.set(-3, 3, 4);
    this.scene.add(key, rim, new T.HemisphereLight(0xf4ffff, 0x8a9e86, 1.65), this.grid, this.highlight);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(canvas);
    canvas.addEventListener('pointerdown', this.pointerDown);
    canvas.addEventListener('pointerup', this.pick);
    this.resize();
    this.sync(true);
  }

  private invalidate = () => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderer.render(this.scene, this.camera);
    });
  };

  private resize = () => {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fit();
  };

  fit() {
    const halfFov = T.MathUtils.degToRad(this.camera.fov * 0.5);
    const limiting = Math.min(halfFov, Math.atan(Math.tan(halfFov) * this.camera.aspect));
    this.camera.position.setLength(1.08 * this.radius / Math.sin(limiting));
    this.controls.minDistance = this.radius * 0.35;
    this.controls.maxDistance = Math.max(this.radius * 12, this.camera.position.length() * 2);
    this.controls.update();
    this.invalidate();
  }

  sync(fit = false) {
    this.scene.remove(this.model);
    this.model = this.workshop.vehicle.clone(true);
    this.scene.add(this.model);
    const box = new T.Box3().setFromObject(this.model);
    const center = box.getCenter(new T.Vector3());
    this.model.position.sub(center);
    this.model.updateMatrixWorld(true);
    this.grid.position.y = box.isEmpty() ? 0 : box.min.y - center.y - 0.025;
    const selected = this.model.children[this.workshop.selected];
    this.highlight.visible = !!selected;
    if (selected) this.bounds.setFromObject(selected, true).expandByScalar(0.04);
    const radius = Math.max(1.25, box.getBoundingSphere(new T.Sphere()).radius);
    const ratio = radius / this.radius;
    this.radius = radius;
    if (fit || ratio > 1.02 || ratio < 0.85) this.fit();
    this.invalidate();
  }

  private pointerDown = (e: PointerEvent) => { this.down.set(e.clientX, e.clientY); };
  private pick = (e: PointerEvent) => {
    if (e.button !== 0 || this.down.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 4) return;
    const rect = this.canvas.getBoundingClientRect();
    const point = new T.Vector2(2 * (e.clientX - rect.left) / rect.width - 1, 1 - 2 * (e.clientY - rect.top) / rect.height);
    this.ray.setFromCamera(point, this.camera);
    const hit = this.ray.intersectObject(this.model, true)[0];
    if (!hit) return;
    let node = hit.object;
    while (node.parent && node.parent !== this.model) node = node.parent;
    this.workshop.select(node.userData.index);
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.canvas.removeEventListener('pointerdown', this.pointerDown);
    this.canvas.removeEventListener('pointerup', this.pick);
    this.controls.removeEventListener('change', this.invalidate);
    this.controls.dispose();
    this.highlight.dispose(); this.grid.dispose(); this.renderer.dispose();
  }
}
