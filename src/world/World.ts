import * as THREE from 'three';
import { REGIONS, REGION_SIZE } from './regions';

export type EnvironmentState = {
  phase: number;
  clockText: string;
  daylight: number;
  weather: string;
};

const WORLD_SIZE = 4096;
const WORLD_HALF = WORLD_SIZE / 2;
export const DAY_LENGTH_SECONDS = 900;
const cellCenter = (cell: number) => (cell + 0.5) / REGION_SIZE * WORLD_SIZE - WORLD_HALF;

/** Convert world-space X/Z coordinates to a source-map tile. Every row is
 * normalized independently, so hand-painted rasters with unequal row widths work. */
export function regionAt(x: number, z: number, regions: readonly string[] = REGIONS, size = REGION_SIZE) {
  if (!regions.length || size <= 0) return 'L';
  const u = THREE.MathUtils.clamp((x + WORLD_HALF) / WORLD_SIZE, 0, 0.999999999);
  const v = THREE.MathUtils.clamp((z + WORLD_HALF) / WORLD_SIZE, 0, 0.999999999);
  const mapRow = Math.floor(v * size);
  const row = regions[Math.floor(mapRow * regions.length / size)] ?? '';
  return row[Math.floor(u * row.length)] ?? 'L';
}

/** Circular player-footprint collision against normalized water and 3D boxes. */
export function canOccupy(
  x: number,
  z: number,
  radius = 0.55,
  y = 0,
  colliders: readonly THREE.Box3[] = [],
  region: (x: number, z: number) => string = (px, pz) => regionAt(px, pz),
) {
  if (x < -WORLD_HALF + radius || x > WORLD_HALF - radius || z < -WORLD_HALF + radius || z > WORLD_HALF - radius) return false;
  // Center + four cardinals + four diagonal samples catches banks more reliably.
  const diagonal = radius * Math.SQRT1_2;
  for (const [dx, dz] of [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius],[diagonal,diagonal],[-diagonal,diagonal],[diagonal,-diagonal],[-diagonal,-diagonal]]) {
    if (region(x + dx, z + dz) === 'W') return false;
  }
  for (const box of colliders) {
    if (y > box.max.y || y + 2.4 < box.min.y) continue;
    const nearestX = THREE.MathUtils.clamp(x, box.min.x, box.max.x);
    const nearestZ = THREE.MathUtils.clamp(z, box.min.z, box.max.z);
    if ((x - nearestX) ** 2 + (z - nearestZ) ** 2 < radius ** 2) return false;
  }
  return true;
}

/** Pure clock step, deliberately not frame-clamped: world.update receives real delta. */
export function environmentAt(startTime: number, elapsed: number): EnvironmentState {
  const phase = ((startTime + elapsed / DAY_LENGTH_SECONDS) % 1 + 1) % 1;
  const angle = phase * Math.PI * 2 - Math.PI * 0.5;
  const sunY = Math.sin(angle);
  const daylight = THREE.MathUtils.smoothstep(sunY, -0.22, 0.3);
  const minutes = Math.floor(phase * 24 * 60);
  const hh = Math.floor(minutes / 60).toString().padStart(2, '0');
  const mm = (minutes % 60).toString().padStart(2, '0');
  return { phase, clockText: `${hh}:${mm}`, daylight, weather: 'облака по расписанию' };
}

function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

export class GameWorld {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  readonly ambient: THREE.HemisphereLight;
  readonly playerRoot = new THREE.Group();
  readonly cloudGroups: THREE.Group[] = [];
  readonly stars: THREE.Points;
  readonly skyMaterial: THREE.ShaderMaterial;
  readonly colliders: THREE.Box3[] = [];
  readonly projectileTargets: THREE.Object3D[] = [];
  private readonly projectileProxies: THREE.Mesh[] = [];
  private cloudMaterial!: THREE.MeshStandardMaterial;
  private cloudPuffs?: THREE.InstancedMesh;
  private cloudMatrices: THREE.Matrix4[] = [];
  private cloudStarts: number[] = [];
  private cloudCounts: number[] = [];
  private readonly mapTexture: THREE.Texture;
  private elapsed = 0;
  private readonly startTime = 0.28;
  private readonly shadowTargets: THREE.Object3D[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(67, window.innerWidth / window.innerHeight, 0.1, 18000);
    this.camera.position.set(-500, 4.2, 1090);

    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uDay: { value: 0.8 }, uSunset: { value: 0 } },
      vertexShader: `varying vec3 vWorld; void main(){ vec4 p=modelMatrix*vec4(position,1.0); vWorld=normalize(p.xyz); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vWorld; uniform float uTime; uniform float uDay; uniform float uSunset;
        void main(){
          float h=clamp(vWorld.y*0.5+0.5,0.0,1.0);
          vec3 nightTop=vec3(0.015,0.035,0.105), nightHorizon=vec3(0.075,0.12,0.24);
          vec3 dayTop=vec3(0.09,0.38,0.76), dayHorizon=vec3(0.76,0.84,0.91);
          vec3 top=mix(nightTop,dayTop,uDay); vec3 horizon=mix(nightHorizon,dayHorizon,uDay);
          vec3 c=mix(horizon,top,pow(h,0.48));
          vec3 cloudBand=vec3(0.18,0.23,0.32);
          c=mix(cloudBand,c,smoothstep(0.002,0.14,abs(vWorld.y)));
          float broadHaze=exp(-abs(vWorld.y)*22.0);
          c=mix(c,vec3(0.93,0.82,0.66),broadHaze*uSunset*0.28);
          float band=smoothstep(0.45,0.84,1.0-abs(vWorld.y-0.08));
          c=mix(c,vec3(1.0,0.4,0.23),band*uSunset*0.68);
          float haze=pow(max(0.0,1.0-abs(vWorld.y)),11.0); c+=vec3(0.13,0.22,0.28)*haze*uDay;
          float zenith=pow(max(0.0,vWorld.y),2.2);
          c+=vec3(0.08,0.13,0.21)*zenith*uDay;
          gl_FragColor=vec4(c,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });

    const sky = new THREE.Mesh(new THREE.SphereGeometry(12000, 32, 18), this.skyMaterial);
    this.scene.add(sky);
    this.scene.fog = new THREE.FogExp2(0x93c9df, 0.000044);

    this.ambient = new THREE.HemisphereLight(0xd5efff, 0x284323, 1.65);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xfff1d7, 2.9);
    this.sun.position.set(-1200, 1600, -1400);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.camera.left = -190;
    this.sun.shadow.camera.right = 190;
    this.sun.shadow.camera.top = 190;
    this.sun.shadow.camera.bottom = -190;
    this.sun.shadow.camera.near = 0.1;
    this.sun.shadow.camera.far = 500;
    this.sun.shadow.bias = -0.00015;
    this.sun.target = this.playerRoot;
    this.scene.add(this.sun, this.sun.target);

    this.mapTexture = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/terrain-clean.jpg`);
    this.mapTexture.colorSpace = THREE.SRGBColorSpace;
    this.mapTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    // Plane UVs are flipped on upload by Three.js; this keeps the north edge at negative Z.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE),
      new THREE.MeshStandardMaterial({ map: this.mapTexture, roughness: 0.96, metalness: 0, color: 0xffffff }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.position.y = -0.16;
    this.scene.add(ground);
    this.makeMapStructures();
    this.makeForest();
    this.makeFields();
    this.makeClouds();
    this.stars = this.makeStars();
    this.scene.add(this.playerRoot);
    this.makeCollisionProxy(-700, 0, 1160, 53, 14, 42);
    this.makeCollisionProxy(-305, 0, 1154, 24, 58, 24);
    this.makeCollisionProxy(-776, 0, 1154, 225, 27, 92);
    this.makeAirport();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = () => {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private makeAirport() {
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x555956, roughness: 0.88, metalness: 0.04 });
    const concrete = new THREE.MeshStandardMaterial({ color: 0xa6a8a4, roughness: 0.91 });
    const terminalMat = new THREE.MeshStandardMaterial({ color: 0x252c2b, roughness: 0.42, metalness: 0.48 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x92c6d1, roughness: 0.16, metalness: 0.3, transparent: true, opacity: 0.86, clearcoat: 0.85 });
    const marking = new THREE.MeshStandardMaterial({ color: 0xf6f2db, roughness: 0.74, emissive: 0x5a4b22, emissiveIntensity: 0.06 });
    const green = new THREE.MeshStandardMaterial({ color: 0xb8ef56, roughness: 0.4, emissive: 0x527e1e, emissiveIntensity: 0.12 });

    const runway = new THREE.Group();
    runway.position.set(-300, -0.1, 640);
    this.scene.add(runway);
    this.addBox(runway, [108, 0.32, 560], [0, 0, 0], asphalt, false);
    this.addBox(runway, [1.5, 0.04, 475], [0, 0.19, 0], marking, false);
    for (let i = 0; i < 11; i++) this.addBox(runway, [4.6, 0.035, 15], [0, 0.2, -218 + i * 43.6], marking, false);
    for (const side of [-1, 1]) {
      this.addBox(runway, [1, 0.04, 520], [side * 45, 0.19, 0], marking, false);
      for (let i = 0; i < 20; i++) {
        const z = -238 + i * 25;
        this.addBox(runway, [3.4, 0.05, 11], [side * 38, 0.2, z], marking, false);
      }
    }

    const apron = new THREE.Group();
    apron.position.set(-570, -0.08, 1140);
    this.scene.add(apron);
    this.addBox(apron, [610, 0.25, 390], [-22, 0, 0], concrete, false);
    this.addBox(apron, [356, 0.28, 226], [128, 0.03, -86], asphalt, false);
    this.addBox(apron, [180, 0.3, 240], [-210, 0.04, 18], new THREE.MeshStandardMaterial({ color: 0x9ea19e, roughness: 0.95 }), false);
    // Terminal concourse: a bright roof, dark steel ribs, glass curtain wall, three numbered gates.
    this.addBox(apron, [225, 23, 81], [-206, 12, 14], terminalMat, true);
    this.addBox(apron, [233, 2.8, 92], [-206, 24.2, 14], new THREE.MeshStandardMaterial({ color: 0x92a59e, roughness: 0.28, metalness: 0.56 }), true);
    this.addBox(apron, [210, 13, 1.1], [-206, 12, 55], glass, true);
    this.addBox(apron, [210, 2, 1.3], [-206, 5.4, 55.8], new THREE.MeshStandardMaterial({ color: 0xe1f7ef, emissive: 0x537c70, emissiveIntensity: 0.4 }), false);
    for (let i = 0; i < 10; i++) {
      const x = -310 + i * 23;
      this.addBox(apron, [1.4, 19, 1.8], [x, 12, 55.7], new THREE.MeshStandardMaterial({ color: 0x384340, metalness: 0.75, roughness: 0.3 }), true);
    }
    for (let gate = 0; gate < 3; gate++) {
      const gx = -272 + gate * 75;
      this.addBox(apron, [41, 0.35, 56], [gx, 0.3, -130], new THREE.MeshStandardMaterial({ color: gate === 1 ? 0x777f80 : 0xc3c6c1, roughness: 0.86 }), false);
      this.addBox(apron, [40, 0.12, 2], [gx, 0.58, -101], marking, false);
      this.addBox(apron, [3, 0.12, 4], [gx - 14, 0.58, -158], green, false);
    }
    // Parking stand numbers and service road.
    for (let i = 0; i < 8; i++) {
      const x = -70 + i * 34;
      this.addBox(apron, [1.2, 0.05, 83], [x, 0.19, -73], marking, false);
      this.addBox(apron, [16, 0.05, 1.2], [x + 7.5, 0.19, -114], marking, false);
    }
    this.addBox(apron, [115, 0.24, 66], [276, 0, -5], concrete, false);
    this.addBox(apron, [140, 0.2, 23], [284, 0.1, 15], asphalt, false);
    this.addBox(apron, [85, 0.18, 17], [52, 0.1, -10], asphalt, false);

    // Sculptural control tower beside the main entrance.
    const tower = new THREE.Group();
    // The apron itself is at (-570,1140). Convert desired world coordinates
    // into apron-local coordinates; otherwise the nested group adds the offset twice.
    tower.position.set(265, 0, 14);
    apron.add(tower);
    this.addBox(tower, [24, 40, 24], [0, 20, 0], terminalMat, true);
    this.addBox(tower, [43, 13, 43], [0, 43, 0], glass, true);
    this.addBox(tower, [48, 3.5, 48], [0, 51, 0], new THREE.MeshStandardMaterial({ color: 0x263b38, metalness: 0.65, roughness: 0.28 }), true);
    this.addBox(tower, [1.3, 8, 42], [0, 44, 22], marking, false);
    this.addBox(tower, [1.3, 8, 42], [0, 44, -22], marking, false);

    // Approach lights and tower beacon.
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff4d38, emissive: 0xff1605, emissiveIntensity: 3 });
    for (let i = 0; i < 8; i++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.25, 8, 6), beaconMat);
      lamp.position.set(-300 + (i % 2 ? 8 : -8), 1.2, 365 + i * 62);
      this.scene.add(lamp);
    }
    const redBeacon = new THREE.Mesh(new THREE.SphereGeometry(2, 10, 8), beaconMat);
    redBeacon.position.set(0, 57, 0);
    tower.add(redBeacon);

    // Small freestanding workshop hanger to the west of the spawn corridor.
    const hangar = new THREE.Group();
    hangar.position.set(-700, 0, 1160);
    this.scene.add(hangar);
    const hangarMat = new THREE.MeshStandardMaterial({ color: 0x45544d, roughness: 0.75, metalness: 0.32 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb8c5b2, roughness: 0.48, metalness: 0.48 });
    this.addBox(hangar, [53, 12, 42], [0, 6, 0], hangarMat, true);
    this.addBox(hangar, [57, 2, 46], [0, 13, 0], roofMat, true);
    this.addBox(hangar, [30, 8, 0.45], [0, 4, 21.3], new THREE.MeshStandardMaterial({ color: 0x1e2c2a, metalness: 0.5, roughness: 0.44 }), false);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 0.2), new THREE.MeshStandardMaterial({ color: 0xc6f568, emissive: 0x507c22, emissiveIntensity: 0.5 }));
    sign.position.set(0, 9, 21.6);
    hangar.add(sign);
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 768; signCanvas.height = 128;
    const signContext = signCanvas.getContext('2d');
    if (signContext) {
      signContext.fillStyle = '#14221b'; signContext.fillRect(0, 0, signCanvas.width, signCanvas.height);
      signContext.fillStyle = '#d3ff86'; signContext.font = '700 78px Segoe UI, Arial';
      signContext.textAlign = 'center'; signContext.textBaseline = 'middle';
      signContext.fillText('АНГАР 04  ·  ЗАНУДОВО', signCanvas.width / 2, signCanvas.height / 2);
      const signTexture = new THREE.CanvasTexture(signCanvas);
      signTexture.colorSpace = THREE.SRGBColorSpace;
      const label = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.34), new THREE.MeshBasicMaterial({ map: signTexture }));
      label.position.set(0, 9, 21.72);
      hangar.add(label);
    }
    this.colliders.push(
      new THREE.Box3(new THREE.Vector3(-888.5, 0, 1113.5), new THREE.Vector3(-663.5, 24, 1194.5)),
      new THREE.Box3(new THREE.Vector3(-727, 0, 1138), new THREE.Vector3(-673, 15, 1182)),
    );

    // Ground taxiway connecting apron and the runway.
    const taxi = new THREE.Group();
    taxi.position.set(-390, -0.03, 890);
    taxi.rotation.y = -0.25;
    this.scene.add(taxi);
    this.addBox(taxi, [62, 0.22, 360], [0, 0, 0], asphalt, false);
    this.addBox(taxi, [1.2, 0.03, 325], [0, 0.14, 0], marking, false);

    // Collision volumes, in airport-local world coordinates.
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-910, 0, 1095), new THREE.Vector3(-680, 35, 1192)));
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-320, 0, 1150), new THREE.Vector3(-292, 58, 1178)));
    void apron;
  }

  private makeMapStructures() {
    const random = seeded(344189);
    const colors = [0x485b3f, 0x737a52, 0xa1a082, 0x454d42];
    const buildings: THREE.Mesh[] = [];
    // Sparse fictional settlements follow the map's named village clusters while leaving the runway clear.
    const centers = [
      { x: 870, z: 55, count: 30, scale: 0.8 },
      { x: 440, z: 430, count: 15, scale: 0.64 },
      { x: 1220, z: -490, count: 14, scale: 0.68 },
    ];
    for (const area of centers) {
      for (let i = 0; i < area.count; i++) {
        const width = 14 + random() * 22;
        const height = 5 + random() * 13;
        const depth = 13 + random() * 26;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(width, height, depth),
          new THREE.MeshStandardMaterial({ color: colors[Math.floor(random() * colors.length)], roughness: 0.9 }),
        );
        mesh.position.set(area.x + (random() - 0.5) * 390 * area.scale, height / 2, area.z + (random() - 0.5) * 320 * area.scale);
        mesh.rotation.y = (random() - 0.5) * 0.36;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        buildings.push(mesh);
      }
    }
    const group = new THREE.Group();
    group.add(...buildings);
    this.scene.add(group);
  }

  private makeForest() {
    const random = seeded(84502);
    const trunks: THREE.Object3D[] = [];
    const crowns: THREE.Object3D[] = [];
    for (let row = 0; row < REGION_SIZE; row++) {
      const line = REGIONS[Math.floor(row * REGIONS.length / REGION_SIZE)] ?? '';
      for (let col = 0; col < REGION_SIZE; col++) {
        if (line[Math.floor(col * line.length / REGION_SIZE)] !== 'F') continue;
        // Keep the airport apron and the main access road visible; the trees still follow the original forest boundary.
        const mapX = cellCenter(col);
        const mapZ = cellCenter(row);
        if (mapX > -930 && mapX < 75 && mapZ > 950 && mapZ < 1330) continue;
        const n = random() < 0.63 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const x = mapX + (random() - 0.5) * 59;
          const z = mapZ + (random() - 0.5) * 59;
          const trunk = new THREE.Object3D();
          trunk.position.set(x, 4 + random() * 5, z);
          const scale = 0.7 + random() * 1.45;
          trunk.scale.set(scale, scale, scale);
          trunk.rotation.y = random() * Math.PI * 2;
          trunks.push(trunk);
          const crown = new THREE.Object3D();
          crown.position.set(x, 9 + random() * 8, z);
          crown.scale.set(5 + random() * 7, 6 + random() * 8, 5 + random() * 7);
          crown.rotation.y = random() * Math.PI * 2;
          crowns.push(crown);
        }
      }
    }
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x493a2b, roughness: 1 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x1f5137, roughness: 0.95, flatShading: false });
    this.addInstances(new THREE.CylinderGeometry(1.1, 2.2, 12, 5), trunkMat, trunks);
    this.addInstances(new THREE.SphereGeometry(1, 10, 8), crownMat, crowns);
  }

  private makeFields() {
    const random = seeded(1212);
    const field = new THREE.Group();
    const cropMaterials = [0x809e31, 0xa6b647, 0x65a736].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
    // Small crop lines and farm-shed silhouettes, concentrated in the map's southern fields.
    for (let i = 0; i < 340; i++) {
      const x = -500 + random() * 1700;
      const z = 1740 + random() * 190;
      const row = Math.floor((z + WORLD_HALF) / WORLD_SIZE * REGION_SIZE);
      const col = Math.floor((x + WORLD_HALF) / WORLD_SIZE * REGION_SIZE);
      const region = REGIONS[row]?.[col];
      if (region !== 'G' && region !== 'L') continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(12 + random() * 20, 0.24, 2.2), cropMaterials[Math.floor(random() * cropMaterials.length)]);
      mesh.position.set(x, 0.17, z);
      mesh.rotation.y = (random() - 0.5) * 0.14;
      field.add(mesh);
    }
    this.scene.add(field);
  }

  private makeClouds() {
    const random = seeded(202612);
    this.cloudMaterial = new THREE.MeshStandardMaterial({
      color: 0xd7e8f2,
      roughness: 0.96,
      metalness: 0,
      transparent: false,
      flatShading: false,
      depthWrite: false,
    });
    const cloudGeo = new THREE.SphereGeometry(1, 12, 8);
    cloudGeo.scale(1.03, 0.72, 1.08);
    const cloudMatrices: THREE.Matrix4[] = [];
    for (let i = 0; i < 96; i++) {
      const group = new THREE.Group();
      const x = (random() - 0.5) * 3900;
      const z = (random() - 0.5) * 3900;
      const y = 165 + random() * 120;
      group.position.set(x, y, z);
      const size = 35 + random() * 58;
      const blobs = 4 + Math.floor(random() * 4);
      this.cloudStarts.push(cloudMatrices.length);
      this.cloudCounts.push(blobs);
      for (let b = 0; b < blobs; b++) {
        const puffTransform = new THREE.Object3D();
        puffTransform.position.set((random() - 0.5) * size * 1.4, size * (0.18 + random() * 0.18), (random() - 0.5) * size * 0.86);
        puffTransform.scale.set(size * (0.49 + random() * 0.44), size * (0.44 + random() * 0.22), size * (0.46 + random() * 0.38));
        puffTransform.rotation.set((random() - 0.5) * 0.2, random() * Math.PI, (random() - 0.5) * 0.2);
        puffTransform.updateMatrix();
        cloudMatrices.push(puffTransform.matrix.clone());
      }
      group.userData.drift = 1.2 + random() * 3.8;
      this.cloudGroups.push(group);
    }
    const cloud = new THREE.InstancedMesh(cloudGeo, this.cloudMaterial, cloudMatrices.length);
    cloud.name = 'Сглаженные облачные кластеры';
    cloud.castShadow = false;
    cloud.receiveShadow = false;
    cloud.frustumCulled = false;
    let index = 0;
    for (let c = 0; c < this.cloudGroups.length; c++) {
      const group = this.cloudGroups[c];
      const root = new THREE.Matrix4().makeTranslation(group.position.x, group.position.y, group.position.z);
      const count = this.cloudCounts[c];
      for (let i = 0; i < count; i++, index++) {
        cloud.setMatrixAt(index, new THREE.Matrix4().multiplyMatrices(root, cloudMatrices[index]));
        cloud.setColorAt(index, new THREE.Color().setHSL(0.56, 0.17, 0.84 + random() * 0.12));
      }
    }
    cloud.instanceMatrix.needsUpdate = true;
    this.cloudMatrices = cloudMatrices;
    this.cloudPuffs = cloud;
    this.scene.add(cloud);
  }

  private makeStars() {
    const random = seeded(94590);
    const positions: number[] = [];
    for (let i = 0; i < 1600; i++) {
      const y = random() * 1.72 - 0.05;
      const angle = random() * Math.PI * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      positions.push(Math.cos(angle) * r * 10500, y * 10500, Math.sin(angle) * r * 10500);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({ color: 0xd5edff, size: 7.5, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
    const result = new THREE.Points(geometry, material);
    this.scene.add(result);
    return result;
  }

  private addInstances(geometry: THREE.BufferGeometry, material: THREE.Material, objects: THREE.Object3D[]) {
    const mesh = new THREE.InstancedMesh(geometry, material, objects.length);
    const matrix = new THREE.Matrix4();
    objects.forEach((obj, index) => {
      obj.updateMatrix();
      matrix.copy(obj.matrix);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.scene.add(mesh);
  }

  /** Sparse invisible proxy geometry: detailed instanced foliage/clouds never take part in projectile rays. */
  private makeCollisionProxy(x: number, y: number, z: number, width: number, height: number, depth: number) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
    );
    mesh.position.set(x, y + height / 2, z);
    mesh.name = 'projectile-collider';
    this.projectileProxies.push(mesh);
    this.projectileTargets.push(mesh);
    this.scene.add(mesh);
  }

  addProjectileTarget(target: THREE.Object3D) {
    if (!this.projectileTargets.includes(target)) this.projectileTargets.push(target);
  }
  removeProjectileTarget(target: THREE.Object3D) {
    const index = this.projectileTargets.indexOf(target);
    if (index >= 0) this.projectileTargets.splice(index, 1);
  }

  private addBox(group: THREE.Group, size: [number, number, number], position: [number, number, number], material: THREE.Material, castShadow: boolean) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (castShadow) this.shadowTargets.push(mesh);
    return mesh;
  }

  getRegionAt(x: number, z: number) {
    return regionAt(x, z);
  }

  canStandAt(x: number, z: number, radius = 0.55, y = 0) {
    return canOccupy(x, z, radius, y, this.colliders);
  }

  update(delta: number, playerPosition: THREE.Vector3): EnvironmentState {
    const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    this.elapsed += dt;
    const environment = environmentAt(this.startTime, this.elapsed);
    const angle = environment.phase * Math.PI * 2 - Math.PI * 0.5;
    const sunY = Math.sin(angle);
    const daylight = environment.daylight;
    const sunset = THREE.MathUtils.clamp(1 - Math.abs(sunY) * 4.2, 0, 1) * THREE.MathUtils.smoothstep(daylight, 0.04, 0.85);
    this.skyMaterial.uniforms.uTime.value = this.elapsed;
    this.skyMaterial.uniforms.uDay.value = daylight;
    this.skyMaterial.uniforms.uSunset.value = sunset;
    this.sun.position.set(playerPosition.x + Math.cos(angle) * 1350, playerPosition.y + sunY * 1600, playerPosition.z + Math.sin(angle) * 1350);
    this.sun.intensity = 0.13 + daylight * 3.3;
    this.sun.color.set(sunset > 0.2 ? 0xffad72 : 0xfff3df);
    this.ambient.intensity = 0.36 + daylight * 1.55;
    this.ambient.color.set(daylight > 0.2 ? 0xd4efff : 0x778ac7);
    this.ambient.groundColor.set(daylight > 0.2 ? 0x324927 : 0x12172c);
    (this.stars.material as THREE.PointsMaterial).opacity = (1 - daylight) * 0.94;
    (this.scene.fog as THREE.FogExp2).density = 0.000039 + (1 - daylight) * 0.000039;
    this.cloudMaterial.color.setRGB(0.46 + 0.54 * daylight, 0.51 + 0.49 * daylight, 0.68 + 0.32 * daylight);
    for (const cloud of this.cloudGroups) {
      cloud.position.x += Math.min(dt, 0.1) * Number(cloud.userData.drift ?? 1.2);
      if (cloud.position.x > WORLD_HALF + 140) cloud.position.x = -WORLD_HALF - 140;
    }
    if (this.cloudPuffs) {
      const root = new THREE.Matrix4();
      const combined = new THREE.Matrix4();
      for (let c = 0; c < this.cloudGroups.length; c++) {
        const group = this.cloudGroups[c];
        root.makeTranslation(group.position.x, group.position.y, group.position.z);
        const start = this.cloudStarts[c];
        for (let i = 0; i < this.cloudCounts[c]; i++) {
          const index = start + i;
          this.cloudPuffs.setMatrixAt(index, combined.multiplyMatrices(root, this.cloudMatrices[index]));
        }
      }
      this.cloudPuffs.instanceMatrix.needsUpdate = true;
    }
    return environment;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    window.removeEventListener('resize', this.handleResize);
    this.mapTexture.dispose();
    if (this.cloudPuffs) {
      this.scene.remove(this.cloudPuffs);
      this.cloudPuffs.geometry.dispose();
    }
    for (const cloud of this.cloudGroups) {
      this.scene.remove(cloud);
    }
    this.cloudMaterial.dispose();
    for (const mesh of this.projectileProxies) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.renderer.dispose();
  }
}
