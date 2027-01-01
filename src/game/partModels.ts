import * as T from 'three';
import { PAINTS, type BuildPartId, type PaintId, type XYZ } from './parts';

const half = Math.PI / 2;
const steel = 0xa2b0b5, dark = 0x222c32, gold = 0xffac30, glass = 0x70d7e0, white = 0xe6ebe5;

/** Local -Z is the nose; only the shell material is painted. */
export function createPart(id: BuildPartId, paint: PaintId) {
  const group = new T.Group();
  group.name = id;
  const materials = new Map<number, T.MeshStandardMaterial>();
  function mesh(geo: T.BufferGeometry, xyz: XYZ, color = -1) {
    let mat = materials.get(color);
    if (!mat) {
      mat = new T.MeshStandardMaterial({ color: color === -1 ? PAINTS[paint].color : color,
        flatShading: true, metalness: color === steel ? 0.65 : 0.18, roughness: color === glass ? 0.15 : 0.58 });
      if (color === glass || color === gold) { mat.emissive.copy(mat.color); mat.emissiveIntensity = 0.25; }
      materials.set(color, mat);
    }
    const obj = new T.Mesh(geo, mat);
    obj.castShadow = obj.receiveShadow = true;
    obj.position.set(...xyz);
    group.add(obj);
    return obj;
  }
  const box = (size: XYZ, at: XYZ = [0, 0, 0], c?: number) => mesh(new T.BoxGeometry(...size), at, c);
  function cyl(r: number, h: number, at: XYZ, c?: number, axis: 'x'|'y'|'z' = 'y', base = r) {
    const obj = mesh(new T.CylinderGeometry(r, base, h, 16), at, c);
    if (axis === 'z') obj.rotation.x = half;
    if (axis === 'x') obj.rotation.z = -half;
    return obj;
  }
  function ball(r: number, at: XYZ, c?: number, scale: XYZ = [1, 1, 1]) {
    mesh(new T.SphereGeometry(r, 16, 10), at, c).scale.set(...scale);
  }
  function studs(nx: number, nz: number, y: number) {
    for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++)
      cyl(0.13, 0.09, [(x - (nx - 1) / 2) * 0.5, y, (z - (nz - 1) / 2) * 0.5]);
  }
  const sides = [-1, 1];
  switch (id) {
    case 'body':
      cyl(0.5, 3.6, [0, 0, 0], -1, 'z', 0.61);
      cyl(0.61, 0.77, [0, 0, -2.18], -1, 'z', 0.11);
      ball(0.54, [0, 0.4, -0.6], glass, [0.84, 0.75, 1.6]);
      for (const z of [-1.54, 1.36]) cyl(0.61, 0.11, [0, 0, z], white, 'z');
      break;
    case 'hull':
      box([2.63, 0.84, 4.05]); box([2.5, 0.33, 3.1], [0, 0.5, 0.23]);
      box([2.61, 0.25, 1.26], [0, 0.4, -1.6]).rotation.x = -0.37;
      for (const s of sides) box([0.25, 0.22, 0.08], [s * 0.94, 0.12, -2.05], gold);
      break;
    case 'block': box([1, 0.5, 1]); studs(2, 2, 0.29); break;
    case 'plate': box([2.5, 0.2, 3]); studs(5, 6, 0.14); break;
    case 'beam':
      box([3.5, 0.45, 0.33]);
      for (let x = -1.5; x <= 1.5; x += 0.5) cyl(0.12, 0.345, [x, 0, 0], dark, 'z');
      break;
    case 'hinge': cyl(0.54, 0.18, [0, 0, 0], steel); cyl(0.43, 0.43, [0, 0, 0]); box([1.38, 0.16, 0.28], [0, 0.28, 0], dark); break;
    case 'wedge': box([1.95, 0.35, 1.5]).rotation.x = -0.45; box([1.95, 0.12, 1.4], [0, -0.32, 0], dark); break;
    case 'cab':
      box([1.55, 0.52, 1.54]); box([1.46, 0.77, 1.4], [0, 0.61, 0], glass);
      box([1.62, 0.13, 1.59], [0, 1.06, 0]);
      for (const s of sides) for (const t of sides) box([0.1, 0.8, 0.1], [s * 0.72, 0.62, t * 0.7], dark);
      break;
    case 'track':
      box([0.66, 0.92, 3.63], [0, 0, 0], dark);
      for (let i = -2; i <= 2; i++) {
        cyl(0.48, 0.72, [0, 0, i * 0.83], dark, 'x'); cyl(0.34, 0.76, [0, 0, i * 0.83], -1, 'x');
        cyl(0.13, 0.8, [0, 0, i * 0.83], steel, 'x');
      }
      for (const s of sides) for (let i = -6; i <= 6; i++) box([0.77, 0.13, 0.26], [0, s * 0.5, i * 0.3], 0x485257);
      break;
    case 'wheel': case 'tire': case 'caster': {
      const r = id === 'tire' ? 0.77 : id === 'caster' ? 0.23 : 0.46;
      cyl(r, r * 0.77, [0, 0, 0], dark, 'x'); cyl(r * 0.62, r * 0.81, [0, 0, 0], steel, 'x');
      cyl(r * 0.32, r * 0.92, [0, 0, 0], -1, 'x');
      if (id === 'tire') for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8;
        box([0.63, 0.15, 0.21], [0, r * Math.cos(a), r * Math.sin(a)], dark).rotation.x = a;
      }
      if (id === 'caster') box([0.4, 0.13, 0.5], [0, 0.31, 0], steel);
      if (id === 'wheel') box([1.1, 0.12, 0.14], [0, 0.15, 0], steel);
      break;
    }
    case 'ski': box([0.48, 0.14, 3.2]); box([0.48, 0.14, 0.8], [0, 0.14, -1.94]).rotation.x = 0.4; box([0.14, 0.7, 0.4], [0, 0.38, 0], steel); break;
    case 'float': mesh(new T.CapsuleGeometry(0.39, 2.95, 5, 12), [0, 0, 0]).rotation.x = half; box([0.13, 0.72, 1], [0, 0.46, 0], steel); break;
    case 'axle': cyl(0.12, 3, [0, 0, 0], steel, 'x'); ball(0.31, [0, 0, 0]); for (const s of sides) cyl(0.27, 0.2, [s * 1.44, 0, 0], dark, 'x'); break;
    case 'leg': cyl(0.12, 1.47, [0, 0, 0], steel); cyl(0.21, 0.8, [0, 0.32, 0]); cyl(0.27, 0.22, [0, -0.72, 0], dark, 'y', 0.5); break;
    case 'nozzle':
      cyl(0.79, 1.24, [0, 0, 0], -1, 'z', 0.31); cyl(0.82, 0.16, [0, 0, 0.62], steel, 'z');
      cyl(0.71, 0.04, [0, 0, 0.72], dark, 'z'); cyl(0.42, 0.06, [0, 0, 0.73], gold, 'z');
      for (let i = 0; i < 3; i++) cyl(0.36 + 0.074 * i, 0.07, [0, 0, -0.57 + i * 0.18], steel, 'z');
      break;
    case 'engine': case 'ion': {
      const ion = id === 'ion';
      cyl(0.54, 1.18, [0, 0, 0], -1, 'z', 0.65);
      for (let i = 0; i < (ion ? 5 : 2); i++) cyl(0.63 - i * 0.01, 0.09, [0, 0, -0.15 + i * 0.18], ion ? glass : steel, 'z');
      cyl(0.49, 0.28, [0, 0, 0.64], dark, 'z'); cyl(0.38, 0.05, [0, 0, 0.78], ion ? glass : gold, 'z');
      break;
    }
    case 'booster': cyl(0.41, 3.5, [0, 0, 0], -1, 'z'); cyl(0.41, 0.86, [0, 0, -2.18], white, 'z', 0.03); cyl(0.44, 0.52, [0, 0, 1.94], dark, 'z', 0.26); break;
    case 'propeller': case 'fan': case 'tailRotor': {
      const r = id === 'fan' ? 0.79 : id === 'tailRotor' ? 0.68 : 1.32;
      const n = id === 'fan' ? 9 : id === 'tailRotor' ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const a = 2 * Math.PI * i / n;
        box([0.18, r, 0.1], [-Math.sin(a) * r / 2, Math.cos(a) * r / 2, 0]).rotation.z = a;
      }
      cyl(0.19, 0.3, [0, 0, 0], gold, 'z');
      if (id === 'fan') mesh(new T.TorusGeometry(0.88, 0.12, 8, 24), [0, 0, 0], steel);
      if (id === 'tailRotor') group.children.forEach(o => { o.position.applyAxisAngle(new T.Vector3(0, 1, 0), half); o.rotateOnWorldAxis(new T.Vector3(0, 1, 0), half); });
      break;
    }
    case 'rotor': cyl(0.15, 1.5, [0, -0.7, 0], steel); for (let i = 0; i < 2; i++) box([8.5, 0.1, 0.26], [0, i * 0.075, 0]).rotation.y = i * half; cyl(0.25, 0.25, [0, 0, 0], gold); break;
    case 'motor': box([1.22, 0.75, 0.94]); for (let i = -2; i <= 2; i++) box([0.1, 0.25, 0.81], [i * 0.21, 0.43, 0], steel); cyl(0.17, 0.7, [0.44, 0.32, 0.54], dark); break;
    case 'wing': case 'canard': {
      const length = id === 'wing' ? 4 : 1.53;
      for (const s of sides) {
        box([length, 0.16, length * 0.22 + 0.31], [s * length / 2, 0, 0]).rotation.y = -s * 0.16;
        box([0.28, 0.2, length * 0.22 + 0.3], [s * (length - 0.15), 0, length * 0.077], s > 0 ? gold : white);
      }
      break;
    }
    case 'fin': box([0.16, 1.18, 1.02], [0, 0.33, 0]).rotation.x = 0.26; box([2.66, 0.13, 0.7], [0, 0.1, 0.22]); break;
    case 'delta': {
      const shape = new T.Shape(); shape.moveTo(0, -2.4); shape.lineTo(3.6, 1.4); shape.lineTo(-3.6, 1.4); shape.closePath();
      mesh(new T.ExtrudeGeometry(shape, { depth: 0.17, bevelEnabled: false }), [0, 0.085, 0]).rotation.x = half;
      break;
    }
    case 'spoiler': box([3, 0.15, 0.58]).rotation.x = 0.21; for (const s of sides) box([0.12, 0.64, 0.3], [s, -0.32, 0], dark); break;
    case 'cone': cyl(0.69, 1.6, [0, 0, -0.3], -1, 'z', 0.025); cyl(0.7, 0.16, [0, 0, 0.44], gold, 'z'); break;
    case 'rocket': cyl(0.68, 4.02, [0, 0, 0], -1, 'z'); for (const z of [-1.69, 1.69]) cyl(0.71, 0.25, [0, 0, z], white, 'z'); cyl(0.7, 0.12, [0, 0, 0], dark, 'z'); break;
    case 'weapon': box([0.99, 0.47, 0.94]); for (const x of [-0.32, 0, 0.32]) { cyl(0.145, 1.21, [x, 0, -0.41], dark, 'z'); ball(0.14, [x, 0, -1.03], 0xb27e3f); } break;
    case 'cannon': cyl(0.92, 0.23, [0, -0.32, 0], dark); cyl(0.74, 0.66, [0, 0.04, 0], -1, 'y', 1.08); cyl(0.14, 2.96, [0, 0.04, -1.88], steel, 'z'); cyl(0.2, 0.55, [0, 0.04, -3.26], dark, 'z'); box([0.65, 0.14, 0.62], [0, 0.39, 0]); break;
    case 'radar': cyl(0.1, 1, [0, -0.43, 0], steel); cyl(0.2, 0.42, [0, 0, 0], -1, 'z', 0.83).rotation.x = 1.14; ball(0.11, [0, 0.22, -0.5], gold); break;
    case 'antenna': cyl(0.05, 2.1, [0, 0.5, 0], steel); cyl(0.19, 0.44, [0, -0.31, 0]); ball(0.105, [0, 1.56, 0], gold); break;
    case 'light': cyl(0.31, 0.51, [0, 0, 0], -1, 'z', 0.48); cyl(0.41, 0.08, [0, 0, -0.27], 0xffde83, 'z'); box([0.28, 0.42, 0.23], [0, -0.4, 0], steel); break;
    case 'winch': cyl(0.3, 1.14, [0, 0, 0], dark, 'x'); for (const s of sides) cyl(0.45, 0.14, [s * 0.56, 0, 0], -1, 'x'); mesh(new T.TorusGeometry(0.21, 0.055, 8, 16, Math.PI * 1.64), [0, -0.38, -0.23], gold); break;
    case 'tank': mesh(new T.CapsuleGeometry(0.43, 1.5, 4, 12), [0, 0, 0]).rotation.x = half; for (const s of sides) cyl(0.46, 0.18, [0, 0, s * 0.52], steel, 'z'); break;
    case 'solar': box([2.86, 0.12, 1.73]); for (let x = -2; x <= 2; x++) for (let z = -1; z <= 1; z++) box([0.52, 0.05, 0.51], [0.56 * x, 0.08, z * 0.55], 0x315c96); break;
    case 'fridge': box([1.12, 2.07, 1.04]); for (const y of [-0.37, 0.69]) { box([1.08, y < 0 ? 1.28 : 0.63, 0.12], [0, y, -0.56], white); box([0.07, 0.4, 0.09], [-0.39, y, -0.64], dark); } break;
    case 'tub':
      box([1.22, 0.19, 2.44], [0, -0.21, 0], white);
      for (const s of sides) { box([0.16, 0.72, 2.58], [s * 0.64, 0.04, 0]); box([1.34, 0.72, 0.16], [0, 0.04, s * 1.23]); }
      cyl(0.07, 0.48, [0, 0.61, 1.21], steel); box([0.15, 0.14, 0.34], [0, 0.83, 1.07], steel); break;
    case 'duck':
      ball(0.47, [0, 0, 0], 0xffcc32, [1, 0.8, 1.28]); ball(0.33, [0, 0.41, -0.35], 0xffcc32);
      box([0.39, 0.12, 0.32], [0, 0.36, -0.72], 0xff6833);
      for (const s of sides) { ball(0.057, [s * 0.19, 0.49, -0.606], dark); ball(0.22, [s * 0.41, 0.02, 0.04], -1, [0.48, 0.8, 1.4]); } break;
    case 'spring': {
      const pts = Array.from({length: 91}, (_, i) => new T.Vector3(0.34 * Math.cos(i * 0.35), i / 60 - 0.75, 0.34 * Math.sin(i * 0.35)));
      mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 90, 0.075, 6), [0, 0, 0]); break;
    }
    case 'siren': cyl(0.38, 0.18, [0, -0.09, 0], dark); cyl(0.27, 0.42, [0, 0.21, 0], 0xff4636, 'y', 0.33); cyl(0.29, 0.07, [0, 0.44, 0]); break;
    case 'seat': box([0.88, 0.21, 0.92]); box([0.88, 1.13, 0.22], [0, 0.51, 0.41]).rotation.x = 0.13; cyl(0.18, 0.56, [0, -0.33, 0], steel); break;
    case 'flag': cyl(0.045, 2.37, [0, 0.52, 0], steel); box([1.33, 0.78, 0.055], [0.69, 1.26, 0]); box([1.33, 0.14, 0.065], [0.69, 1.1, 0], gold); break;
    case 'crate': box([1.5, 1.1, 1.27], [0, 0, 0], 0xb38352); for (const s of sides) { box([0.14, 1.16, 1.32], [s * 0.56, 0, 0]); box([1.59, 0.12, 0.09], [0, 0, s * 0.67], 0xe1bd87).rotation.z = 0.59; } break;
    default: id satisfies never;
  }
  return group;
}
