import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Modelling kit for the story world. Every prop is sculpted from primitives in code, then merged
 * into one vertex-coloured mesh, so a whole truck or market stall costs a single draw call.
 */

export type V3 = [number, number, number];

export const C = {
  skin: '#d98a58',
  hair: '#2b1a20',
  ink: '#22152b',
  kurta: '#1f8a83',
  kurtaLight: '#5bb5a2',
  marigold: '#ffb12b',
  cream: '#fff0cf',
  tomato: '#f5351f',
  tomatoDark: '#c8200f',
  leaf: '#7cc142',
  leafDark: '#3f8f3a',
  brand: '#155734',
  brandOrange: '#d97706',
  wood: '#c98445',
  woodDark: '#8c5230',
  onion: '#a63a78',
  potato: '#c99a5b',
  denim: '#35507a',
  steel: '#8d97ab',
  tyre: '#26202f',
  road: '#5a5468',
  glow: '#ffd98a',
};

export const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const pop = (x: number) => {
  const t = clamp01(x);
  return 1 + (t - 1) ** 2 * (2.7 * t - 1);
};
/** Frame-rate independent damping factor. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/* ------------------------------------------------------------------ materials */

const ramp = (() => {
  const n = 64;
  const data = new Uint8Array(n);
  const step = (a: number, b: number, x: number) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < n; i += 1) {
    const u = i / (n - 1);
    data[i] = Math.round(255 * (0.08 * step(0.3, 0.5, u) + 0.57 * step(0.5, 0.63, u) + 0.35 * step(0.72, 0.9, u)));
  }
  const t = new THREE.DataTexture(data, n, 1, THREE.RedFormat);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();

/** Uniforms shared by every toon material, so the sky can tint the rim light of the whole world. */
export const shared = {
  uRim: { value: new THREE.Color('#ffd9a0') },
  uTime: { value: 0 },
};

export function makeToon(opts: { wind?: boolean; map?: THREE.Texture; side?: THREE.Side } = {}) {
  const mat = new THREE.MeshToonMaterial({
    vertexColors: !opts.map,
    gradientMap: ramp,
    map: opts.map ?? null,
    side: opts.side ?? THREE.FrontSide,
  });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uRim = shared.uRim;
    s.uniforms.uTime = shared.uTime;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace(
        '#include <opaque_fragment>',
        `float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
         outgoingLight += uRim * rimF * (0.35 + 0.65 * clamp(normal.y, 0.0, 1.0)) * (0.25 + diffuseColor.rgb) * 0.75;
         #include <opaque_fragment>`,
      );
    if (opts.wind) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           float windP = instanceMatrix[3].x * 0.6 + instanceMatrix[3].z;
           float sway = max(0.0, position.y) * 0.035;
           transformed.x += sin(uTime * 1.4 + windP) * sway;
           transformed.z += cos(uTime * 1.1 + windP * 1.3) * sway * 0.6;
         #endif`,
      );
    }
  };
  mat.customProgramCacheKey = () => (opts.wind ? 'sz-wind' : 'sz');
  return mat;
}

export const toon = makeToon();
export const foliage = makeToon({ wind: true });
export const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });

/* ------------------------------------------------------------------ builder */

export interface PartOpts {
  r?: V3;
  glow?: boolean;
  seg?: number;
  round?: number;
}

const Y = new THREE.Vector3(0, 1, 0);

export class Kit {
  private lit: THREE.BufferGeometry[] = [];
  private bright: THREE.BufferGeometry[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Everything added inside `fn` is placed relative to the given transform. */
  at(p: V3, r: V3 | number, s: number, fn: () => void): this {
    const rot = typeof r === 'number' ? ([0, r, 0] as V3) : r;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(s, s, s),
    );
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    fn();
    this.stack.pop();
    return this;
  }

  raw(geo: THREE.BufferGeometry, color: string, m: THREE.Matrix4, glow = false): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    Object.keys(g.attributes).forEach((k) => k !== 'position' && k !== 'normal' && g.deleteAttribute(k));
    g.applyMatrix4(this.stack[this.stack.length - 1].clone().multiply(m));
    const col = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) arr.set([col.r, col.g, col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    (glow ? this.bright : this.lit).push(g);
    return this;
  }

  put(geo: THREE.BufferGeometry, color: string, p: V3, s: V3 = [1, 1, 1], o: PartOpts = {}): this {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? [0, 0, 0])));
    return this.raw(geo, color, new THREE.Matrix4().compose(new THREE.Vector3(...p), q, new THREE.Vector3(...s)), o.glow);
  }

  /** Rounded box, full extents. */
  box(p: V3, s: V3, color: string, o: PartOpts = {}): this {
    const r = Math.min(o.round ?? 0.06, Math.min(...s) * 0.49);
    return this.put(new RoundedBoxGeometry(s[0], s[1], s[2], o.seg ?? 2, r), color, p, [1, 1, 1], o);
  }

  /** Ellipsoid, radii. */
  ball(p: V3, s: V3 | number, color: string, o: PartOpts = {}): this {
    const n = o.seg ?? 18;
    return this.put(new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7)), color, p, typeof s === 'number' ? [s, s, s] : s, o);
  }

  /** Cheap blob for foliage and produce piles. */
  blob(p: V3, s: V3 | number, color: string, o: PartOpts = {}): this {
    return this.put(new THREE.IcosahedronGeometry(1, o.seg ?? 1), color, p, typeof s === 'number' ? [s, s, s] : s, o);
  }

  cyl(p: V3, rTop: number, rBot: number, h: number, color: string, o: PartOpts = {}): this {
    return this.put(new THREE.CylinderGeometry(rTop, rBot, h, o.seg ?? 20), color, p, [1, 1, 1], o);
  }

  torus(p: V3, radius: number, tube: number, color: string, o: PartOpts & { arc?: number } = {}): this {
    return this.put(new THREE.TorusGeometry(radius, tube, 8, o.seg ?? 24, o.arc ?? Math.PI * 2), color, p, [1, 1, 1], o);
  }

  lathe(p: V3, profile: [number, number][], color: string, s: V3 = [1, 1, 1], o: PartOpts = {}): this {
    const pts = profile.map(([x, y]) => new THREE.Vector2(x, y));
    return this.put(new THREE.LatheGeometry(pts, o.seg ?? 24), color, p, s, o);
  }

  rod(a: V3, b: V3, radius: number, color: string, o: PartOpts = {}): this {
    const va = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(va);
    const h = d.length();
    const m = new THREE.Matrix4().compose(
      va.addScaledVector(d, 0.5),
      new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()),
      new THREE.Vector3(1, 1, 1),
    );
    return this.raw(new THREE.CylinderGeometry(radius, radius, h, o.seg ?? 8), color, m, o.glow);
  }

  extrude(p: V3, shape: THREE.Shape, depth: number, color: string, o: PartOpts = {}): this {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
    return this.put(g, color, p, [1, 1, 1], o);
  }

  geometry(): THREE.BufferGeometry {
    return mergeGeometries(this.lit)!;
  }

  build(cast = true): THREE.Group {
    const g = new THREE.Group();
    if (this.lit.length) {
      const m = new THREE.Mesh(mergeGeometries(this.lit)!, toon);
      m.castShadow = cast;
      m.receiveShadow = true;
      g.add(m);
    }
    if (this.bright.length) g.add(new THREE.Mesh(mergeGeometries(this.bright)!, glowMat));
    return g;
  }
}

export interface Placement {
  p: V3;
  ry?: number;
  s?: number | V3;
}

export function scatter(kit: Kit, spots: Placement[], mat: THREE.Material = foliage, cast = true): THREE.InstancedMesh {
  return instances(kit.geometry(), spots, mat, cast);
}

function instances(geo: THREE.BufferGeometry, spots: Placement[], mat: THREE.Material, cast: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const o = new THREE.Object3D();
  spots.forEach((s, i) => {
    o.position.set(...s.p);
    o.rotation.set(0, s.ry ?? 0, 0);
    if (Array.isArray(s.s)) o.scale.set(...s.s);
    else o.scale.setScalar(s.s ?? 1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  });
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Like `scatter`, but split into slices along the road so the renderer can skip every slice that
 * is off screen. Use it for anything spread over the whole world.
 */
export function scatterSliced(kit: Kit, spots: Placement[], mat: THREE.Material = foliage, cast = true, width = 34): THREE.Group {
  const bins = new Map<number, Placement[]>();
  spots.forEach((s) => {
    const b = Math.floor(s.p[0] / width);
    bins.set(b, [...(bins.get(b) ?? []), s]);
  });
  const g = new THREE.Group();
  const geo = kit.geometry();
  bins.forEach((list) => g.add(instances(geo, list, mat, cast)));
  return g;
}

/* ------------------------------------------------------------------ canvas textures */

export interface Painted {
  texture: THREE.CanvasTexture;
  paint: (draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) => void;
}

export function painted(w: number, h: number): Painted {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return {
    texture,
    paint: (draw) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h);
      texture.needsUpdate = true;
    },
  };
}

/** A flat painted panel (hoarding, shop sign, phone screen). */
export function panel(w: number, h: number, art: Painted, lit = true): THREE.Mesh {
  const mat = lit ? makeToon({ map: art.texture }) : new THREE.MeshBasicMaterial({ map: art.texture, fog: false, transparent: true });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.receiveShadow = lit;
  return m;
}

export const roundRect = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
};
