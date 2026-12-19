import * as THREE from 'three';
import { C, Kit, clamp01, damp, lerp, makeToon, toon, type V3 } from './kit';

/* ------------------------------------------------------------------ people */

export interface PersonLook {
  shirt: string;
  trim?: string;
  pants?: string;
  skin?: string;
  hair?: string;
  hairStyle?: 'short' | 'bun' | 'pigtails';
  hat?: 'pheta' | 'cap' | 'beanie' | 'headset' | 'topi';
  hatColor?: string;
  moustache?: boolean;
  scarf?: string;
  apron?: string;
  vest?: string;
  bindi?: boolean;
  height?: number;
}

export interface Pose {
  l: V3;
  r: V3;
  legs?: 'stand' | 'walk' | 'sit';
  lean?: number;
  nod?: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();

const UPPER = 0.56;
const LOWER = 0.56;

const smileArc = (radius: number, tube: number) => {
  const g = new THREE.TorusGeometry(radius, tube, 6, 16, Math.PI * 0.8);
  g.rotateZ(Math.PI * 1.1);
  g.translate(0, radius * 0.75, 0);
  return g;
};

const inkMat = new THREE.MeshBasicMaterial({ color: '#3a1720', side: THREE.DoubleSide });

function buildHead(look: PersonLook): Kit {
  const skin = look.skin ?? C.skin;
  const hair = look.hair ?? C.hair;
  const k = new Kit();
  k.ball([0, 0, 0], [0.9, 0.91, 0.84], skin, { seg: 30 });
  [-1, 1].forEach((j) => {
    k.ball([0.86 * j, -0.05, 0], [0.15, 0.21, 0.13], skin, { seg: 12 });
    k.ball([0.9 * j, -0.05, 0.05], [0.07, 0.11, 0.1], '#b96a45', { seg: 10 });
    k.ball([0.5 * j, -0.2, 0.66], [0.15, 0.09, 0.07], '#e07a55', { seg: 12, r: [0, j * 0.6, 0] });
  });
  k.ball([0, -0.08, 0.86], [0.13, 0.12, 0.12], '#c97848', { seg: 14 });

  // Hair: a cap of volume behind the face, plus a style.
  k.ball([0, 0.3, -0.14], [0.94, 0.72, 0.8], hair, { seg: 26 });
  [-1, 1].forEach((j) => k.ball([0.8 * j, 0.22, 0.12], [0.12, 0.3, 0.22], hair, { seg: 10 }));
  if (look.hat !== 'pheta' && look.hat !== 'topi') {
    for (let i = 0; i < 5; i += 1) k.ball([(i - 2) * 0.27, 0.6 + 0.04 * Math.sin(i * 2), 0.42], [0.26, 0.2, 0.22], hair, { seg: 12, r: [0, 0, 0.3] });
  }
  if (look.hairStyle === 'bun') {
    k.ball([0, 0.28, -0.98], 0.4, hair, { seg: 16 });
    [-1, 1].forEach((j) => {
      k.ball([0.82 * j, -0.12, -0.16], [0.2, 0.5, 0.42], hair, { seg: 14 });
      k.ball([0.93 * j, -0.3, 0.1], [0.07, 0.1, 0.07], C.marigold, { seg: 10 });
    });
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      k.blob([Math.cos(a) * 0.36, 0.28 + Math.sin(a) * 0.36, -1.08], 0.11, C.cream);
    }
  }
  if (look.hairStyle === 'pigtails') {
    [-1, 1].forEach((j) => {
      k.ball([1.02 * j, 0.42, -0.1], [0.2, 0.2, 0.2], C.marigold, { seg: 12 });
      k.ball([1.22 * j, 0.22, -0.1], [0.28, 0.36, 0.28], hair, { seg: 16, r: [0, 0, j * 0.4] });
      k.ball([1.3 * j, -0.12, -0.08], [0.19, 0.26, 0.19], hair, { seg: 12 });
    });
  }
  if (look.moustache) {
    [-1, 1].forEach((j) => {
      k.ball([0.15 * j, -0.23, 0.81], [0.2, 0.09, 0.09], hair, { seg: 14, r: [0, j * 0.2, -j * 0.22] });
      k.ball([0.33 * j, -0.25, 0.74], [0.12, 0.065, 0.07], hair, { seg: 10, r: [0, j * 0.4, j * 0.35] });
      k.ball([0.42 * j, -0.2, 0.7], [0.055, 0.07, 0.05], hair, { seg: 8 });
    });
  }
  if (look.bindi) k.ball([0, 0.25, 0.83], [0.05, 0.05, 0.03], C.tomato, { seg: 10 });

  const hc = look.hatColor ?? C.cream;
  switch (look.hat) {
    case 'pheta':
      // A wrapped Maharashtrian turban with one loose tail.
      k.at([0, 0.62, -0.06], [-0.08, 0, -0.07], 1, () => {
        k.ball([0, 0.2, 0], [0.82, 0.46, 0.76], hc, { seg: 24 });
        k.torus([0, -0.04, 0], 0.78, 0.17, hc, { r: [1.57, 0.06, 0], seg: 32 });
        k.torus([0, 0.12, 0], 0.76, 0.165, '#ffe2ac', { r: [1.5, -0.2, 0], seg: 32 });
        k.torus([0, 0.28, 0], 0.68, 0.16, hc, { r: [1.62, 0.2, 0], seg: 32 });
        k.torus([0, 0.43, 0], 0.5, 0.15, '#ffe2ac', { r: [1.52, -0.12, 0], seg: 28 });
        k.ball([0.34, 0.2, 0.74], [0.17, 0.15, 0.1], C.marigold, { seg: 12 });
        k.ball([-0.72, -0.35, -0.5], [0.15, 0.5, 0.2], '#ffe2ac', { seg: 12, r: [0.2, 0, -0.15] });
      });
      break;
    case 'topi':
      k.at([0, 0.72, 0], [-0.1, 0, 0], 1, () => {
        k.lathe([0, 0, 0], [[0.8, -0.1], [0.82, 0], [0.66, 0.36], [0.4, 0.46], [0, 0.4]], hc, [1, 1, 1.02]);
      });
      break;
    case 'cap':
      k.at([0, 0.5, 0], [-0.08, 0, 0], 1, () => {
        k.ball([0, 0.06, -0.04], [0.93, 0.56, 0.88], hc, { seg: 24 });
        k.ball([0, 0.02, 0.78], [0.6, 0.06, 0.46], hc, { seg: 18 });
        k.ball([0, 0.62, -0.04], 0.07, '#fff6e0', { seg: 8 });
      });
      break;
    case 'beanie':
      k.ball([0, 0.46, -0.04], [0.94, 0.66, 0.88], hc, { seg: 24 });
      k.torus([0, 0.42, -0.03], 0.86, 0.14, '#fff6e0', { r: [1.5, 0, 0], seg: 32 });
      k.ball([0, 1.14, -0.04], 0.2, '#fff6e0', { seg: 12 });
      break;
    case 'headset':
      k.torus([0, 0.1, 0], 0.98, 0.06, '#2b2440', { arc: Math.PI, seg: 28 });
      [-1, 1].forEach((j) => k.cyl([0.98 * j, 0, 0], 0.24, 0.24, 0.16, hc, { r: [0, 0, 1.57] }));
      k.rod([-0.98, -0.1, 0.1], [-0.5, -0.5, 0.8], 0.03, '#2b2440');
      k.ball([-0.46, -0.52, 0.82], 0.08, hc, { seg: 10 });
      break;
    default:
  }
  return k;
}

function buildTorso(look: PersonLook): Kit {
  const k = new Kit();
  const trim = look.trim ?? C.kurtaLight;
  const z: V3 = [1, 1, 0.74];
  k.lathe([0, 0, 0], [[0, -0.2], [0.62, -0.2], [0.67, -0.14], [0.65, 0], [0.6, 0.4], [0.56, 0.75], [0.46, 0.98], [0.26, 1.08], [0, 1.1]], look.shirt, z);
  k.lathe([0, 0, 0], [[0.6, -0.21], [0.69, -0.2], [0.69, -0.1], [0.64, -0.08]], trim, z);
  k.cyl([0, 1.1, 0], 0.24, 0.27, 0.3, look.skin ?? C.skin);
  for (let i = 0; i < 3; i += 1) k.ball([0, 0.46 + 0.16 * i, 0.43 - 0.02 * i], [0.04, 0.04, 0.03], C.cream, { seg: 8 });
  if (look.scarf) {
    k.torus([0, 1.0, 0.02], 0.36, 0.13, look.scarf, { r: [1.45, 0, 0], seg: 24 });
    k.box([-0.26, 0.6, 0.43], [0.22, 0.8, 0.09], look.scarf, { r: [-0.05, 0, -0.08], round: 0.04 });
    [0, 1].forEach((i) => k.box([-0.3, 0.27 + i * 0.09, 0.48], [0.22, 0.035, 0.03], C.cream, { r: [0, 0, -0.08] }));
  }
  if (look.apron) {
    k.box([0, 0.3, 0.47], [0.74, 0.84, 0.06], look.apron, { r: [-0.06, 0, 0], round: 0.03 });
    k.box([0, 0.12, 0.52], [0.42, 0.26, 0.05], '#ffffff', { round: 0.02, r: [-0.06, 0, 0] });
  }
  if (look.vest) {
    [-1, 1].forEach((j) => k.box([j * 0.34, 0.42, 0.34], [0.34, 1.0, 0.16], look.vest!, { r: [-0.05, j * 0.5, -j * 0.04], round: 0.07 }));
    k.box([0, 0.42, -0.4], [0.9, 1.0, 0.14], look.vest, { round: 0.06 });
    [-1, 1].forEach((j) => k.box([j * 0.35, 0.36, 0.43], [0.3, 0.09, 0.05], '#fff3b0', { r: [-0.05, j * 0.5, 0], round: 0.02 }));
  }
  return k;
}

const unitCyl = (color: string, taper = 1) => {
  const k = new Kit();
  k.put(new THREE.CylinderGeometry(taper, 1, 1, 16, 1).translate(0, 0.5, 0), color, [0, 0, 0]);
  return k.geometry();
};
const unitBall = (color: string) => new Kit().ball([0, 0, 0], 1, color, { seg: 16 }).geometry();

const mesh = (g: THREE.BufferGeometry) => {
  const m = new THREE.Mesh(g, toon);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

function setLimb(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  tmpC.copy(b).sub(a);
  const h = Math.max(0.001, tmpC.length());
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(UP, tmpC.divideScalar(h));
  m.scale.set(r, h, r);
}

interface Arm {
  upper: THREE.Mesh;
  elbow: THREE.Mesh;
  lower: THREE.Mesh;
  cuff: THREE.Mesh;
  hand: THREE.Mesh;
  thumb: THREE.Mesh;
  at: THREE.Vector3;
}

export class Person {
  readonly root = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  /** Moves with the hands' midpoint; used to hold crates, phones, spoons. */
  readonly grip = new THREE.Group();
  pose: (t: number) => Pose = () => REST;
  talk = 0;
  worry = 0;
  lookX = 0;
  lookY = 0;
  private eyes = new THREE.Group();
  private brows: THREE.Mesh[] = [];
  private smile: THREE.Mesh;
  private open: THREE.Mesh;
  private arms: Arm[] = [];
  private legs: { thigh: THREE.Mesh; knee: THREE.Mesh; shin: THREE.Mesh; foot: THREE.Object3D }[] = [];
  private seed: number;
  private lx = 0;
  private ly = 0;
  private first = true;

  constructor(look: PersonLook, seed = 0) {
    this.seed = seed;
    const pants = look.pants ?? C.denim;
    const skin = look.skin ?? C.skin;
    this.root.scale.setScalar(look.height ?? 1);
    this.root.add(this.torso);
    this.torso.add(buildTorso(look).build(), this.head, this.grip);
    this.head.add(buildHead(look).build());

    const eye = new Kit();
    [-1, 1].forEach((j) => eye.ball([j * 0.32, 0, 0.765], [0.105, 0.16, 0.06], C.ink, { seg: 16, r: [0, j * 0.32, 0] }));
    [-1, 1].forEach((j) => {
      eye.ball([j * 0.32 - 0.03, 0.06, 0.82], [0.035, 0.045, 0.02], '#ffffff', { seg: 10, glow: true });
      eye.ball([j * 0.32 + 0.035, -0.06, 0.815], [0.018, 0.022, 0.015], '#ffffff', { seg: 8, glow: true });
    });
    this.eyes.add(eye.build(false));
    this.eyes.position.y = 0.03;
    this.head.add(this.eyes);
    [-1, 1].forEach((j) => {
      const b = mesh(new Kit().ball([0, 0, 0], [0.16, 0.045, 0.05], look.hair ?? C.hair, { seg: 12 }).geometry());
      b.position.set(j * 0.33, 0.31, 0.76);
      b.castShadow = false;
      this.brows.push(b);
      this.head.add(b);
    });
    this.smile = new THREE.Mesh(smileArc(0.15, 0.022), inkMat);
    this.smile.position.set(0, -0.42, 0.765);
    this.smile.rotation.x = 0.35;
    this.open = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), inkMat);
    this.open.position.set(0, -0.43, 0.73);
    this.head.add(this.smile, this.open);

    const sleeve = unitCyl(look.shirt);
    const fore = unitCyl(skin);
    const cuff = unitCyl(look.trim ?? C.kurtaLight);
    const elbow = unitBall(look.shirt);
    const hand = unitBall(skin);
    for (let i = 0; i < 2; i += 1) {
      const a: Arm = { upper: mesh(sleeve), elbow: mesh(elbow), lower: mesh(fore), cuff: mesh(cuff), hand: mesh(hand), thumb: mesh(hand), at: new THREE.Vector3() };
      const sh = mesh(elbow);
      sh.position.set(i ? 0.43 : -0.43, 0.86, 0);
      sh.scale.setScalar(0.2);
      this.arms.push(a);
      this.torso.add(sh, a.upper, a.elbow, a.lower, a.cuff, a.hand, a.thumb);
    }
    const leg = unitCyl(pants);
    const knee = unitBall(pants);
    for (let i = 0; i < 2; i += 1) {
      const foot = new Kit()
        .ball([0, 0.02, 0.1], [0.21, 0.15, 0.34], '#6a3a2e', { seg: 16 })
        .box([0, -0.09, 0.1], [0.4, 0.07, 0.64], '#2b1c24', { round: 0.03 })
        .build();
      const l = { thigh: mesh(leg), knee: mesh(knee), shin: mesh(leg), foot };
      this.legs.push(l);
      this.root.add(l.thigh, l.knee, l.shin, l.foot);
    }
  }

  update(t: number, dt: number) {
    const s = this.seed;
    const p = this.pose(t);
    const walk = p.legs === 'walk';
    const sit = p.legs === 'sit';
    const phase = t * 6.5;
    const k = this.first ? 1 : damp(9, dt);
    this.first = false;

    const bob = walk ? Math.abs(Math.sin(phase)) * 0.07 : Math.sin(t * 2 + s) * 0.014;
    this.torso.position.set(0, (sit ? 0.82 : 1.02) + bob, 0);
    this.torso.rotation.set(p.lean ?? 0, 0, walk ? Math.sin(phase) * 0.05 : Math.sin(t * 1.1 + s) * 0.015);
    const breathe = 1 + Math.sin(t * 2 + s) * 0.008;
    this.torso.scale.set(1 / breathe, breathe, 1 / breathe);

    this.lx = lerp(this.lx, this.lookX, damp(5, dt));
    this.ly = lerp(this.ly, this.lookY, damp(5, dt));
    this.head.position.set(0, 1.95 + Math.sin(t * 2 + s + 0.5) * 0.015, 0.03);
    this.head.rotation.set((p.nod ?? 0) - this.ly - (p.lean ?? 0) * 0.5 + this.talk * 0.04 * Math.sin(t * 9), this.lx, Math.sin(t * 1.3 + s) * 0.03 + this.worry * 0.06);

    // Blink, brows, mouth.
    const b = (t * 0.31 + s * 0.37) % 1;
    this.eyes.scale.y = b > 0.965 ? 0.1 : 1;
    this.brows.forEach((br, i) => {
      const j = i ? 1 : -1;
      br.rotation.z = -j * (0.08 + this.worry * 0.42);
      br.position.y = 0.31 + 0.02 * Math.sin(t * 1.7 + s) + this.talk * 0.04;
    });
    const jaw = this.talk * (0.35 + 0.65 * Math.abs(Math.sin(t * 11) * Math.sin(t * 5.3 + 1)));
    this.open.visible = jaw > 0.08;
    this.smile.visible = !this.open.visible;
    this.open.scale.set(0.11 + 0.03 * jaw, 0.02 + 0.1 * jaw, 0.08);
    this.smile.scale.y = lerp(1, -0.8, clamp01(this.worry));

    // Arms: simple two-bone reach towards each hand target.
    this.arms.forEach((a, i) => {
      const j = i ? 1 : -1;
      const want = i ? p.r : p.l;
      const swing = walk ? Math.sin(phase) * 0.3 * j : 0;
      tmpA.set(want[0], want[1], want[2] - swing);
      a.at.lerp(tmpA, k);
      const sh = tmpA.set(j * 0.43, 0.86, 0);
      const d = tmpB.copy(a.at).sub(sh);
      const len = Math.min(d.length(), UPPER + LOWER - 0.02);
      d.normalize();
      const handAt = a.hand.position.copy(sh).addScaledVector(d, len);
      const half = len / 2;
      const out = Math.sqrt(Math.max(0, UPPER * UPPER - half * half));
      const pole = new THREE.Vector3(j * 0.8, -0.75, -0.35);
      pole.addScaledVector(d, -pole.dot(d)).normalize();
      const el = a.elbow.position.copy(sh).addScaledVector(d, half).addScaledVector(pole, out);
      a.elbow.scale.setScalar(0.172);
      setLimb(a.upper, sh, el, 0.18);
      setLimb(a.lower, el, handAt, 0.125);
      const mid = new THREE.Vector3().lerpVectors(el, handAt, 0.45);
      setLimb(a.cuff, el, mid, 0.17);
      a.hand.scale.set(0.16, 0.18, 0.16);
      a.thumb.position.set(handAt.x - j * 0.1, handAt.y + 0.08, handAt.z + 0.06);
      a.thumb.scale.setScalar(0.075);
    });
    this.grip.position.copy(this.arms[0].hand.position).add(this.arms[1].hand.position).multiplyScalar(0.5);

    this.legs.forEach((l, i) => {
      const j = i ? 1 : -1;
      const sw = walk ? Math.sin(phase) * j : 0;
      const lift = walk ? Math.max(0, Math.cos(phase) * j) * 0.24 : 0;
      const hip = tmpA.set(j * 0.26, sit ? 0.8 : 1.0, 0).clone();
      const kn = sit ? new THREE.Vector3(j * 0.32, 0.78, 0.62) : new THREE.Vector3(j * 0.28, 0.56 + lift * 0.5, 0.06 + sw * 0.24 + lift * 0.4);
      const an = sit ? new THREE.Vector3(j * 0.32, 0.14, 0.68) : new THREE.Vector3(j * 0.29, 0.13 + lift, sw * 0.46);
      setLimb(l.thigh, hip, kn, 0.21);
      setLimb(l.shin, kn, an, 0.185);
      l.knee.position.copy(kn);
      l.knee.scale.setScalar(0.205);
      l.foot.position.copy(an);
      l.foot.rotation.set(walk ? -lift * 1.4 : 0, j * 0.18, 0);
    });
  }
}

export const REST: Pose = { l: [-0.62, 0.02, 0.2], r: [0.62, 0.02, 0.2] };
export const CARRY: Pose = { l: [-0.6, 0.34, 0.74], r: [0.6, 0.34, 0.74], lean: -0.05 };
export const wave = (t: number): Pose => ({ l: [-0.6, 0.1, 0.3], r: [1.3 + 0.14 * Math.sin(t * 6), 1.28, 0.5] });
export const PHONE: Pose = { l: [-0.2, 0.62, 0.72], r: [0.24, 0.62, 0.72], nod: 0.14 };

export const GANESH: PersonLook = { shirt: C.kurta, hat: 'pheta', moustache: true, scarf: C.marigold };

/* ------------------------------------------------------------------ Pip, the tomato */

export class Pip {
  readonly root = new THREE.Group();
  readonly hit: THREE.Mesh;
  talk = 0;
  /** 0 fresh and bouncy, 1 wilting in the heat. */
  heat = 0;
  cold = 0;
  lookX = 0;
  lookY = 0;
  private body = new THREE.Group();
  private face = new THREE.Group();
  private eyes = new THREE.Group();
  private skin = makeToon();
  private leaves: THREE.Object3D[] = [];
  private arms: THREE.Group[] = [];
  private feet: THREE.Object3D[] = [];
  private drops: THREE.Mesh[] = [];
  private smile: THREE.Mesh;
  private open: THREE.Mesh;
  private spin = 1;
  private prev = new THREE.Vector3();
  private vel = new THREE.Vector3();

  constructor() {
    this.root.add(this.body);
    const g = new THREE.SphereGeometry(1, 48, 34);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const rr = Math.hypot(x, z);
      const lobe = 1 + 0.028 * Math.cos(5 * Math.atan2(x, z)) * rr;
      const dimple = y > 0 ? 0.2 * Math.exp(-(rr * rr) / 0.07) : 0.06 * Math.exp(-(rr * rr) / 0.08);
      p.setXYZ(i, x * lobe, y * 0.9 - Math.sign(y) * dimple, z * lobe);
    }
    g.computeVertexNormals();
    const bodyGeo = new Kit().put(g, C.tomato, [0, 0, 0]).geometry();
    const shell = new THREE.Mesh(bodyGeo, this.skin);
    shell.castShadow = true;
    shell.receiveShadow = true;
    this.hit = shell;
    this.body.add(shell);

    const crown = new Kit();
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      crown.ball([Math.sin(a) * 0.3, 0.8, Math.cos(a) * 0.3], [0.12, 0.04, 0.32], i % 2 ? '#4f9a35' : '#5dab3c', { seg: 12, r: [0.35, a, 0] });
    }
    crown.rod([0, 0.7, 0], [0.03, 1.08, 0], 0.055, '#3f7d2c', { seg: 10 });
    this.body.add(crown.build());
    [-1, 1].forEach((j) => {
      const leaf = new THREE.Group();
      leaf.add(new Kit().ball([j * 0.27, 0.05, 0], [0.3, 0.06, 0.15], j > 0 ? '#8ed63f' : '#6fb934', { seg: 16, r: [0, 0, j * 0.15] }).build());
      leaf.position.set(0.03, 1.06, 0);
      this.leaves.push(leaf);
      this.body.add(leaf);
    });

    this.body.add(this.face);
    const eyes = new Kit();
    [-1, 1].forEach((j) => {
      eyes.ball([j * 0.3, 0.08, 0.885], [0.125, 0.205, 0.07], C.ink, { seg: 18, r: [0, j * 0.3, 0] });
      eyes.ball([j * 0.3 - 0.035, 0.165, 0.955], [0.045, 0.06, 0.02], '#ffffff', { seg: 12, glow: true });
      eyes.ball([j * 0.3 + 0.045, 0.005, 0.95], [0.022, 0.028, 0.015], '#ffffff', { seg: 8, glow: true });
    });
    this.eyes.add(eyes.build(false));
    this.face.add(this.eyes);
    this.face.add(new Kit().ball([-0.55, -0.17, 0.78], [0.12, 0.07, 0.04], '#ff8f5c', { r: [0, -0.6, 0] }).ball([0.55, -0.17, 0.78], [0.12, 0.07, 0.04], '#ff8f5c', { r: [0, 0.6, 0] }).build(false));
    this.smile = new THREE.Mesh(smileArc(0.13, 0.026), inkMat);
    this.smile.position.set(0, -0.28, 0.965);
    this.open = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), inkMat);
    this.open.position.set(0, -0.26, 0.94);
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff8779' }));
    tongue.position.set(0, -0.45, 0.6);
    tongue.scale.set(1, 0.6, 1);
    this.open.add(tongue);
    this.face.add(this.smile, this.open);

    [-1, 1].forEach((j) => {
      const arm = new THREE.Group();
      arm.add(new Kit().rod([0, 0, 0], [j * 0.26, 0, 0], 0.075, C.tomatoDark, { seg: 10 }).ball([j * 0.31, 0, 0], 0.13, C.tomato, { seg: 14 }).build());
      arm.position.set(j * 0.9, -0.1, 0.15);
      this.arms.push(arm);
      this.body.add(arm);
      const foot = new Kit().rod([0, 0.18, 0], [0, 0, 0], 0.07, C.tomatoDark).ball([0, -0.05, 0.07], [0.16, 0.11, 0.21], C.tomato, { seg: 14 }).build();
      foot.position.set(j * 0.34, -0.98, 0.08);
      this.feet.push(foot);
      this.body.add(foot);
    });

    for (let i = 0; i < 3; i += 1) {
      const d = new THREE.Mesh(new Kit().ball([0, 0, 0], [0.07, 0.1, 0.07], '#9fe3ff', { seg: 10, glow: false }).geometry(), toon);
      this.drops.push(d);
      this.body.add(d);
    }
  }

  /** A happy flip when someone clicks the tomato. */
  flip() {
    if (this.spin >= 1) this.spin = 0;
  }

  update(t: number, dt: number) {
    this.vel.copy(this.root.position).sub(this.prev).divideScalar(Math.max(dt, 0.001));
    this.prev.copy(this.root.position);
    const vx = THREE.MathUtils.clamp(this.vel.x, -14, 14);
    const speed = Math.min(this.vel.length(), 14);

    this.spin = Math.min(1, this.spin + dt * 1.3);
    const sp = 1 - (1 - this.spin) ** 3;
    const tired = this.heat;
    const hop = Math.sin(t * 2.6) * (0.1 - 0.07 * tired);
    this.body.position.y = hop + Math.sin(sp * Math.PI) * 1.1;
    const sq = 1 + Math.sin(t * 2.6 + 1.4) * 0.028 - tired * 0.07 + speed * 0.006;
    const shiver = this.cold * Math.sin(t * 48) * 0.018;
    this.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.body.rotation.set(sp * Math.PI * 2 - this.lookY * 0.4, this.lookX + THREE.MathUtils.clamp(vx * 0.06, -0.7, 0.7), -vx * 0.025 + Math.sin(t * 1.4) * 0.05 + shiver);

    this.skin.color.setRGB(lerp(1, 0.93, this.cold), lerp(1, 0.8, tired) , lerp(1, 0.7, tired));
    this.leaves.forEach((l, i) => {
      const j = i ? 1 : -1;
      l.rotation.z = j * (0.42 + Math.sin(t * 5 + i) * 0.1 - tired * 1.15);
    });
    this.arms.forEach((a, i) => {
      const j = i ? 1 : -1;
      const flap = this.talk > 0.1 ? Math.sin(t * 8 + i) * 0.35 : Math.sin(t * 2.6 + i) * 0.14;
      a.rotation.z = j * (0.35 + flap - tired * 0.9);
    });
    this.feet.forEach((f, i) => {
      f.rotation.x = Math.sin(t * 3 + i * 2) * 0.25 + speed * 0.04;
    });
    const b = (t * 0.27) % 1;
    this.eyes.scale.y = b > 0.965 ? 0.1 : 1 - tired * 0.42;
    this.eyes.position.y = -tired * 0.02;
    const jaw = this.talk * (0.35 + 0.65 * Math.abs(Math.sin(t * 12) * Math.sin(t * 5.7)));
    this.open.visible = jaw > 0.08;
    this.smile.visible = !this.open.visible;
    this.open.scale.set(0.12, 0.03 + 0.12 * jaw, 0.06);
    this.smile.scale.y = lerp(1, -0.9, clamp01(tired * 1.3));
    this.drops.forEach((d, i) => {
      const f = (t * 0.55 + i / 3) % 1;
      const j = i % 2 ? 1 : -1;
      d.visible = tired > 0.35;
      d.position.set(j * (0.72 + f * 0.3), 0.55 + f * 0.25 - f * f * 1.3, 0.6);
      d.scale.setScalar((1 - f) * 1.1);
    });
  }
}
