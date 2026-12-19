import * as THREE from 'three';
import { C, Kit, lerp, painted, panel, rng, type Painted, type Placement, type V3 } from './kit';

export type Produce = 'tomato' | 'onion' | 'potato';
export const PRODUCE: Record<Produce, string[]> = {
  tomato: ['#f5351f', '#ff5a2c', '#e22715'],
  onion: ['#a63a78', '#c2558f', '#8d2c66'],
  potato: ['#c99a5b', '#dcb274', '#b98748'],
};

/* ------------------------------------------------------------------ brand */

export function leafShapes(): [THREE.Shape, THREE.Shape] {
  const X = (x: number) => (x - 16) / 16;
  const Y = (y: number) => (16 - y) / 16;
  const a = new THREE.Shape();
  a.moveTo(X(6), Y(25));
  a.bezierCurveTo(X(6), Y(15.5), X(11.5), Y(8), X(20), Y(5));
  a.bezierCurveTo(X(19), Y(14.5), X(14), Y(21.5), X(6), Y(25));
  const b = new THREE.Shape();
  b.moveTo(X(14.5), Y(10.5));
  b.bezierCurveTo(X(21.5), Y(13.5), X(25.5), Y(20), X(26), Y(27.5));
  b.bezierCurveTo(X(19), Y(24.5), X(14.5), Y(18.5), X(14.5), Y(10.5));
  return [a, b];
}

export function leafMark(k: Kit, p: V3, s: number, ry = 0) {
  const [a, b] = leafShapes();
  k.at(p, ry, s, () => {
    k.extrude([0, 0, 0], a, 0.08, C.brand);
    k.extrude([0, 0, 0.03], b, 0.08, C.brandOrange);
  });
}

/* ------------------------------------------------------------------ crates & produce */

/** Open wooden crate, 1.2 x 0.55 x 0.85, origin at its base. */
export function crate(k: Kit, p: V3, kind: Produce | null, seed = 1, ry = 0, s = 1) {
  const r = rng(seed * 97 + 13);
  k.at(p, ry, s, () => {
    k.box([0, 0.05, 0], [1.16, 0.08, 0.82], C.woodDark, { round: 0.02, seg: 1 });
    [0.16, 0.38].forEach((y) => {
      [-1, 1].forEach((j) => {
        k.box([0, y, j * 0.4], [1.2, 0.17, 0.06], j > 0 ? C.wood : '#b67538', { round: 0.02, seg: 1 });
        k.box([j * 0.58, y, 0], [0.06, 0.17, 0.82], '#b97a3d', { round: 0.02, seg: 1 });
      });
    });
    [-1, 1].forEach((a) => [-1, 1].forEach((b) => k.box([a * 0.54, 0.27, b * 0.36], [0.1, 0.54, 0.1], '#e0a05c', { round: 0.02, seg: 1 })));
    if (!kind) return;
    const cols = PRODUCE[kind];
    for (let i = 0; i < 12; i += 1) {
      const x = ((i % 4) - 1.5) * 0.27 + (r() - 0.5) * 0.05;
      const z = (Math.floor(i / 4) - 1) * 0.24 + (r() - 0.5) * 0.04;
      const y = 0.45 + r() * 0.08;
      produce(k, [x, y, z], 0.155, kind, cols[Math.floor(r() * 3)]);
    }
  });
}

export function produce(k: Kit, p: V3, s: number, kind: Produce, color = PRODUCE[kind][0]) {
  if (kind === 'tomato') {
    k.blob(p, [s, s * 0.9, s], color, { seg: s > 0.18 ? 2 : 1 });
    k.blob([p[0], p[1] + s * 0.85, p[2]], [s * 0.45, s * 0.14, s * 0.45], '#4f9a35', { seg: 0 });
  } else if (kind === 'onion') {
    k.blob(p, [s, s * 0.95, s], color, { seg: 1 });
    k.cyl([p[0], p[1] + s * 1.05, p[2]], s * 0.06, s * 0.28, s * 0.5, '#e3b98a', { seg: 8 });
  } else {
    k.blob(p, [s * 1.15, s * 0.8, s * 0.9], color, { seg: 1, r: [0, p[0] * 9, 0.2] });
  }
}

export const crateGroup = (kind: Produce | null, seed = 1) => {
  const k = new Kit();
  crate(k, [0, 0, 0], kind, seed);
  return k.build();
};

/* ------------------------------------------------------------------ plants & land */

export function tomatoPlant(seed: number): Kit {
  const r = rng(seed);
  const k = new Kit();
  k.rod([0.12, 0, -0.05], [0.12, 2.7, -0.05], 0.04, '#b98a55', { seg: 5 });
  k.rod([0, 0, 0], [0.1, 2.3, 0], 0.06, '#4a8a35', { seg: 5 });
  for (let i = 0; i < 13; i += 1) {
    const a = i * 2.4;
    const y = 0.4 + i * 0.155;
    const d = 0.46 - i * 0.012;
    k.blob([Math.sin(a) * d, y, Math.cos(a) * d], [0.36, 0.1, 0.2], ['#4f9d3a', '#69b545', '#3d8a35'][i % 3], { r: [0.1, a - 1.57, 0.45 - r() * 0.8] });
  }
  for (let i = 0; i < 7; i += 1) {
    const a = i * 2.1 + r();
    const c = r() > 0.2 ? PRODUCE.tomato[i % 3] : '#ff9a3c';
    k.blob([Math.sin(a) * 0.42, 0.55 + i * 0.25, Math.cos(a) * 0.42], 0.17, c, { seg: 1 });
  }
  return k;
}

export function roundTree(seed: number, tones = ['#4c9b45', '#64b14b', '#3c8542']): Kit {
  const r = rng(seed);
  const k = new Kit();
  k.cyl([0, 1.2, 0], 0.22, 0.36, 2.4, '#7c5138', { seg: 8 });
  k.rod([0, 1.6, 0], [0.8, 2.8, 0.1], 0.12, '#7c5138');
  const n = 7;
  for (let i = 0; i < n; i += 1) {
    const a = i * 2.4;
    const d = i === 0 ? 0 : 0.95;
    k.blob([Math.sin(a) * d, 3.2 + (i % 3) * 0.55, Math.cos(a) * d], 1.05 + r() * 0.4, tones[i % 3], { seg: 2 });
  }
  return k;
}

export function palm(): Kit {
  const k = new Kit();
  let prev: V3 = [0, 0, 0];
  for (let i = 1; i <= 7; i += 1) {
    const q: V3 = [0.018 * i * i, i * 0.95, 0];
    k.rod(prev, q, 0.2 - i * 0.012, i % 2 ? '#a57b52' : '#946a45', { seg: 8 });
    prev = q;
  }
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2;
    for (let j = 1; j <= 4; j += 1) {
      const d = j * 0.55;
      k.blob([prev[0] + Math.cos(a) * d, prev[1] + 0.35 - j * j * 0.11, prev[2] + Math.sin(a) * d], [0.42, 0.06, 0.24 - j * 0.03], i % 2 ? '#5faa47' : '#459044', { r: [0, -a, -j * 0.22] });
    }
  }
  for (let i = 0; i < 4; i += 1) k.blob([prev[0] + Math.cos(i * 1.6) * 0.25, prev[1] - 0.15, Math.sin(i * 1.6) * 0.25], 0.17, '#8a5a35', { seg: 2 });
  return k;
}

export function grassTuft(flower = false): Kit {
  const k = new Kit();
  for (let i = 0; i < 5; i += 1) {
    const a = i * 1.26;
    k.put(new THREE.ConeGeometry(0.06, 0.5, 4), i % 2 ? '#78b84a' : '#5da343', [Math.sin(a) * 0.12, 0.22, Math.cos(a) * 0.12], [1, 1, 1], { r: [Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35] });
  }
  if (flower) {
    k.rod([0, 0, 0], [0.02, 0.55, 0], 0.025, '#4f9a35', { seg: 5 });
    k.blob([0.02, 0.6, 0], [0.16, 0.12, 0.16], C.marigold, { seg: 1 });
    k.blob([0.02, 0.66, 0], [0.09, 0.08, 0.09], '#ff7a1f', { seg: 1 });
  }
  return k;
}

/** Flat-topped Sahyadri hill, the silhouette you see driving out of Nashik. */
export function mesa(seed: number, tones: [string, string, string]): Kit {
  const r = rng(seed);
  const k = new Kit();
  const layer = (x: number, w: number, top: number, h: number, y: number, color: string, z = 0) => {
    const g = new THREE.CylinderGeometry(top, w, h, 18, 4);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 1) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const n = 1 + 0.12 * Math.sin(a * 3 + seed) + 0.08 * Math.sin(a * 7 + seed * 2);
      p.setX(i, p.getX(i) * n);
      p.setZ(i, p.getZ(i) * n * 0.55);
    }
    g.computeVertexNormals();
    k.put(g, color, [x, y + h / 2, z]);
  };
  const h = 7 + r() * 6;
  layer(0, 17 + r() * 5, 9, h, -0.5, tones[0]);
  layer(0.5, 7.6, 6.2, 2.6 + r() * 2, h - 0.6, tones[1]);
  if (r() > 0.45) layer(-1, 4.2, 3.4, 2.4, h + 2.2, tones[2]);
  layer(13, 12, 3, h * 0.5, -0.5, tones[1], 4);
  return k;
}

export function cloud(seed: number): Kit {
  const r = rng(seed);
  const k = new Kit();
  for (let i = 0; i < 6; i += 1) {
    const x = (i - 2.5) * 1.5;
    const s = 1.9 - Math.abs(i - 2.5) * 0.42 + r() * 0.4;
    k.blob([x, s * 0.35, (r() - 0.5) * 1.2], [s * 1.15, s * 0.8, s], '#ffffff', { seg: 2 });
  }
  return k;
}

export function milestone(line1: string, line2: string): THREE.Group {
  const k = new Kit();
  k.box([0, 0.55, 0], [0.9, 1.1, 0.32], '#fff6e2', { round: 0.12, seg: 3 });
  k.cyl([0, 1.1, 0], 0.45, 0.45, 0.32, '#ffc62e', { r: [1.57, 0, 0] });
  const g = k.build();
  const art = painted(256, 320);
  art.paint((c, w) => {
    c.fillStyle = '#22152b';
    c.textAlign = 'center';
    c.font = '700 84px "Yatra One", Mukta, sans-serif';
    c.fillText(line1, w / 2, 130);
    c.font = '800 110px Mukta, sans-serif';
    c.fillText(line2, w / 2, 256);
  });
  const m = panel(0.8, 1, art, false);
  m.position.set(0, 0.6, 0.175);
  g.add(m);
  return g;
}

/* ------------------------------------------------------------------ vehicles (all face +x) */

export interface Vehicle {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  door?: THREE.Group;
  seat: V3;
}

function wheel(r: number, w: number): THREE.Group {
  const k = new Kit();
  k.cyl([0, 0, 0], r, r, w, C.tyre, { r: [1.57, 0, 0], seg: 24 });
  k.torus([0, 0, w / 2], r * 0.78, r * 0.2, '#332a40', { seg: 24 });
  k.cyl([0, 0, w / 2], r * 0.52, r * 0.52, 0.06, '#e8e3ef', { r: [1.57, 0, 0] });
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    k.ball([Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34, w / 2 + 0.04], 0.05, '#7c748c', { seg: 6 });
  }
  k.ball([0, 0, w / 2 + 0.03], [r * 0.16, r * 0.16, 0.08], C.tomato, { seg: 10 });
  return k.build();
}

/** Open cab made of panels, so a driver can actually sit inside and look out. */
function cab(k: Kit, x: number, color: string, light: string) {
  k.box([x, 1.75, 0], [2.3, 1.5, 3.1], color, { round: 0.22, seg: 3 });
  k.box([x, 4.95, 0], [2.4, 0.34, 3.2], color, { round: 0.16, seg: 3 });
  k.box([x - 1.06, 3.6, 0], [0.18, 2.6, 3.1], color, { round: 0.06 });
  [-1, 1].forEach((j) => {
    k.box([x + 1.02, 3.6, j * 1.46], [0.18, 2.6, 0.16], color, { round: 0.05, r: [0, 0, 0.06] });
    k.box([x - 0.82, 3.6, j * 1.5], [0.5, 2.6, 0.1], color, { round: 0.04 });
    // Painted panel and door line.
    k.box([x - 0.05, 1.75, j * 1.56], [1.5, 0.9, 0.06], light, { round: 0.03 });
    k.box([x - 0.45, 2.3, j * 1.6], [0.32, 0.08, 0.06], C.ink, { round: 0.02 });
    k.rod([x + 1.1, 4.1, j * 1.6], [x + 1.35, 4.0, j * 1.95], 0.04, C.ink);
    k.box([x + 1.38, 3.75, j * 1.98], [0.1, 0.7, 0.36], C.ink, { round: 0.04 });
  });
  k.box([x - 0.3, 2.4, 0], [1.6, 0.2, 2.8], '#4b2f3d', { round: 0.05 });
  // Face of the truck.
  k.box([x + 1.18, 1.7, 0], [0.1, 0.7, 1.7], C.ink, { round: 0.04 });
  for (let i = 0; i < 4; i += 1) k.box([x + 1.25, 1.48 + i * 0.15, 0], [0.05, 0.06, 1.56], '#b9b4c6', { round: 0.02 });
  k.box([x + 1.2, 0.98, 0], [0.3, 0.42, 3.2], '#3a2f45', { round: 0.1 });
  k.box([x + 1.37, 0.98, 0], [0.04, 0.26, 0.8], '#ffd23e', { round: 0.02 });
  [-1, 1].forEach((j) => {
    k.ball([x + 1.2, 1.62, j * 1.2], [0.1, 0.24, 0.24], '#fff2b8', { glow: true, seg: 14 });
    k.ball([x + 1.18, 2.2, j * 1.28], [0.06, 0.1, 0.16], '#ff8a1f', { glow: true, seg: 10 });
  });
  // Good-luck garland of marigolds across the windscreen.
  for (let i = 0; i <= 10; i += 1) {
    const u = i / 10;
    k.blob([x + 1.2, 4.72 - Math.sin(u * Math.PI) * 0.32, lerp(-1.35, 1.35, u)], 0.12, i % 2 ? '#ff8a1f' : '#ffc22e');
  }
}

export function reeferTruck(open = false, cargo?: (k: Kit) => void): Vehicle {
  const k = new Kit();
  const white = '#fff4dc';
  k.box([0, 0.95, 0], [11, 0.3, 2.2], '#3a2f45', { round: 0.05 });
  // Insulated box, built from panels so the near side can swing up.
  k.box([-1.6, 1.25, 0], [7.4, 0.24, 3.2], C.brand, { round: 0.05 });
  k.box([-1.6, 5.35, 0], [7.5, 0.22, 3.3], white, { round: 0.08 });
  k.box([-1.6, 3.3, -1.52], [7.4, 4.0, 0.16], open ? '#cfe9ee' : white, { round: 0.04 });
  k.box([-5.2, 3.3, 0], [0.16, 4.0, 3.1], white, { round: 0.04 });
  k.box([2.02, 3.3, 0], [0.16, 4.0, 3.1], white, { round: 0.04 });
  k.box([-1.6, 5.42, 1.6], [7.5, 0.14, 0.14], C.brandOrange, { round: 0.04 });
  for (let i = 0; i < 5; i += 1) k.ball([-4.6 + i * 1.5, 1.3, 1.64], [0.1, 0.07, 0.05], i % 2 ? '#ff5a2c' : '#ffc22e', { glow: true, seg: 8 });
  // Chiller unit above the cab.
  k.box([2.5, 4.9, 0], [0.9, 1.0, 2.2], '#e9eef2', { round: 0.14, seg: 3 });
  k.torus([2.98, 4.95, 0], 0.34, 0.06, '#7d8798', { r: [0, 1.57, 0] });
  cab(k, 4.35, '#f5861f', '#ffc04a');
  // Mudguards, fuel tank, tail lamps.
  k.cyl([1.6, 0.95, 1.2], 0.34, 0.34, 1.2, C.steel, { r: [0, 0, 1.57] });
  [-1, 1].forEach((j) => k.ball([-5.3, 1.35, j * 1.3], [0.06, 0.14, 0.2], '#ff3a2a', { glow: true, seg: 10 }));
  if (cargo) cargo(k);
  const root = new THREE.Group();
  root.add(k.build());

  const door = new THREE.Group();
  const d = new Kit();
  d.box([0, -2.0, 0], [7.36, 4.0, 0.14], white, { round: 0.05 });
  for (let i = 0; i < 12; i += 1) d.box([-3.35 + i * 0.61, -2.0, 0.08], [0.1, 3.8, 0.05], '#f3e0bc', { round: 0.02, seg: 1 });
  d.box([0, -3.45, 0.1], [7.36, 0.55, 0.08], C.kurta, { round: 0.03 });
  d.box([0, -3.02, 0.1], [7.36, 0.12, 0.08], C.marigold, { round: 0.03 });
  leafMark(d, [0, -1.55, 0.12], 1.25);
  door.add(d.build());
  door.position.set(-1.6, 5.3, 1.58);
  root.add(door);

  const wheels: THREE.Object3D[] = [];
  ([[-3.9, 1], [-2.5, 1], [3.9, 1], [-3.9, -1], [-2.5, -1], [3.9, -1]] as const).forEach(([x, j]) => {
    const w = wheel(0.68, 0.5);
    w.position.set(x, 0.68, j * 1.25);
    if (j < 0) w.scale.z = -1;
    wheels.push(w);
    root.add(w);
  });
  return { root, wheels, door, seat: [4.1, 0.85, 0.35] };
}

export function rickshaw(): Vehicle {
  const k = new Kit();
  k.box([-0.3, 0.95, 0], [2.6, 0.9, 1.6], '#1d7a4a', { round: 0.25, seg: 3 });
  k.ball([1.1, 1.05, 0], [0.7, 0.62, 0.62], '#1d7a4a', { seg: 18 });
  k.box([-0.5, 2.75, 0], [2.6, 0.3, 1.75], '#ffc61f', { round: 0.14, seg: 3 });
  k.box([-1.6, 2.0, 0], [0.22, 1.5, 1.65], '#ffc61f', { round: 0.08 });
  k.box([0.75, 2.05, 0], [0.1, 1.2, 1.4], '#bfe6ee', { round: 0.04, r: [0, 0, 0.25] });
  [-1, 1].forEach((j) => k.rod([0.95, 1.4, j * 0.72], [0.55, 2.65, j * 0.72], 0.05, '#ffc61f'));
  k.box([-0.9, 1.5, 0], [0.7, 0.3, 1.4], '#5b2c3a', { round: 0.1 });
  k.ball([1.75, 1.1, 0], [0.08, 0.17, 0.17], '#fff2b8', { glow: true, seg: 10 });
  const root = new THREE.Group();
  root.add(k.build());
  const wheels: THREE.Object3D[] = [];
  ([[-1, 0.7], [-1, -0.7], [1.2, 0]] as const).forEach(([x, z]) => {
    const w = wheel(0.4, 0.22);
    w.position.set(x, 0.4, z);
    wheels.push(w);
    root.add(w);
  });
  return { root, wheels, seat: [0.2, 0.2, 0] };
}

export function car(color: string): Vehicle {
  const k = new Kit();
  k.box([0, 0.95, 0], [3.8, 0.85, 1.8], color, { round: 0.3, seg: 4 });
  k.box([-0.2, 1.65, 0], [2.2, 0.85, 1.56], color, { round: 0.3, seg: 4 });
  k.box([-0.2, 1.68, 0], [1.9, 0.5, 1.64], '#2c3350', { round: 0.16, seg: 3 });
  k.box([-0.2, 1.68, 0], [2.28, 0.5, 1.3], '#2c3350', { round: 0.16, seg: 3 });
  [-1, 1].forEach((j) => {
    k.ball([1.86, 1.05, j * 0.6], [0.08, 0.15, 0.2], '#fff2b8', { glow: true, seg: 10 });
    k.ball([-1.87, 1.05, j * 0.6], [0.06, 0.12, 0.2], '#ff3a2a', { glow: true, seg: 10 });
  });
  const root = new THREE.Group();
  root.add(k.build());
  const wheels: THREE.Object3D[] = [];
  ([[-1.2, 1], [1.2, 1], [-1.2, -1], [1.2, -1]] as const).forEach(([x, j]) => {
    const w = wheel(0.42, 0.3);
    w.position.set(x, 0.42, j * 0.78);
    if (j < 0) w.scale.z = -1;
    wheels.push(w);
    root.add(w);
  });
  return { root, wheels, seat: [0, 0, 0] };
}

/* ------------------------------------------------------------------ buildings */

export function hoarding(art: Painted, w = 8, h = 4.2, lift = 3.6): THREE.Group {
  const k = new Kit();
  [-1, 1].forEach((j) => k.rod([j * w * 0.32, 0, -0.2], [j * w * 0.32, lift + h, -0.2], 0.16, '#6d5a6e'));
  k.box([0, lift + h / 2, 0], [w + 0.4, h + 0.4, 0.2], '#8a4b32', { round: 0.08 });
  [-1, 0, 1].forEach((j) => {
    k.rod([j * w * 0.3, lift + h + 0.2, 0], [j * w * 0.3, lift + h + 0.6, 0.9], 0.04, C.ink);
    k.ball([j * w * 0.3, lift + h + 0.58, 0.92], [0.2, 0.12, 0.2], '#ffe9a8', { glow: true, seg: 10 });
  });
  const g = k.build();
  const m = panel(w, h, art);
  m.position.set(0, lift + h / 2, 0.11);
  g.add(m);
  return g;
}

export function shopSign(text: () => string, w: number, h: number, bg: string, fg: string): { mesh: THREE.Mesh; repaint: () => void } {
  const art = painted(Math.round(w * 110), Math.round(h * 110));
  const repaint = () =>
    art.paint((c, cw, ch) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, cw, ch);
      c.strokeStyle = fg;
      c.globalAlpha = 0.5;
      c.lineWidth = 4;
      c.strokeRect(9, 9, cw - 18, ch - 18);
      c.globalAlpha = 1;
      c.fillStyle = fg;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      let size = ch * 0.62;
      const label = text();
      do {
        c.font = `400 ${size}px "Yatra One", Mukta, sans-serif`;
        size -= 4;
      } while (c.measureText(label).width > cw * 0.86 && size > 12);
      c.fillText(label, cw / 2, ch * 0.55);
    });
  repaint();
  return { mesh: panel(w, h, art), repaint };
}

export function awning(k: Kit, p: V3, w: number, d: number, a: string, b: string) {
  const n = Math.round(w / 0.55);
  const sw = w / n;
  for (let i = 0; i < n; i += 1) {
    const x = p[0] - w / 2 + sw * (i + 0.5);
    const c = i % 2 ? a : b;
    k.box([x, p[1], p[2]], [sw + 0.01, 0.1, d], c, { r: [0.42, 0, 0], round: 0.02, seg: 1 });
    k.cyl([x, p[1] - d * 0.2 - 0.12, p[2] + d * 0.46], sw / 2, sw / 2, 0.08, c, { r: [1.57, 0, 0], seg: 14 });
  }
}

/** Market stall, about 5 wide, front towards +z. */
export function stall(k: Kit, p: V3, a: string, b: string, goods: Produce[], wall: string) {
  k.at(p, 0, 1, () => {
    k.box([0, 2.3, -1.6], [5, 4.6, 0.3], wall, { round: 0.05 });
    [-1, 1].forEach((j) => k.rod([j * 2.35, 0, 1.2], [j * 2.35, 3.7, 1.2], 0.09, C.woodDark));
    awning(k, [0, 4.1, 0.2], 5.3, 3.3, a, b);
    k.box([0, 0.65, 0.5], [4.9, 1.3, 1.7], '#a9643c', { round: 0.06 });
    for (let i = 0; i < 7; i += 1) k.box([-2.1 + i * 0.7, 0.65, 1.37], [0.6, 1.15, 0.05], i % 2 ? '#bd7646' : '#b26c3f', { round: 0.02, seg: 1 });
    goods.forEach((g, i) => crate(k, [-1.6 + i * 1.6, 1.3, 0.5], g, i + 3, 0, 1.2));
  });
}

export interface CoolHub {
  root: THREE.Group;
  fans: THREE.Object3D[];
  rooms: { crop: Produce; x: number; lamp: THREE.Mesh }[];
}

/** Doll's-house cutaway of a cooling hub: three crops, three climates. */
export function coolHub(): CoolHub {
  const k = new Kit();
  const root = new THREE.Group();
  const fans: THREE.Object3D[] = [];
  const rooms: CoolHub['rooms'] = [];
  const W = 5.6;
  const specs: { crop: Produce; wall: string; floor: string; lamp: string }[] = [
    { crop: 'tomato', wall: '#ffc58f', floor: '#e78b55', lamp: '#ffd28a' },
    { crop: 'onion', wall: '#d9a0c6', floor: '#9b5688', lamp: '#ffe0f2' },
    { crop: 'potato', wall: '#8fd0ee', floor: '#4b95c2', lamp: '#d7f6ff' },
  ];
  k.box([0, 0.2, 0], [W * 3 + 1.2, 0.4, 6], '#e8dcc4', { round: 0.08 });
  k.box([0, 5.75, -0.2], [W * 3 + 1.4, 0.4, 5.8], '#fff6e4', { round: 0.12 });
  for (let i = 0; i <= 3; i += 1) k.box([(i - 1.5) * W, 3, -0.2], [0.34, 5.3, 5.2], '#fff6e4', { round: 0.06 });
  // Solar roof.
  for (let i = 0; i < 6; i += 1) {
    k.box([-7 + i * 2.8, 6.75, -0.5], [2.5, 0.12, 2.6], '#27407e', { r: [0.45, 0, 0], round: 0.03 });
    k.box([-7 + i * 2.8, 6.83, -0.47], [0.05, 0.1, 2.5], '#9fc3ef', { r: [0.45, 0, 0], round: 0.02, seg: 1 });
    k.box([-7 + i * 2.8, 6.83, -0.47], [2.4, 0.1, 0.05], '#9fc3ef', { r: [0.45, 0, 0], round: 0.02, seg: 1 });
    k.rod([-7 + i * 2.8, 5.8, -1.4], [-7 + i * 2.8, 7.2, -1.4], 0.06, C.steel);
  }
  specs.forEach((s, i) => {
    const x = (i - 1) * W;
    k.box([x, 3, -2.65], [W, 5.3, 0.2], s.wall, { round: 0.02 });
    k.box([x, 0.45, -0.1], [W - 0.4, 0.12, 5], s.floor, { round: 0.02 });
    for (let a = 0; a < 3; a += 1)
      for (let b = 0; b < (a === 1 ? 3 : 2); b += 1) crate(k, [x + (a - 1) * 1.5, 0.5 + b * 0.62, -1.2 + (a === 1 ? -0.3 : 0.2)], s.crop, a * 5 + b + i, (a - 1) * 0.12, 1.12);
    if (s.crop === 'onion') {
      for (let v = 0; v < 6; v += 1) k.box([x, 3.4 + v * 0.22, -2.5], [2.2, 0.08, 0.16], '#8c4a79', { r: [0.5, 0, 0], round: 0.02, seg: 1 });
      const r = rng(5);
      for (let o = 0; o < 14; o += 1) k.rod([x - 1.9 + (o % 7) * 0.62, 5.5, -1.8 + Math.floor(o / 7) * 0.7], [x - 1.9 + (o % 7) * 0.62, 4.5 - r() * 0.4, -1.8 + Math.floor(o / 7) * 0.7], 0.02, '#e9c9a0', { seg: 4 });
      for (let o = 0; o < 14; o += 1) produce(k, [x - 1.9 + (o % 7) * 0.62, 4.45 - (o % 3) * 0.14, -1.8 + Math.floor(o / 7) * 0.7], 0.2, 'onion', PRODUCE.onion[o % 3]);
    } else {
      k.box([x, 4.5, -2.3], [2.6, 1.1, 0.6], '#f5f8fa', { round: 0.12, seg: 3 });
      [-1, 1].forEach((j) => {
        k.torus([x + j * 0.62, 4.5, -1.97], 0.42, 0.06, '#93a6b8');
        const f = new Kit();
        for (let b = 0; b < 3; b += 1) f.ball([Math.cos(b * 2.09) * 0.2, Math.sin(b * 2.09) * 0.2, 0], [0.2, 0.1, 0.03], '#5e7690', { r: [0, 0, b * 2.09], seg: 8 });
        const fan = f.build(false);
        fan.position.set(x + j * 0.62, 4.5, -1.96);
        fans.push(fan);
        root.add(fan);
      });
    }
    if (s.crop === 'potato') {
      for (let v = 0; v < 9; v += 1) k.put(new THREE.ConeGeometry(0.1, 0.4 + (v % 3) * 0.22, 6), '#e8fbff', [x - 2.2 + v * 0.55, 5.4 - (0.2 + (v % 3) * 0.11), 0.6], [1, 1, 1], { r: [Math.PI, 0, 0] });
    }
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(W - 1, 0.1, 0.35), new THREE.MeshBasicMaterial({ color: s.lamp, fog: false }));
    lamp.position.set(x, 5.5, 1.6);
    root.add(lamp);
    rooms.push({ crop: s.crop, x, lamp });
  });
  root.add(k.build());
  return { root, fans, rooms };
}

export function farmhouse(night = false): THREE.Group {
  const k = new Kit();
  k.box([0, 2, 0], [8, 4, 5], '#e9a56f', { round: 0.08 });
  k.box([0, 0.3, 0.2], [8.6, 0.6, 5.6], '#b56a48', { round: 0.08 });
  // Clay-tile roof in stepped rows.
  for (let j = 0; j < 7; j += 1) {
    const y = 4.05 + j * 0.36;
    const z = 3.4 - j * 0.56;
    for (let i = 0; i < 15; i += 1) {
      const c = ['#c9502f', '#d9633a', '#b84528'][(i + j * 2) % 3];
      k.cyl([-4.55 + i * 0.65, y, z], 0.32, 0.32, 0.95, c, { r: [1.15, 0, 0], seg: 8 });
      k.cyl([-4.55 + i * 0.65, y, -z], 0.32, 0.32, 0.95, c, { r: [-1.15, 0, 0], seg: 8 });
    }
  }
  k.cyl([0, 6.35, 0], 0.22, 0.22, 10, '#9c3a22', { r: [0, 0, 1.57], seg: 10 });
  k.box([-0.4, 1.8, 2.5], [1.7, 3, 0.16], '#1d6f78', { round: 0.05 });
  k.box([-0.4, 1.8, 2.56], [1.4, 2.7, 0.12], '#2a8f95', { round: 0.04 });
  k.ball([0.1, 1.7, 2.68], 0.08, C.marigold, { seg: 8 });
  [-1, 1].forEach((j) => {
    const x = j * 2.6 + (j > 0 ? 0.1 : -0.1);
    k.box([x, 2.3, 2.5], [1.5, 1.5, 0.14], '#7c4630', { round: 0.04 });
    k.box([x, 2.3, 2.58], [1.2, 1.2, 0.06], night ? '#ffc765' : '#41607c', { round: 0.02, glow: night });
    k.box([x, 2.3, 2.63], [0.08, 1.2, 0.04], '#7c4630', { round: 0.01 });
    k.box([x, 2.3, 2.63], [1.2, 0.08, 0.04], '#7c4630', { round: 0.01 });
  });
  // Marigold toran above the door.
  for (let i = 0; i <= 8; i += 1) k.blob([-1.35 + i * 0.24, 3.45 - Math.sin((i / 8) * Math.PI) * 0.2, 2.66], 0.12, i % 2 ? '#ff8a1f' : '#ffc22e');
  return k.build();
}

export function cookFire(): { root: THREE.Group; flames: THREE.Mesh[]; steam: THREE.Mesh[] } {
  const k = new Kit();
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    k.blob([Math.cos(a) * 1.1, 0.14, Math.sin(a) * 1.1], [0.32, 0.24, 0.26], i % 2 ? '#7a6a78' : '#675868', { r: [0, a, 0] });
  }
  for (let i = 0; i < 3; i += 1) k.rod([Math.cos(i * 2.1) * 0.9, 0.12, Math.sin(i * 2.1) * 0.9], [-Math.cos(i * 2.1) * 0.5, 0.4, -Math.sin(i * 2.1) * 0.5], 0.13, '#6d412f');
  [-1, 1].forEach((j) => k.rod([j * 1.15, 0, 0], [j * 1.15, 2.1, 0], 0.07, '#4d3040'));
  k.rod([-1.2, 2.02, 0], [1.2, 2.02, 0], 0.06, '#4d3040');
  k.lathe([0, 1.25, 0], [[0, 0], [0.5, 0.03], [0.82, 0.25], [0.86, 0.55], [0.78, 0.72], [0.84, 0.78], [0.76, 0.76], [0.72, 0.62], [0, 0.6]], '#5a5566');
  k.cyl([0, 1.88, 0], 0.72, 0.72, 0.05, '#ff5a2a', { seg: 24 });
  for (let i = 0; i < 5; i += 1) k.blob([Math.cos(i * 1.3) * 0.4, 1.92, Math.sin(i * 1.3) * 0.4], [0.12, 0.05, 0.12], i % 2 ? '#7cc142' : '#ff8d4a');
  const root = k.build();
  const flames: THREE.Mesh[] = [];
  (['#ff7a1f', '#ffb12b', '#fff0a0'] as const).forEach((c, l) => {
    for (let i = 0; i < 4 - l; i += 1) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.34 - l * 0.08, 1.15 - l * 0.28, 8).translate(0, 0.5 - l * 0.12, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5), fog: false }));
      const a = i * 1.6 + l;
      m.position.set(Math.cos(a) * (0.42 - l * 0.14), 0.15, Math.sin(a) * (0.42 - l * 0.14));
      flames.push(m);
      root.add(m);
    }
  });
  const steam: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: '#cdbfe0', transparent: true, opacity: 0.2, depthWrite: false }));
    steam.push(m);
    root.add(m);
  }
  return { root, flames, steam };
}

/** String of warm bulbs sagging between two posts. */
export function bulbs(k: Kit, a: V3, b: V3, n: number, sag: number, palette = ['#ffe08a']) {
  let prev = a;
  for (let i = 1; i <= n; i += 1) {
    const u = i / n;
    const q: V3 = [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - Math.sin(u * Math.PI) * sag, lerp(a[2], b[2], u)];
    k.rod(prev, q, 0.025, '#3a2540', { seg: 4 });
    if (i < n) {
      k.ball([q[0], q[1] - 0.2, q[2]], [0.13, 0.17, 0.13], palette[i % palette.length], { glow: true, seg: 10 });
      k.cyl([q[0], q[1] - 0.04, q[2]], 0.06, 0.06, 0.1, '#3a2540', { seg: 6 });
    }
    prev = q;
  }
}

/** Small glowing building used for the four rescue options. */
export function rescueHouse(kind: 0 | 1 | 2 | 3): THREE.Group {
  const k = new Kit();
  const wall = ['#ffb45c', '#ff8a6b', '#8ed0d6', '#b4d77a'][kind];
  const roof = ['#c9502f', '#a63a78', '#2a6f8f', '#3f8f3a'][kind];
  k.box([0, 1.3, 0], [3.2, 2.6, 2.4], wall, { round: 0.1 });
  k.box([0, 2.75, 0], [3.6, 0.35, 2.8], roof, { round: 0.12 });
  k.box([0.85, 0.9, 1.22], [0.8, 1.8, 0.08], '#5b3344', { round: 0.04 });
  k.box([-0.65, 1.3, 1.22], [1.2, 1, 0.06], '#fff0a8', { round: 0.04, glow: true });
  if (kind === 0) {
    awning(k, [-0.3, 2.45, 1.7], 3, 1.4, '#ffffff', '#f5351f');
    crate(k, [-0.8, 0, 2], 'tomato', 4, 0, 0.9);
  } else if (kind === 1) {
    k.box([-0.2, 0.55, 1.9], [1.8, 0.14, 0.9], C.wood);
    [-0.7, -0.2, 0.3].forEach((x, i) => produce(k, [x, 0.82, 1.9], 0.22, 'tomato', PRODUCE.tomato[i]));
    [-1, 1].forEach((j) => k.cyl([-0.2 + j * 0.7, 0.28, 2.3], 0.28, 0.28, 0.1, C.tyre, { r: [1.57, 0, 0] }));
  } else if (kind === 2) {
    k.cyl([-1, 3.7, -0.4], 0.28, 0.36, 2, '#e8dcc4');
    k.cyl([0.6, 3.5, 0], 0.5, 0.5, 1, '#ff5a3a');
    k.cyl([0.6, 4.08, 0], 0.42, 0.5, 0.2, '#fff0cf');
    k.cyl([0.6, 3.5, 0], 0.52, 0.52, 0.4, '#fff0cf');
  } else {
    k.lathe([0, 2.95, 0.2], [[0, 0], [0.6, 0], [0.95, 0.5], [1, 0.75], [0.9, 0.75], [0, 0.65]], '#fff0cf');
    for (let i = 0; i < 6; i += 1) produce(k, [Math.cos(i) * 0.5, 3.75, 0.2 + Math.sin(i) * 0.5], 0.22, (['tomato', 'potato', 'onion'] as const)[i % 3]);
  }
  return k.build();
}

export function scale(k: Kit, p: V3) {
  k.at(p, 0, 1, () => {
    k.box([0, 0.2, 0], [2, 0.3, 1.5], '#3f7f8f', { round: 0.08 });
    k.box([0, 0.42, 0], [1.8, 0.12, 1.35], '#d7e3e8', { round: 0.04 });
    k.rod([-0.8, 0.3, -0.6], [-0.8, 2.5, -0.6], 0.08, '#3f7f8f');
    k.cyl([-0.8, 2.7, -0.55], 0.5, 0.5, 0.16, '#fff6e4', { r: [1.57, 0, 0], seg: 28 });
    k.torus([-0.8, 2.7, -0.46], 0.5, 0.06, '#3f7f8f');
    k.rod([-0.8, 2.7, -0.44], [-0.6, 3.02, -0.44], 0.03, C.tomato);
  });
}

export function scatterAlong(count: number, seed: number, x0: number, x1: number, z0: number, z1: number, s0: number, s1: number, skip?: (x: number, z: number) => boolean): Placement[] {
  const r = rng(seed);
  const out: Placement[] = [];
  let guard = 0;
  while (out.length < count && guard < count * 8) {
    guard += 1;
    const x = lerp(x0, x1, r());
    const z = lerp(z0, z1, r());
    if (skip?.(x, z)) continue;
    out.push({ p: [x, 0, z], ry: r() * 6.28, s: lerp(s0, s1, r()) });
  }
  return out;
}
