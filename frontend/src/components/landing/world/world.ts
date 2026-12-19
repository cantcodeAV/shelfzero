import * as THREE from 'three';
import { CARRY, GANESH, PHONE, Person, Pip, REST, wave, type PersonLook, type Pose } from './actors';
import { C, Kit, clamp01, damp, ease, foliage, lerp, painted, panel, pop, rng, roundRect, scatter, scatterSliced, shared, toon, type Placement, type V3 } from './kit';
import { Film } from './post';
import * as P from './props';

/**
 * ShelfZero's landing story, played out along one continuous road from a Nashik farm to a home
 * kitchen fire. Scroll position is the only input: `setTime(beat + local progress)`.
 */

export const BEATS = 10;

export interface WorldCopy {
  low: string;
  high: string;
  lowNote: string;
  highNote: string;
  choices: string[];
  fresh: string;
}

export interface Anchor {
  x: number;
  y: number;
  on: boolean;
}

/* ------------------------------------------------------------------ skies */

interface Sky {
  top: string;
  mid: string;
  low: string;
  sun: string;
  sunI: number;
  hemi: string;
  ground: string;
  hemiI: number;
  az: number;
  el: number;
  stars: number;
  rim: string;
  disc: number;
}

const SKIES: Sky[] = [
  // dawn at the farm
  { top: '#3d3a94', mid: '#f0725f', low: '#ffc97a', sun: '#ffc58a', sunI: 2.5, hemi: '#b9a4ea', ground: '#b5714e', hemiI: 1.5, az: 0.95, el: 0.5, stars: 0.25, rim: '#ffc27a', disc: 1 },
  // morning
  { top: '#1769b8', mid: '#59b7e6', low: '#ffe9b8', sun: '#ffe6b8', sunI: 2.9, hemi: '#bfe2ff', ground: '#a7955a', hemiI: 1.5, az: 0.8, el: 0.75, stars: 0, rim: '#ffe9b8', disc: 0.6 },
  // noon heat
  { top: '#d94a1e', mid: '#ff9a34', low: '#ffe08f', sun: '#fff0c4', sunI: 3.2, hemi: '#ffd9a0', ground: '#d08a45', hemiI: 1.5, az: 0.35, el: 1.05, stars: 0, rim: '#fff0b8', disc: 1.3 },
  // a clear plan
  { top: '#07606b', mid: '#35ab9f', low: '#f6eeb4', sun: '#fff0c8', sunI: 2.8, hemi: '#bdf0e4', ground: '#8ba35c', hemiI: 1.5, az: 0.7, el: 0.85, stars: 0, rim: '#f4ffd0', disc: 0.4 },
  // cool hub
  { top: '#0f4f9c', mid: '#58aee6', low: '#dff4f4', sun: '#fff3da', sunI: 2.6, hemi: '#cfeaff', ground: '#8fae8f', hemiI: 1.6, az: 0.6, el: 0.75, stars: 0, rim: '#e8fbff', disc: 0.4 },
  // golden hour, loading yard
  { top: '#54469f', mid: '#f08a4e', low: '#ffdf8c', sun: '#ffc476', sunI: 3, hemi: '#d8b6e0', ground: '#b87a45', hemiI: 1.4, az: 0.95, el: 0.5, stars: 0, rim: '#ffd27a', disc: 1 },
  // storm
  { top: '#10173a', mid: '#2c3c6c', low: '#6c7fa6', sun: '#b7c8ff', sunI: 1.2, hemi: '#8ea3e0', ground: '#3c4866', hemiI: 1.45, az: -0.5, el: 0.9, stars: 0, rim: '#a9c4ff', disc: 0 },
  // evening market
  { top: '#231452', mid: '#b03a78', low: '#ff9a57', sun: '#ffae7a', sunI: 2.1, hemi: '#c79be6', ground: '#b5624a', hemiI: 1.45, az: -0.7, el: 0.55, stars: 0.5, rim: '#ffb27a', disc: 0.8 },
  // the cast, lights on
  { top: '#150f3f', mid: '#6b2b78', low: '#ef6a58', sun: '#ffc49a', sunI: 2, hemi: '#b795ee', ground: '#a85a55', hemiI: 1.5, az: 0.5, el: 0.7, stars: 0.8, rim: '#ffb58a', disc: 0 },
  // home
  { top: '#070a26', mid: '#1c2260', low: '#4a4592', sun: '#8fa2ff', sunI: 1.0, hemi: '#7f88dc', ground: '#5b4a7a', hemiI: 1.75, az: -0.6, el: 0.9, stars: 1, rim: '#93a4ff', disc: 0 },
];

/* ------------------------------------------------------------------ camera */

interface Shot {
  at: V3;
  dist: number;
  yaw: number;
  pitch: number;
  /** Horizontal shift of the subject on wide screens, as a fraction of the width. */
  sx: number;
}

const X = [0, 0, 64, 128, 192, 255, 321, 384, 412, 470];

const SHOTS: [Shot, Shot][] = [
  [{ at: [0.2, 3.1, 0], dist: 17, yaw: -0.16, pitch: 0.03, sx: 0.19 }, { at: [0.2, 2.9, 0], dist: 14.5, yaw: 0.02, pitch: 0.04, sx: 0.19 }],
  [{ at: [0.2, 2.7, 0.6], dist: 11.5, yaw: 0.34, pitch: 0.05, sx: 0.18 }, { at: [0, 2.7, 0.6], dist: 10, yaw: 0.16, pitch: 0.03, sx: 0.18 }],
  [{ at: [64, 4.4, -4], dist: 26, yaw: -0.32, pitch: 0.06, sx: 0.17 }, { at: [64.6, 4.4, -4], dist: 23, yaw: -0.12, pitch: 0.05, sx: 0.17 }],
  [{ at: [128.6, 3.4, 1.5], dist: 18.5, yaw: 0.2, pitch: 0.07, sx: 0.18 }, { at: [128.6, 3.4, 1.5], dist: 17, yaw: -0.04, pitch: 0.06, sx: 0.18 }],
  [{ at: [192, 3.5, 3], dist: 18, yaw: -0.12, pitch: 0.08, sx: 0.18 }, { at: [192, 3.5, 3], dist: 17, yaw: 0.12, pitch: 0.08, sx: 0.18 }],
  [{ at: [254.6, 3.7, -2], dist: 25, yaw: 0.3, pitch: 0.1, sx: 0.17 }, { at: [254.6, 3.6, -2], dist: 22.5, yaw: 0.08, pitch: 0.08, sx: 0.17 }],
  [{ at: [321.6, 3.7, -1], dist: 24, yaw: -0.2, pitch: 0.12, sx: 0.17 }, { at: [321.6, 3.7, -1], dist: 21, yaw: 0.02, pitch: 0.12, sx: 0.17 }],
  [{ at: [384.6, 3.3, 1], dist: 20, yaw: 0.2, pitch: 0.06, sx: 0.18 }, { at: [384.6, 3.2, 1], dist: 17.5, yaw: 0, pitch: 0.05, sx: 0.18 }],
  [{ at: [412, 2.7, 3], dist: 17, yaw: -0.1, pitch: 0.05, sx: 0.17 }, { at: [412, 2.7, 3], dist: 15.5, yaw: 0.06, pitch: 0.05, sx: 0.17 }],
  [{ at: [471.4, 3.5, 0.5], dist: 20, yaw: 0.16, pitch: 0.06, sx: 0.17 }, { at: [471.4, 3.2, 0.5], dist: 17, yaw: 0, pitch: 0.05, sx: 0.17 }],
];

const PIP_AT: V3[] = [
  [-1.9, 3.5, 1.6],
  [-1.25, 2.9, 1.6],
  [60.6, 1.75, 2],
  [125.3, 4.3, 3],
  [190, 3.2, 5],
  [252.2, 2.6, 2.6],
  [317.2, 6.7, -3],
  [381.2, 3.2, 2.6],
  [409, 5, 3.6],
  [473.4, 1.72, 2.7],
];
const PIP_SIZE = [0.82, 0.78, 0.95, 0.72, 0.72, 0.8, 0.85, 0.75, 0.6, 0.78];

const ROLE_GAP = 2.9;

const UHD = 3840 * 2160;
/** GPU time allowed per frame. 60 fps is 16.7 ms; the rest is room for the browser itself. */
const FRAME_MS = 14;

/** Shade laid behind the copy of each scene, taken from that scene's sky. */
const VEILS = ['48,28,92', '10,52,96', '112,34,8', '4,58,64', '10,52,100', '62,38,108', '12,18,46', '48,18,74', '34,14,62', '8,10,36'];

/* ------------------------------------------------------------------ world */

export interface StoryWorld {
  setTime(t: number, holds: number[]): void;
  setCopy(copy: WorldCopy): void;
  setPointer(x: number, y: number): void;
  setActive(on: boolean): void;
  resize(): void;
  /** Flip Pip if the pointer (in clip space) is on the tomato. */
  tap(x: number, y: number): boolean;
  talk(who: 'pip' | 'ganesh' | null): void;
  anchors: { pip: Anchor; ganesh: Anchor };
  onFrame: (() => void) | null;
  /** Draw one frame immediately. */
  draw(dt: number): void;
  snap(): void;
  /** Draw each scene once, out of sight, so nothing has to load mid-scroll. */
  warm(): Promise<void>;
  /** Scene pixels drawn per frame, after measuring this device. */
  pixels(): number;
  dispose(): void;
}

export function createWorld(canvas: HTMLCanvasElement, opts: { reduced: boolean; small: boolean }): StoryWorld {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // Film does the final encode itself.
  renderer.info.autoReset = true;

  const scene = new THREE.Scene();
  const fog = new THREE.Fog('#ffd08a', 40, 170);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 320);
  const film = new Film(renderer, 2);

  /* ---- light ---- */
  const hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1.4);
  const sun = new THREE.DirectionalLight('#ffffff', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(opts.small ? 1024 : 1536);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 22, bottom: -14, near: 1, far: 120 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  const fire = new THREE.PointLight('#ffa050', 0, 22, 1.4);
  fire.position.set(471.6, 2, 1.6);
  const alarm = new THREE.PointLight('#ff3322', 0, 16, 1.4);
  scene.add(hemi, sun, sun.target, fire, alarm);

  /* ---- sky ---- */
  const skyU = {
    top: { value: new THREE.Color() },
    mid: { value: new THREE.Color() },
    low: { value: new THREE.Color() },
    sunCol: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3() },
    stars: { value: 0 },
    disc: { value: 1 },
    time: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(290, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform vec3 top, mid, low, sunCol, sunDir; uniform float stars, disc, time;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
        void main(){
          vec3 d = normalize(vD);
          float y = d.y;
          vec3 c = mix(low, mid, smoothstep(0.0, 0.16, y));
          c = mix(c, top, smoothstep(0.1, 0.42, y));
          float a = acos(clamp(dot(d, sunDir), -1.0, 1.0));
          c += sunCol * disc * (0.34 * exp(-a * 7.0) + 0.16 * exp(-a * 2.4));
          c = mix(c, vec3(1.35, 1.2, 0.9), disc * smoothstep(0.056, 0.05, a) * min(disc, 1.0));
          vec2 g = vec2(atan(d.x, -d.z) * 26.0, y * 30.0);
          vec2 id = floor(g); vec2 f = fract(g) - 0.5;
          float r = h(id);
          vec2 o = vec2(h(id + 3.1), h(id + 7.7)) * 0.7 - 0.35;
          float s = smoothstep(0.05 + 0.05 * h(id + 1.0), 0.0, length(f - o)) * step(0.62, r);
          c += vec3(1.0, 0.95, 0.85) * s * stars * smoothstep(0.03, 0.3, y) * (0.65 + 0.35 * sin(time * 2.0 + r * 60.0));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 10; // Last of the opaque pass: only fills pixels nothing else covered.
  scene.add(sky);

  /* ---- land ---- */
  const stops: [number, string][] = [
    [-90, '#79ad42'], [34, '#8db64a'], [50, '#dba658'], [84, '#e0ac5c'], [112, '#8cc25f'], [150, '#8fc765'], [192, '#9bcf93'], [226, '#b7c060'], [262, '#c7b457'],
    [296, '#5f8a62'], [335, '#587f60'], [362, '#d39a68'], [430, '#d39a68'], [448, '#76a163'], [560, '#6d9a62'],
  ];
  const groundAt = (x: number, out: THREE.Color) => {
    let i = 0;
    while (i < stops.length - 2 && x > stops[i + 1][0]) i += 1;
    const u = clamp01((x - stops[i][0]) / (stops[i + 1][0] - stops[i][0]));
    return out.set(stops[i][1]).lerp(new THREE.Color(stops[i + 1][1]), u);
  };
  {
    const g = new THREE.PlaneGeometry(760, 220, 300, 60).rotateX(-Math.PI / 2).translate(235, 0, -60);
    const p = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const far = clamp01((-z - 24) / 40);
      p.setY(i, far * (1.8 + 2.4 * Math.sin(x * 0.07 + z * 0.05) + 1.4 * Math.sin(x * 0.19 - z * 0.03)) - 0.02);
      groundAt(x, c);
      const n = 1 + 0.06 * Math.sin(x * 0.5 + z * 0.8) + 0.05 * Math.sin(z * 0.7);
      col.set([c.r * n, c.g * n, c.b * n], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, toon);
    m.receiveShadow = true;
    scene.add(m);
  }
  {
    const k = new Kit();
    k.box([236, 0.02, -4], [410, 0.08, 8], C.road, { round: 0.02, seg: 1 });
    [-7.7, -0.3].forEach((z) => k.box([236, 0.04, z], [410, 0.08, 0.16], '#fff0cf', { round: 0.02, seg: 1 }));
    for (let x = 34; x < 440; x += 4) k.box([x, 0.04, -4], [1.9, 0.08, 0.2], '#ffc62e', { round: 0.02, seg: 1 });
    k.box([399, 0.05, 1], [86, 0.1, 34], '#dfa876', { round: 0.02, seg: 1 });
    scene.add(k.build(false));
  }

  const onRoad = (x: number, z: number) => x > 28 && x < 442 && z > -9 && z < 1;
  const plaza = (x: number, z: number) => x > 354 && x < 444 && z > -18;
  const inSet = (x: number, z: number) => z > -1 && z < 8 && X.some((c) => Math.abs(x - c) < 10);
  const floor = (x: number, z: number) => (z > -5 && z < 7.4 && Math.abs(x - 192) < 10) || (Math.hypot(x - 130.5, z - 0.8) < 5.4) || (Math.abs(x - 472) < 6 && z > -5 && z < 5);
  const farm = (x: number, z: number) => x < 30 && z < 1 && z > -32;

  scene.add(scatterSliced(P.grassTuft(), P.scatterAlong(1100, 7, -50, 520, -26, 9, 0.8, 1.7, (x, z) => floor(x, z) || onRoad(x, z) || plaza(x, z) || farm(x, z) || (x > 48 && x < 92 && z > -14)), foliage, false));
  scene.add(scatterSliced(P.grassTuft(true), P.scatterAlong(260, 11, -40, 520, -16, 7, 0.9, 1.5, (x, z) => onRoad(x, z) || plaza(x, z) || farm(x, z) || inSet(x, z)), foliage, false));
  const noTree = (x: number, z: number) => plaza(x, z) || farm(x, z) || (x > 50 && x < 84 && z > -24);
  scene.add(scatterSliced(P.roundTree(3), P.scatterAlong(70, 21, -60, 530, -60, -15, 0.9, 1.7, noTree)));
  scene.add(scatterSliced(P.roundTree(8, ['#7fb04a', '#97c256', '#6b9d40']), P.scatterAlong(50, 33, -60, 530, -55, -14, 0.8, 1.4, noTree)));
  scene.add(scatterSliced(P.palm(), P.scatterAlong(26, 41, -50, 520, -40, -13, 0.9, 1.35, noTree)));

  // Sahyadri range, two depths for parallax.
  const r0 = rng(99);
  for (let v = 0; v < 4; v += 1) {
    const near: Placement[] = [];
    for (let i = 0; i < 6; i += 1) near.push({ p: [-70 + (i * 4 + v) * 27 + r0() * 8, 0, -78 - r0() * 12], ry: 0, s: 0.95 + r0() * 0.5 });
    for (let i = 0; i < 5; i += 1) near.push({ p: [-90 + (i * 4 + v) * 36 + r0() * 10, 0, -118 - r0() * 12], ry: 0, s: 1.6 + r0() * 0.7 });
    scene.add(scatterSliced(P.mesa(v + 2, ['#6f8f58', '#8a7a66', '#a08a70']), near, toon, false));
  }
  const clouds: THREE.Group[] = [];
  for (let v = 0; v < 3; v += 1) {
    const spots: Placement[] = [];
    for (let i = 0; i < 11; i += 1) spots.push({ p: [-70 + (i * 3 + v) * 18 + r0() * 8, 21 + r0() * 17, -92 - r0() * 24], ry: 0, s: 1.1 + r0() * 1.2 });
    const m = scatterSliced(P.cloud(v + 4), spots, new THREE.MeshLambertMaterial({ vertexColors: true, fog: true, emissive: '#ffffff', emissiveIntensity: 0.14 }), false);
    clouds.push(m);
    scene.add(m);
  }

  const sets: { g: THREE.Group; x: number }[] = [];
  const makeSet = (x: number) => {
    const g = new THREE.Group();
    g.position.x = x;
    scene.add(g);
    sets.push({ g, x });
    return g;
  };

  /* ---- beats 0/1: farm ---- */
  const farmSet = makeSet(0);
  {
    const a: Placement[] = [];
    const b: Placement[] = [];
    const r = rng(5);
    for (let row = 0; row < 8; row += 1)
      for (let i = 0; i < 24; i += 1) {
        const x = -30 + i * 2.45 + r() * 0.4 + (row % 2);
        const z = -2.6 - row * 3.1;
        (r() > 0.5 ? a : b).push({ p: [x, 0.12, z], ry: r() * 6, s: 0.9 + r() * 0.25 });
      }
    [[-9.5, 3.4], [-7.7, 4.6], [9.3, 3.6], [11, 2.2], [7.9, 5.2]].forEach(([x, z], i) => (i % 2 ? a : b).push({ p: [x, 0, z], ry: i, s: 0.95 }));
    farmSet.add(scatter(P.tomatoPlant(17), a), scatter(P.tomatoPlant(71), b));
    const k = new Kit();
    for (let row = 0; row < 8; row += 1) k.put(new THREE.CylinderGeometry(0.85, 0.85, 62, 10), row % 2 ? '#8a5434' : '#93593a', [-2, -0.5, -2.6 - row * 3.1], [1, 1, 1], { r: [0, 0, 1.57] });
    k.box([0, -0.03, -12], [64, 0.1, 26], '#a96f45', { round: 0.02, seg: 1 });
    P.crate(k, [3.6, 0, 1.2], 'tomato', 9, -0.3, 1.25);
    P.crate(k, [4.2, 0, -0.4], 'tomato', 12, 0.2, 1.25);
    P.crate(k, [3.9, 0.7, 0.3], 'tomato', 15, -0.1, 1.25);
    farmSet.add(k.build());
    const house = P.farmhouse();
    house.position.set(17, 0, -30);
    house.rotation.y = -0.35;
    house.scale.setScalar(1.25);
    farmSet.add(house);
  }

  /* ---- beat 2: heat and the two boards ---- */
  const heatSet = makeSet(64);
  const boards = [painted(760, 480), painted(760, 480)];
  const boardObjs = boards.map((art, i) => {
    const h = P.hoarding(art, 5.8, 3.7, i ? 7 : 6.6);
    h.position.set(i ? 6.6 : 0.1, 0, -12);
    heatSet.add(h);
    return h;
  });
  const traffic: { v: P.Vehicle; x: number; lane: number }[] = [];
  const addTraffic = (v: P.Vehicle, x: number, lane: number, back = false) => {
    v.root.position.set(x, 0.06, lane);
    if (back) v.root.rotation.y = Math.PI;
    scene.add(v.root);
    traffic.push({ v, x, lane });
  };
  addTraffic(P.rickshaw(), 73.2, -2.4);
  addTraffic(P.car('#3a7fc4'), 78.4, -2.2);
  addTraffic(P.car('#f4ead6'), 55.2, -2.3);
  addTraffic(P.rickshaw(), 50.6, -2.6);
  addTraffic(P.car('#d8433a'), 60, -6.1);
  addTraffic(P.car('#f2b632'), 70.5, -6.2);
  addTraffic(P.rickshaw(), 81, -6);
  {
    const s1 = P.milestone('पुणे', '210');
    s1.position.set(5.6, 0, 1.6);
    s1.rotation.y = -0.15;
    heatSet.add(s1);
  }

  /* ---- hero truck, used in beats 2, 5, 6, 7 ---- */
  const truck = P.reeferTruck(true, (k) => {
    // Heavy potatoes at the bottom, tomatoes on top, onions in their own bay.
    for (let i = 0; i < 4; i += 1) {
      for (let y = 0; y < 2; y += 1) P.crate(k, [-4.4 + i * 1.36, 1.4 + y * 0.72, 0.7], 'potato', i + y * 4, 0, 1.12);
      for (let y = 0; y < 2; y += 1) P.crate(k, [-4.4 + i * 1.36, 2.84 + y * 0.72, 0.7], 'tomato', i + y * 4 + 20, 0, 1.12);
    }
    k.box([0.66, 3.2, 0], [0.12, 3.7, 2.9], '#fff6e4', { round: 0.03 });
    for (let y = 0; y < 4; y += 1) P.crate(k, [1.36, 1.4 + y * 0.72, 0.7], 'onion', y + 40, 0, 1.06);
  });
  scene.add(truck.root);
  const smoke: THREE.Mesh[] = [];
  for (let i = 0; i < 7; i += 1) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), new THREE.MeshBasicMaterial({ color: '#8d93b5', transparent: true, opacity: 0.4, depthWrite: false }));
    smoke.push(m);
    truck.root.add(m);
  }
  const warn = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), new THREE.MeshBasicMaterial({ color: '#ff3b2a' }));
  warn.position.set(2.5, 5.6, 0.6);
  truck.root.add(warn);

  /* ---- beat 3: the phone ---- */
  const planSet = makeSet(128);
  const screen = painted(560, 1080);
  const phone = new THREE.Group();
  {
    const k = new Kit();
    k.box([0, 0, 0], [3.7, 6.9, 0.42], '#241a35', { round: 0.2, seg: 5 });
    k.box([0, 0, -0.04], [3.82, 7.02, 0.3], C.marigold, { round: 0.15, seg: 5 });
    phone.add(k.build());
    const s = panel(3.36, 6.48, screen, false);
    s.position.z = 0.222;
    phone.add(s);
    phone.position.set(2.5, 4.65, 0);
    phone.scale.setScalar(0.85);
    phone.rotation.set(-0.06, -0.2, 0.03);
    planSet.add(phone);
    const base = new Kit();
    base.cyl([2.5, 0.12, 0.4], 3.6, 3.9, 0.3, '#f3dfae', { seg: 40 });
    base.cyl([2.5, 0.3, 0.4], 3.2, 3.4, 0.16, '#fff0cf', { seg: 40 });
    planSet.add(base.build());
  }
  const tokens: THREE.Group[] = [];
  {
    const spin = (fn: (k: Kit) => void, i: number) => {
      const g = new THREE.Group();
      const ped = new Kit();
      ped.cyl([0, 0.26, 0], 0.72, 0.8, 0.24, [C.tomato, '#2b7fc4', '#f5861f'][i], { seg: 28 });
      const k = new Kit();
      fn(k);
      const top = k.build();
      top.name = 'top';
      g.add(ped.build(), top);
      g.position.set(0.1 + i * 2.2, 0, 3.6);
      tokens.push(g);
      planSet.add(g);
    };
    spin((k) => {
      k.cyl([0, 0, 0], 0.62, 0.62, 0.2, C.marigold, { r: [1.57, 0, 0], seg: 32 });
      k.torus([0, 0, 0.1], 0.52, 0.06, '#ffe08a');
      // Rupee sign.
      k.box([0, 0.24, 0.12], [0.46, 0.08, 0.08], '#a85a08', { round: 0.02 });
      k.box([0, 0.08, 0.12], [0.46, 0.08, 0.08], '#a85a08', { round: 0.02 });
      k.torus([-0.02, 0.1, 0.12], 0.14, 0.04, '#a85a08', { r: [0, 0, -1.57], arc: Math.PI, seg: 14 });
      k.rod([-0.14, -0.04, 0.12], [0.14, -0.34, 0.12], 0.045, '#a85a08');
    }, 0);
    spin((k) => {
      for (let i = 0; i < 3; i += 1) k.rod([Math.cos(i * 1.047) * 0.62, Math.sin(i * 1.047) * 0.62, 0], [-Math.cos(i * 1.047) * 0.62, -Math.sin(i * 1.047) * 0.62, 0], 0.07, '#e4f8ff');
      for (let i = 0; i < 6; i += 1) {
        const a = i * 1.047;
        [-1, 1].forEach((j) => k.rod([Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0], [Math.cos(a + j * 0.36) * 0.58, Math.sin(a + j * 0.36) * 0.58, 0], 0.05, '#bfeaff'));
      }
      k.ball([0, 0, 0], 0.15, '#ffffff', { seg: 12 });
    }, 1);
    const mini = P.reeferTruck(false);
    const g = new THREE.Group();
    const ped = new Kit();
    ped.cyl([0, 0.26, 0], 0.72, 0.8, 0.24, '#f5861f', { seg: 28 });
    const top = new THREE.Group();
    mini.root.scale.setScalar(0.145);
    mini.root.position.y = -0.4;
    top.add(mini.root);
    top.name = 'top';
    g.add(ped.build(), top);
    g.position.set(4.5, 0, 3.6);
    tokens.push(g);
    planSet.add(g);
  }

  /* ---- beat 4: cool hub ---- */
  const coolSet = makeSet(192);
  const hub = P.coolHub();
  hub.root.position.z = 3;
  coolSet.add(hub.root);
  const hubSign = P.shopSign(() => 'ShelfZero', 5, 1.15, C.brand, '#fff0cf');
  hubSign.mesh.position.set(6.2, 5.78, 5.75);
  {
    const back = new Kit().box([6.2, 5.78, 5.66], [5.3, 1.4, 0.14], C.brandOrange, { round: 0.06 });
    coolSet.add(back.build(), hubSign.mesh);
  }
  const flakes = (n: number, w: number, h: number, d: number, size: number, color: string, seed: number) => {
    const r = rng(seed);
    const a = new Float32Array(n * 6);
    for (let i = 0; i < n; i += 1) {
      const x = (r() - 0.5) * w;
      const y = r() * h;
      const z = (r() - 0.5) * d;
      a.set([x, y, z, x, y + h, z], i * 6);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.9, depthWrite: false, fog: false, map: dot(), alphaTest: 0.01 });
    return new THREE.Points(g, m);
  };
  const snow = flakes(60, 5, 4.6, 4, 0.16, '#ffffff', 3);
  const snowClip = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 5.4), new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5)];
  renderer.localClippingEnabled = true;
  (snow.material as THREE.PointsMaterial).clippingPlanes = snowClip;
  snow.position.set(5.6, 0, 3.4);
  coolSet.add(snow);

  /* ---- beat 5: loading yard ---- */
  const yardSet = makeSet(255);
  {
    const k = new Kit();
    P.crate(k, [5.8, 0, 2.6], 'onion', 3, 0.2, 1.2);
    P.crate(k, [5.9, 0.66, 2.6], 'onion', 4, -0.1, 1.2);
    P.crate(k, [-7.4, 0, 2.4], 'potato', 6, 0.3, 1.2);
    for (let i = 0; i < 3; i += 1) k.ball([7.6 + i * 0.9, 0.6, -10.5 + i * 0.5], [0.8, 0.75, 0.6], '#d9b277', { seg: 14 });
    yardSet.add(k.build());
    const shed = P.farmhouse();
    shed.position.set(-13, 0, -17);
    yardSet.add(shed);
  }

  /* ---- beat 6: storm and the four ways out ---- */
  const stormSet = makeSet(321);
  const rescue = ([0, 1, 2, 3] as const).map((i) => {
    const g = P.rescueHouse(i);
    g.position.set(-3.1 + i * 2.75, 0, 3.4);
    stormSet.add(g);
    return g;
  });
  const path = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd25a').multiplyScalar(1.6), fog: false }), 16);
  path.frustumCulled = false;
  stormSet.add(path);
  const rain = (() => {
    const r = rng(8);
    const n = opts.small ? 260 : 520;
    const a = new Float32Array(n * 12);
    for (let i = 0; i < n; i += 1) {
      const x = (r() - 0.5) * 46;
      const y = r() * 24;
      const z = (r() - 0.5) * 30;
      a.set([x, y, z, x - 0.16, y + 1.1, z, x, y + 24, z, x - 0.16, y + 25.1, z], i * 12);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#b9ccff', transparent: true, opacity: 0.5, fog: false, depthWrite: false }));
    m.frustumCulled = false;
    scene.add(m);
    return m;
  })();

  /* ---- beats 7/8: market ---- */
  const marketSet = makeSet(398);
  const signs: { repaint: () => void }[] = [hubSign];
  let copy: WorldCopy = { low: '', high: '', lowNote: '', highNote: '', choices: ['Sell', 'Store', 'Move'], fresh: '' };
  {
    const k = new Kit();
    const pal: [string, string, string][] = [
      ['#2a6fae', '#fff0cf', '#c98a63'], ['#1f8a5f', '#fff0cf', '#b9775c'], ['#f5861f', '#fff0cf', '#c58260'], ['#c4327a', '#fff0cf', '#b06e5c'], ['#ffb12b', '#fff0cf', '#b9775c'], ['#1f8a83', '#fff0cf', '#c98a63'], ['#e2402a', '#fff0cf', '#b9775c'],
    ];
    const goods: P.Produce[][] = [['tomato', 'onion', 'potato'], ['onion', 'onion', 'tomato'], ['tomato', 'tomato', 'potato'], ['potato', 'onion', 'tomato'], ['tomato', 'potato', 'onion'], ['onion', 'tomato', 'tomato'], ['potato', 'tomato', 'onion']];
    pal.forEach(([a, b, w], i) => P.stall(k, [-24 + i * 6.6, 0, -12.5], a, b, goods[i], w));
    const poles = [-30, -18, -6, 6, 18, 30];
    poles.forEach((x) => {
      k.rod([x, 0, -7.6], [x, 8.6, -7.6], 0.13, '#4a2c48');
      k.rod([x + 4, 0, -19], [x + 4, 9.5, -19], 0.13, '#4a2c48');
    });
    const party = ['#ffe08a', '#ffd06a', '#ffb58a'];
    poles.slice(0, -1).forEach((x, i) => {
      P.bulbs(k, [x, 8.5, -7.6], [poles[i + 1], 8.5, -7.6], 11, 1.3, party);
      P.bulbs(k, [x, 8.5, -7.6], [x + 16, 9.4, -19], 12, 1.5, party);
    });
    // Back wall of the old market.
    for (let i = 0; i < 9; i += 1) {
      const h = 7 + (i % 3) * 1.8;
      k.box([-32 + i * 8, h / 2, -23], [7.8, h, 4], ['#a65a5e', '#8d4a68', '#b96c58'][i % 3], { round: 0.08 });
      [-1, 1].forEach((j) => k.box([-32 + i * 8 + j * 1.9, h - 2, -20.95], [1.2, 1.6, 0.1], i % 2 ? '#ffd27a' : '#5c2f55', { glow: i % 2 === 1, round: 0.04 }));
    }
    P.scale(k, [-12.9, 0, 0.6]);
    P.crate(k, [-12.7, 0.5, 0.75], 'tomato', 30, 0.05, 1.15);
    P.crate(k, [-12.7, 1.14, 0.75], 'tomato', 31, -0.06, 1.15);
    P.crate(k, [-7.6, 0, 3.2], 'tomato', 32, 0.3, 1.15);
    P.crate(k, [-7.4, 0, 1.7], 'onion', 33, -0.1, 1.15);
    P.crate(k, [-7.5, 0.64, 2.4], 'potato', 34, 0.1, 1.15);
    marketSet.add(k.build());
  }
  const qr = new THREE.Group();
  {
    const art = painted(420, 500);
    art.paint((c, w) => {
      c.fillStyle = '#fff6e4';
      roundRect(c, 0, 0, w, 500, 36);
      c.fill();
      c.fillStyle = C.ink;
      const n = 21;
      const s = 340 / n;
      const r = rng(2024);
      const finder = (a: number, b: number) => (a < 7 && b < 7) || (a > 13 && b < 7) || (a < 7 && b > 13);
      for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) if (!finder(i, j) && r() > 0.5) c.fillRect(40 + i * s, 44 + j * s, s + 0.5, s + 0.5);
      [[0, 0], [14, 0], [0, 14]].forEach(([a, b]) => {
        c.fillStyle = C.ink;
        roundRect(c, 40 + a * s, 44 + b * s, 7 * s, 7 * s, 14);
        c.fill();
        c.fillStyle = '#fff6e4';
        roundRect(c, 40 + (a + 1) * s, 44 + (b + 1) * s, 5 * s, 5 * s, 10);
        c.fill();
        c.fillStyle = C.tomato;
        roundRect(c, 40 + (a + 2) * s, 44 + (b + 2) * s, 3 * s, 3 * s, 8);
        c.fill();
      });
      c.fillStyle = C.brand;
      c.textAlign = 'center';
      c.font = '400 52px "Yatra One", sans-serif';
      c.fillText('ShelfZero', w / 2, 458);
    });
    const k = new Kit().box([0, 0, -0.06], [2.3, 2.72, 0.12], C.marigold, { round: 0.05 });
    qr.add(k.build());
    const m = panel(2.1, 2.5, art, false);
    m.position.z = 0.012;
    qr.add(m);
    qr.position.set(-11.9, 5.4, 0.2);
    marketSet.add(qr);
  }

  /* ---- beat 9: home ---- */
  const homeSet = makeSet(470);
  const hearth = P.cookFire();
  {
    const house = P.farmhouse(true);
    house.position.set(5.6, 0, -7.5);
    house.rotation.y = -0.12;
    house.scale.setScalar(1.1);
    hearth.root.position.set(1.6, 0, 0.9);
    homeSet.add(house, hearth.root);
    const k = new Kit();
    k.cyl([-1.2, 0.36, 0.1], 0.62, 0.68, 0.72, '#8a5638', { seg: 18 });
    k.cyl([-1.2, 0.73, 0.1], 0.6, 0.6, 0.04, '#dca56e', { seg: 18 });
    k.cyl([5.2, 0.3, 0.1], 0.6, 0.66, 0.6, '#8a5638', { seg: 18 });
    k.cyl([5.2, 0.61, 0.1], 0.58, 0.58, 0.04, '#dca56e', { seg: 18 });
    k.cyl([3.4, 0.42, 2.7], 0.62, 0.68, 0.84, '#8a5638', { seg: 18 });
    k.cyl([3.4, 0.85, 2.7], 0.6, 0.6, 0.04, '#dca56e', { seg: 18 });
    P.crate(k, [-3.2, 0, -1.2], null, 2, 0.4, 1.2);
    k.rod([-3.4, 0, -4.4], [-3.4, 7, -4.4], 0.12, '#4a2c48');
    P.bulbs(k, [-3.4, 6.9, -4.4], [3.4, 5.8, -3.2], 9, 1.1);
    P.bulbs(k, [3.4, 5.8, -3.2], [11, 6, -4.4], 9, 0.8);
    homeSet.add(k.build());
  }
  const flies = flakes(70, 34, 9, 16, 0.3, '#ffe27a', 12);
  flies.position.set(0, -2, -5);
  homeSet.add(flies);

  /* ---- people ---- */
  const ganesh = new Person(GANESH, 1);
  scene.add(ganesh.root);
  const held = P.crateGroup('tomato', 77);
  held.position.set(0, -0.1, 0.32);
  ganesh.grip.add(held);
  const handset = new Kit().box([0, 0.2, 0.06], [0.5, 0.86, 0.08], '#241a35', { r: [-0.35, 0, 0], round: 0.04 }).build();
  ganesh.grip.add(handset);
  const ladle = new Kit().rod([0.05, -0.3, 0.1], [0.5, 0.9, 0.55], 0.05, '#d9a36a').ball([0.02, -0.36, 0.06], [0.16, 0.1, 0.16], '#d9a36a').build();
  ganesh.grip.add(ladle);

  const people: { p: Person; x: number }[] = [];
  const addPerson = (look: PersonLook, at: V3, ry: number, pose: (t: number) => Pose, seed: number) => {
    const p = new Person(look, seed);
    p.root.position.set(...at);
    p.root.rotation.y = ry;
    p.pose = pose;
    scene.add(p.root);
    people.push({ p, x: at[0] });
    return p;
  };
  const withCrate = (p: Person, kind: P.Produce, seed: number) => {
    const c = P.crateGroup(kind, seed);
    c.position.set(0, -0.1, 0.32);
    p.grip.add(c);
  };
  // Neighbours at the loading yard.
  withCrate(addPerson({ shirt: '#e2573b', hat: 'topi', moustache: true, skin: '#c47a4c', pants: '#6a4f7a' }, [249.9, 0, 2], 0.9, () => CARRY, 3), 'potato', 50);
  withCrate(addPerson({ shirt: '#c4327a', hairStyle: 'bun', bindi: true, trim: C.marigold, skin: '#d0875a', pants: '#8a2457', height: 0.94 }, [255, 0, 2.5], 0.1, () => CARRY, 5), 'tomato', 51);
  // Buyer at the scale.
  addPerson({ shirt: '#fff0cf', apron: C.tomato, hat: 'cap', hatColor: '#27407e', trim: '#f2c98c', moustache: true, skin: '#c97f52' }, [387.9, 0, 1.6], -0.55, (t) => ({ l: [-0.35, 0.72 + 0.04 * Math.sin(t * 3), 0.85], r: [0.62, 0.05, 0.2] }), 7);
  // Shoppers in the background.
  addPerson({ shirt: '#f2b632', hairStyle: 'bun', skin: '#c98055', pants: '#a34a2a' }, [378.4, 0, -8.6], 2.7, () => REST, 8);
  addPerson({ shirt: '#3a7fc4', hat: 'topi', moustache: true }, [396, 0, -9.2], -2.6, () => REST, 9);
  addPerson({ shirt: '#7a9c4a', hat: 'pheta', hatColor: '#ff9a6b', moustache: true }, [420.5, 0, -8.8], 2.9, () => REST, 10);
  const kid = addPerson({ shirt: '#e8437a', trim: C.marigold, hairStyle: 'pigtails', pants: '#7a2a68', skin: '#dc9364', height: 0.72 }, [475.2, 0.04, 0.15], -0.75, (t) => ({ l: [-0.36, 0.5 + 0.05 * Math.sin(t * 5), 0.72], r: [0.36, 0.5 + 0.05 * Math.cos(t * 5), 0.72], legs: 'sit' }), 12);
  {
    const bowl = new Kit().lathe([0, 0.02, 0.1], [[0, 0], [0.2, 0], [0.36, 0.2], [0.38, 0.26], [0, 0.22]], '#fff0cf').build();
    kid.grip.add(bowl);
  }

  // The six roles.
  const castLooks: PersonLook[] = [
    GANESH,
    { shirt: '#f0a02c', vest: '#1f7a4a', hairStyle: 'bun', bindi: true, trim: '#c9501f', pants: '#7a3a5a', skin: '#cf8659' },
    { shirt: '#fff0cf', apron: C.tomato, hat: 'cap', hatColor: '#27407e', trim: '#f2c98c', moustache: true, skin: '#c97f52' },
    { shirt: '#2f86cf', hat: 'beanie', hatColor: '#ff7a3c', trim: '#bfe6ff', pants: '#274a78', skin: '#dc9a6c' },
    { shirt: '#c99a4a', hat: 'cap', hatColor: '#3f7a45', trim: '#8a6428', moustache: true, pants: '#5a4a35', skin: '#b9703f' },
    { shirt: '#7a55cf', hat: 'headset', hatColor: '#ffb12b', trim: '#c9b2ff', pants: '#2f2a55', skin: '#d48c5e' },
  ];
  const castPose: Pose[] = [
    CARRY,
    { l: [-0.26, 0.5, 0.72], r: [0.34, 0.66, 0.74], nod: 0.08 },
    { l: [-0.7, 0.16, 0.36], r: [0.62, 0.3, 0.62] },
    { l: [-0.6, 0.1, 0.3], r: [0.55, 0.92, 0.75] },
    { l: [-0.42, 0.6, 0.78], r: [0.42, 0.6, 0.78] },
    { l: [-0.3, 0.52, 0.74], r: [0.3, 0.52, 0.74], nod: 0.1 },
  ];
  const cast = castLooks.map((look, i) => {
    const p = new Person(look, 20 + i);
    p.pose = () => castPose[i];
    scene.add(p.root);
    const k = new Kit();
    if (i === 1) k.box([0, 0.16, 0.12], [0.8, 1.0, 0.07], C.woodDark, { r: [-0.4, 0, 0], round: 0.03 }).box([0, 0.17, 0.17], [0.68, 0.82, 0.05], '#fff6e4', { r: [-0.4, 0, 0], round: 0.02 });
    if (i === 4) k.torus([0, 0, 0.06], 0.46, 0.07, '#3a2f45', { r: [-0.4, 0, 0] }).ball([0, 0, 0.06], [0.15, 0.15, 0.08], '#3a2f45').rod([-0.42, 0, 0.06], [0.42, 0, 0.06], 0.05, '#3a2f45');
    if (i === 5) k.box([0, 0.2, 0.1], [1.15, 0.8, 0.07], '#241a35', { r: [-0.5, 0, 0], round: 0.03 }).box([0, 0.22, 0.14], [1.0, 0.66, 0.05], '#7fe0c8', { r: [-0.5, 0, 0], round: 0.02, glow: true });
    if (i === 0) withCrate(p, 'tomato', 88);
    else if (i === 1 || i === 4 || i === 5) p.grip.add(k.build());
    if (i === 3) {
      const th = new Kit().rod([0.55, 0.95, 0.85], [0.55, 1.75, 0.85], 0.1, '#ffffff').ball([0.55, 0.95, 0.85], 0.17, C.tomato, { seg: 12 }).rod([0.55, 0.95, 0.96], [0.55, 1.45, 0.96], 0.04, C.tomato).build();
      p.torso.add(th);
    }
    if (i === 2) {
      const b = new Kit();
      P.produce(b, [0.62, 0.52, 0.66], 0.22, 'tomato');
      p.torso.add(b.build());
    }
    return p;
  });

  const pip = new Pip();
  scene.add(pip.root);

  /* ---- birds ---- */
  const birds = Array.from({ length: 6 }, (_, i) => {
    const g = new THREE.Group();
    const wings = [-1, 1].map((j) => {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.26).translate(j * 0.45, 0, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3a2650', side: THREE.DoubleSide, fog: true }));
      g.add(w);
      return w;
    });
    scene.add(g);
    return { g, wings, o: i };
  });

  /* ------------------------------------------------------------------ painting */

  let choice = 0;
  const paintBoards = () => {
    const draw = (art: typeof boards[number], bg: string, fg: string, big: string, small: string, up: boolean) =>
      art.paint((c, w, h) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, w, h);
        c.save();
        c.globalAlpha = 0.16;
        c.fillStyle = '#ffffff';
        for (let i = 0; i < 24; i += 2) {
          c.beginPath();
          c.moveTo(w / 2, h * 1.05);
          c.arc(w / 2, h * 1.05, w, (i / 24) * Math.PI + Math.PI, ((i + 1) / 24) * Math.PI + Math.PI);
          c.fill();
        }
        c.restore();
        c.fillStyle = C.tomato;
        c.beginPath();
        c.ellipse(w / 2, 100, 62, 56, 0, 0, 7);
        c.fill();
        c.fillStyle = '#3f8f3a';
        for (let i = -2; i <= 2; i += 1) {
          c.beginPath();
          c.ellipse(w / 2 + i * 15, 52, 8, 20, i * 0.5, 0, 7);
          c.fill();
        }
        c.fillStyle = fg;
        c.textAlign = 'center';
        c.font = '400 168px "Yatra One", Mukta, sans-serif';
        if (big) c.fillText(big, w / 2, 320);
        else {
          // No price feed: the arrow still tells the story.
          c.beginPath();
          const y = up ? 210 : 330;
          const d = up ? 1 : -1;
          c.moveTo(w / 2, y);
          c.lineTo(w / 2 + 80, y + 90 * d);
          c.lineTo(w / 2 - 80, y + 90 * d);
          c.fill();
        }
        c.font = '700 52px Mukta, sans-serif';
        c.fillText(small, w / 2, 418, w * 0.9);
      });
    draw(boards[0], '#f7d27a', '#7c1f12', copy.low, copy.lowNote, false);
    draw(boards[1], '#155734', '#fff0cf', copy.high, copy.highNote, true);
  };

  const paintPhone = () =>
    screen.paint((c, w, h) => {
      roundRect(c, 0, 0, w, h, 54);
      c.clip();
      c.fillStyle = '#fff6e4';
      c.fillRect(0, 0, w, h);
      c.fillStyle = C.brand;
      c.fillRect(0, 0, w, 150);
      c.fillStyle = '#fff0cf';
      c.font = '400 56px "Yatra One", sans-serif';
      c.textAlign = 'left';
      c.fillText('ShelfZero', 40, 102);
      // Freshness dial.
      const cx = w / 2;
      const cy = 340;
      c.lineWidth = 34;
      c.lineCap = 'round';
      c.strokeStyle = '#f0dcb4';
      c.beginPath();
      c.arc(cx, cy, 118, Math.PI * 0.8, Math.PI * 2.2);
      c.stroke();
      c.strokeStyle = '#4ea23c';
      c.beginPath();
      c.arc(cx, cy, 118, Math.PI * 0.8, Math.PI * 1.75);
      c.stroke();
      c.fillStyle = C.tomato;
      c.beginPath();
      c.ellipse(cx, cy + 4, 66, 59, 0, 0, 7);
      c.fill();
      c.fillStyle = '#3f8f3a';
      for (let i = -2; i <= 2; i += 1) {
        c.beginPath();
        c.ellipse(cx + i * 15, cy - 50, 8, 19, i * 0.5, 0, 7);
        c.fill();
      }
      c.fillStyle = C.ink;
      c.textAlign = 'center';
      c.font = '700 40px Mukta, sans-serif';
      c.fillText(copy.fresh, cx, 508, w * 0.8);
      // The three moves.
      const cols = [C.tomato, '#2b7fc4', '#f5861f'];
      copy.choices.forEach((label, i) => {
        const on = i === choice;
        const y = 570 + i * 158;
        c.fillStyle = on ? cols[i] : '#f6e4c0';
        roundRect(c, on ? 28 : 44, y, on ? w - 56 : w - 88, 136, 34);
        c.fill();
        c.fillStyle = on ? '#ffffff' : C.ink;
        c.textAlign = 'left';
        c.font = '400 66px "Yatra One", Mukta, sans-serif';
        c.fillText(label, 150, y + 90, w - 240);
        c.beginPath();
        c.arc(96, y + 68, 24, 0, 7);
        c.lineWidth = 7;
        c.strokeStyle = on ? '#ffffff' : '#cdb383';
        c.stroke();
        if (on) {
          c.beginPath();
          c.arc(96, y + 68, 13, 0, 7);
          c.fill();
        }
      });
    });

  const repaint = () => {
    paintBoards();
    paintPhone();
    signs.forEach((s) => s.repaint());
  };
  repaint();

  /* ------------------------------------------------------------------ state */

  let target = 0;
  let now = 0;
  let holds: number[] = Array(BEATS).fill(0.5);
  let time = 0;
  let aspect = 1;
  // How many scene pixels this device can draw at 60 fps. Measured in warm().
  let budget = opts.small ? 0.9e6 : 1.5e6;
  let W = 1;
  let H = 1;
  let active = true;
  let raf = 0;
  let last = 0;
  let flash = 0;
  let nextFlash = 2;
  let first = true;
  let tick = 1;
  let warming = false;
  let timing = false;
  let gone = false;
  let dirty = true;
  let ganeshX = 0;
  let truckX = 64;
  let roleX = 412;
  let roomX = 192;
  let rescueX = 321;
  const px = { x: 0, y: 0, tx: 0, ty: 0 };
  const anchors = { pip: { x: 0, y: 0, on: false }, ganesh: { x: 0, y: 0, on: false } };
  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const v = new THREE.Vector3();
  const look = new THREE.Vector3();
  const pipGoal = new THREE.Vector3(...PIP_AT[0]);
  const mtx = new THREE.Matrix4();

  const world: StoryWorld = {
    anchors,
    onFrame: null,
    setTime(t, h) {
      target = Math.max(0, Math.min(BEATS - 0.001, t));
      holds = h;
      dirty = true;
    },
    setCopy(c) {
      copy = c;
      repaint();
      dirty = true;
    },
    setPointer(x, y) {
      px.tx = x;
      px.ty = y;
    },
    setActive(on) {
      if (on === active && raf) return;
      active = on;
      if (on) {
        last = performance.now();
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      } else {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    resize,
    tap(x, y) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      const hit = ray.intersectObject(pip.hit, false).length > 0;
      if (hit) pip.flip();
      return hit;
    },
    talk(who) {
      pip.talk = who === 'pip' ? 1 : 0;
      ganesh.talk = who === 'ganesh' ? 1 : 0;
    },
    draw: step,
    snap() {
      now = target;
      first = true;
    },
    async warm() {
      const keep = target;
      warming = true;
      for (let i = 0; i < BEATS && !gone; i += 1) {
        // Middle of the scene, then mid-flight to the next one.
        [0.3, 0.8].forEach((u) => {
          target = Math.min(BEATS - 0.001, i + u);
          now = target;
          first = true;
          step(0.016);
        });
        await new Promise((r) => setTimeout(r, 0));
      }
      if (!gone) calibrate();
      warming = false;
      target = keep;
      now = keep;
      first = true;
    },
    pixels: () => film.pixels,
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat) => {
          (mat as THREE.MeshToonMaterial).map?.dispose();
          mat.dispose();
        });
      });
      film.dispose();
      renderer.dispose();
    },
  };

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    W = w;
    H = h;
    // The picture goes out at the screen's own resolution, up to 4K.
    const dpr = Math.min(window.devicePixelRatio || 1, opts.small ? 2 : 4);
    const fit = dpr * Math.min(1, Math.sqrt(UHD / (w * h * dpr * dpr)));
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(w * fit), Math.round(h * fit), false);
    sizeScene(budget);
    aspect = w / h;
    camera.aspect = aspect;
    dirty = true;
  }

  /** Scene resolution: as many pixels as allowed, up to 4K or twice the screen's own resolution. */
  function sizeScene(pixels: number) {
    const cw = renderer.domElement.width;
    const ch = renderer.domElement.height;
    const k = Math.min(opts.small ? 1 : 2, Math.sqrt(Math.min(pixels, UHD) / (cw * ch)));
    film.setSize(Math.max(2, Math.round(cw * k)), Math.max(2, Math.round(ch * k)));
    dirty = true;
  }

  /** Time real frames at two resolutions and work out the largest one that still fits in 60 fps. */
  function calibrate() {
    const gl = renderer.getContext();
    const one = new Uint8Array(4);
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); // Waits for the GPU.
    const cost = (pixels: number) => {
      sizeScene(pixels);
      step(0.016);
      step(0.016);
      sync();
      const t0 = performance.now();
      for (let i = 0; i < 8; i += 1) step(0.016);
      sync();
      return (performance.now() - t0) / 8;
    };
    const full = renderer.domElement.width * renderer.domElement.height;
    const lo = Math.min(0.7e6, full * 0.5);
    const hi = Math.min(2.2e6, full);
    let best = UHD;
    timing = true;
    // The two heaviest scenes: the tomato field and the line-up.
    [0.3, 8.3].forEach((at) => {
      target = at;
      now = at;
      first = true;
      const a = cost(lo);
      if (a > FRAME_MS) {
        best = Math.min(best, lo);
        return;
      }
      const perPixel = Math.max(1e-7, (cost(hi) - a) / (hi - lo));
      best = Math.min(best, lo + (FRAME_MS - a) / perPixel);
    });
    timing = false;
    budget = best;
    if (budget > 6e6) {
      // Plenty of power to spare: crisper shadows too.
      sun.shadow.mapSize.setScalar(3072);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sizeScene(budget);
  }

  // Frame-time governor: lower the scene resolution if the device cannot keep up.
  // It acts only when a good share of recent frames is late; one hiccup says nothing about the scene.
  let seen = 0;
  let late = 0;
  function loop(ts: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000));
    const raw = ts - last;
    last = ts;
    if (opts.reduced && !dirty) return;
    step(dt);
    if (raw > 250) return; // Tab switch or page load, not a slow scene.
    seen += 1;
    if (raw > 21) late += 1;
    if (seen < 90) return;
    if (late > 18 && budget > 0.5e6) {
      // Start from what is really being drawn, so every step down has an effect.
      budget = Math.min(budget, film.pixels) * 0.8;
      sizeScene(budget);
    }
    seen = 0;
    late = 0;
  }

  /* ------------------------------------------------------------------ one frame */

  function step(dt: number) {
    dirty = false;
    if (!opts.reduced) time += dt;
    const t = time;
    shared.uTime.value = t;

    // Long jumps (menu links) cut close to the destination instead of racing through every scene.
    if (Math.abs(target - now) > 1.4) now = target - Math.sign(target - now) * 0.5;
    now = opts.reduced ? target : now + (target - now) * damp(10, dt);
    const beat = Math.min(BEATS - 1, Math.floor(now));
    const u = now - beat;
    const hold = holds[beat] ?? 0.5;
    const inHold = clamp01(u / hold);
    const e = beat < BEATS - 1 ? ease((u - hold) / Math.max(0.001, 1 - hold)) : 0;
    const next = Math.min(BEATS - 1, beat + 1);
    const here = e < 0.5 ? beat : next;
    const at = (i: number) => (i === beat ? inHold : i < beat ? 1 : 0);

    px.x = lerp(px.x, px.tx, damp(4, dt));
    px.y = lerp(px.y, px.ty, damp(4, dt));

    /* scroll-stepped choices */
    const pick = Math.min(2, Math.floor(at(3) * 2.999));
    if (pick !== choice) {
      choice = pick;
      paintPhone();
    }
    const room = Math.min(2, Math.floor(at(4) * 2.999));
    const tier = Math.min(3, Math.floor(at(6) * 3.999));
    const role = Math.min(5, Math.floor(at(8) * 5.999));
    const quick = first || opts.reduced ? 1 : damp(4.5, dt);
    roomX = lerp(roomX, 192 + (room - 1) * 5.6, quick);
    rescueX = lerp(rescueX, 317.9 + tier * 2.75, quick);
    roleX = lerp(roleX, 412 + (role - 2.5) * ROLE_GAP, quick);

    /* camera */
    const [a0, b0] = SHOTS[beat];
    const a1 = SHOTS[next][0];
    const mixShot = (f: (s: Shot) => number) => lerp(lerp(f(a0), f(b0), inHold), f(a1), e);
    const narrow = clamp01((1.25 - aspect) / 0.75);
    const focusX = (i: number, x: number) => (i === 4 ? roomX : i === 8 ? roleX : i === 6 ? lerp(x, rescueX, narrow * 0.8) : x);
    const arc = Math.sin(e * Math.PI);
    const travel = Math.min(1, Math.abs(X[next] - X[beat]) / 50);
    const tx = lerp(focusX(beat, lerp(a0.at[0], b0.at[0], inHold)), focusX(next, a1.at[0]), e);
    const ty = mixShot((s) => s.at[1]);
    const tz = mixShot((s) => s.at[2]);
    const dist = (mixShot((s) => s.dist) + arc * 13 * travel) * lerp(1, 1.72, narrow);
    const yaw = mixShot((s) => s.yaw) * lerp(1, 0.6, narrow) - px.x * 0.07 + arc * 0.22 * travel;
    const pitch = mixShot((s) => s.pitch) + px.y * 0.025 + arc * 0.1 * travel;
    look.set(tx, ty, tz);
    camera.position.set(tx + Math.sin(yaw) * Math.cos(pitch) * dist, Math.max(0.8, ty + Math.sin(pitch) * dist), tz + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(look);
    const sx = mixShot((s) => s.sx) * (1 - narrow);
    const sy = narrow * 0.2;
    camera.setViewOffset(W, H, -sx * W, -sy * H, W, H);
    camera.updateMatrixWorld();

    /* sky and light */
    const A = SKIES[beat];
    const B = SKIES[next];
    const mixC = (f: (s: Sky) => string, out: THREE.Color) => out.copy(cA.set(f(A))).lerp(cB.set(f(B)), e);
    mixC((s) => s.top, skyU.top.value);
    mixC((s) => s.mid, skyU.mid.value);
    mixC((s) => s.low, skyU.low.value);
    mixC((s) => s.sun, skyU.sunCol.value);
    sun.color.copy(skyU.sunCol.value);
    mixC((s) => s.hemi, hemi.color);
    mixC((s) => s.ground, hemi.groundColor);
    mixC((s) => s.rim, shared.uRim.value);
    const mixN = (f: (s: Sky) => number) => lerp(f(A), f(B), e);
    sun.intensity = mixN((s) => s.sunI);
    hemi.intensity = mixN((s) => s.hemiI);
    skyU.stars.value = mixN((s) => s.stars);
    skyU.disc.value = mixN((s) => s.disc);
    skyU.time.value = t;
    const az = mixN((s) => s.az);
    const el = mixN((s) => s.el);
    // Key light comes over the viewer's shoulder; the visible sun disc sits low behind the hills.
    v.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    sun.target.position.set(Math.round(tx * 4) / 4, 0, 0);
    sun.position.copy(sun.target.position).addScaledVector(v, 55);
    skyU.sunDir.value.set(Math.sin(az) * 0.34, lerp(0.1, 0.26, clamp01((el - 0.5) * 2)), -1).normalize();
    sky.position.copy(camera.position);
    fog.color.copy(skyU.low.value).lerp(skyU.mid.value, 0.18);
    fog.near = dist + 22;
    fog.far = dist + 150;

    /* visibility */
    sets.forEach((s) => {
      s.g.visible = Math.abs(s.x - tx) < (s.x === 398 ? 80 : 58);
    });
    people.forEach((q) => {
      q.p.root.visible = Math.abs(q.x - tx) < 34;
    });

    /* truck */
    let goalTruck = 64;
    let speed = 0;
    if (now < 2 + (holds[2] ?? 0.5)) goalTruck = 64 + Math.sin(t * 0.5) * 0.12;
    else if (now < 3) goalTruck = 64 + e * 16;
    else if (beat < 5) goalTruck = 255;
    else if (beat === 5) goalTruck = lerp(255, 321, e);
    else if (beat === 6) goalTruck = lerp(321, 393, e);
    else goalTruck = 393;
    speed = first ? 0 : goalTruck - truckX;
    if (Math.abs(speed) > 30) speed = 0;
    truckX = goalTruck;
    const rolling = Math.min(1, Math.abs(speed) * 4);
    const jiggle = beat === 2 ? 0.035 : 0.02 + rolling * 0.05;
    truck.root.position.set(truckX, 0.06 + Math.abs(Math.sin(t * 13)) * jiggle, -4);
    truck.root.rotation.z = Math.sin(t * 9) * 0.002 + rolling * 0.008 * Math.sin(t * 11);
    truck.wheels.forEach((w) => (w.rotation.z -= speed / 0.68));
    truck.root.visible = Math.abs(truckX - tx) < 40;
    const doorOpen = beat === 5 ? 1 - ease(clamp01((u - hold * 0.94) / (0.07 + hold * 0.1))) : beat === 4 ? 1 : 0;
    truck.door!.rotation.x = -doorOpen * 1.75;
    const fault = beat === 6 ? 1 - clamp01(e * 3) : beat === 5 ? clamp01(e * 3 - 2) : 0;
    warn.visible = fault > 0.1 && Math.sin(t * 7) > -0.2;
    alarm.position.set(truckX + 2.5, 6.2, -2.5);
    alarm.visible = fault > 0.01;
    alarm.intensity = fault * (Math.sin(t * 7) > -0.2 ? 55 : 8);
    smoke.forEach((m, i) => {
      const f = (t * 0.28 + i / 7) % 1;
      m.visible = fault > 0.05;
      m.position.set(2.5 - f * 1.8 + Math.sin(i * 2) * 0.3, 5.5 + f * 3.4, Math.sin(i * 3) * 0.5);
      m.scale.setScalar(0.5 + f * 1.7);
      (m.material as THREE.MeshBasicMaterial).opacity = fault * 0.42 * Math.sin(f * Math.PI);
    });
    traffic.forEach((q, i) => {
      q.v.root.position.x = q.x + Math.sin(t * 0.4 + i) * 0.14;
      q.v.root.position.y = 0.06 + Math.abs(Math.sin(t * 15 + i)) * 0.018;
      q.v.root.visible = Math.abs(q.x - tx) < 40;
    });
    boardObjs.forEach((b, i) => {
      const s = 0.9 + 0.1 * (beat === 2 ? pop(inHold * 4 - i * 0.6) : 1);
      b.scale.setScalar(Math.max(0.01, s));
    });

    /* phone and tokens */
    const rise = beat > 3 ? 1 : beat === 3 ? 1 : pop(clamp01(e * 1.6 - 0.6));
    phone.position.y = lerp(-3.6, 4.45, rise) + Math.sin(t * 1.5) * 0.07;
    phone.rotation.y = -0.2 + px.x * 0.12;
    tokens.forEach((g, i) => {
      const top = g.getObjectByName('top')!;
      const on = i === choice;
      const s = lerp(g.userData.s ?? 0.8, on ? 1.32 : 0.8, quick);
      g.userData.s = s;
      top.scale.setScalar(s);
      top.position.y = 0.95 + (on ? 0.25 + Math.sin(t * 3) * 0.1 : 0) + (s - 0.8) * 0.3;
      top.rotation.y = on ? Math.sin(t * 1.6) * 0.7 : -0.2;
    });

    /* cool hub */
    hub.fans.forEach((f) => (f.rotation.z += dt * 9));
    hub.rooms.forEach((r, i) => {
      (r.lamp.material as THREE.MeshBasicMaterial).color.set(['#ffd28a', '#ffe0f2', '#d7f6ff'][i]).multiplyScalar(i === room ? 1.7 : 0.7);
    });
    snow.position.y = -((t * 0.5) % 4.6) + 0.4;

    /* storm */
    const wet = beat === 6 ? 1 - clamp01(e * 2) : beat === 5 ? clamp01(e * 2 - 1) : 0;
    rain.visible = wet > 0.02 && !opts.reduced;
    (rain.material as THREE.LineBasicMaterial).opacity = wet * 0.45;
    rain.position.set(tx, -((t * 30) % 24) - 1, 2);
    nextFlash -= dt;
    if (nextFlash < 0) {
      nextFlash = 4.5 + Math.random() * 5;
      if (wet > 0.6 && !opts.reduced) flash = 1;
    }
    flash = Math.max(0, flash - dt * 2.8);
    rescue.forEach((g, i) => {
      const on = i === tier;
      const s = lerp(g.userData.s ?? 0.6, on ? 0.86 : 0.6, quick);
      g.userData.s = s;
      g.scale.setScalar(s * (beat >= 6 ? 1 : pop(clamp01(e * 2 - 1 - i * 0.08))) + 0.001);
      g.rotation.y = on ? Math.sin(t * 1.4) * 0.12 : 0;
      g.position.y = on ? Math.abs(Math.sin(t * 3)) * 0.1 : 0;
    });
    const gx = rescue[tier].position.x;
    for (let i = 0; i < 16; i += 1) {
      const f = ((i + t * 3) % 16) / 16;
      const y = 1.2 + Math.sin(f * Math.PI) * 2.4;
      mtx.makeScale(1, 1, 1).setPosition(lerp(2.2, gx, f), y, lerp(-2.2, 3.4, f));
      path.setMatrixAt(i, mtx);
    }
    path.instanceMatrix.needsUpdate = true;
    path.visible = beat === 6 && e < 0.3;

    /* market and home */
    qr.rotation.y = Math.sin(t * 0.9) * 0.28;
    qr.position.y = 5.45 + Math.sin(t * 1.6) * 0.12;
    const homely = beat === 9 ? 1 : beat === 8 ? e : 0;
    fire.visible = homely > 0.01;
    fire.intensity = homely * (38 + 7 * Math.sin(t * 11) + 5 * Math.sin(t * 17.3));
    hearth.flames.forEach((f, i) => {
      f.scale.set(1 + 0.12 * Math.sin(t * 9 + i), 0.85 + 0.35 * Math.abs(Math.sin(t * 6.3 + i * 1.7)), 1);
      f.rotation.z = Math.sin(t * 7 + i * 2) * 0.12;
    });
    hearth.steam.forEach((m, i) => {
      const f = (t * 0.22 + i / 6) % 1;
      m.position.set(Math.sin(f * 5 + i) * 0.35, 2.1 + f * 2.8, 0);
      m.scale.setScalar(0.6 + f * 1.6);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.2 * Math.sin(f * Math.PI);
    });
    flies.position.y = -2 + Math.sin(t * 0.5) * 0.6;
    flies.position.x = Math.sin(t * 0.23) * 1.6;
    (flies.material as THREE.PointsMaterial).opacity = 0.55 + 0.4 * Math.sin(t * 2.1);
    clouds.forEach((c, i) => (c.position.x = Math.sin(t * 0.02 + i) * 8));
    birds.forEach(({ g, wings, o }) => {
      const f = ((t * 0.018 + o * 0.013) % 1) * 90 - 45;
      g.position.set(tx + f + (o % 3) * 1.6, 13 + (o % 3) * 1.1 + Math.sin(t + o), -34 - o);
      g.visible = here < 6;
      wings.forEach((w, j) => (w.rotation.z = (j ? 1 : -1) * (0.25 + Math.sin(t * 8 + o) * 0.5)));
    });

    /* Ganesh */
    const g = ganesh.root;
    const prevX = ganeshX;
    let pose: (tt: number) => Pose = () => REST;
    let ry = 0;
    held.visible = false;
    handset.visible = false;
    ladle.visible = false;
    g.visible = true;
    const place = (x: number, y: number, z: number) => g.position.set(x, y, z);
    if (here === 0) {
      place(0.9, 0, 0);
      ry = -0.12;
      pose = wave;
    } else if (here === 1) {
      place(0.9, 0, 0);
      ry = -0.2;
      pose = () => CARRY;
      held.visible = true;
      held.scale.setScalar(Math.max(0.01, pop(beat === 1 ? inHold * 5 + 0.4 : (e - 0.5) * 2)));
    } else if (here === 2 || (beat === 5 && e > 0.02) || here === 6) {
      // At the wheel.
      place(truckX + truck.seat[0], truck.seat[1] + truck.root.position.y, -4 + truck.seat[2]);
      ry = Math.PI / 2 - 0.5;
      pose = () => ({ l: [-0.36, 0.5, 0.75], r: [0.36, 0.5, 0.75], legs: 'sit' });
    } else if (here === 3) {
      place(126.5, 0, 2);
      ry = 0.35;
      pose = () => PHONE;
      handset.visible = true;
    } else if (here === 4) {
      const goal = roomX + 3.4;
      place(goal, 0.42, 5.4);
      const moving = Math.abs(goal - prevX) / Math.max(dt, 0.001);
      const walking = moving > 0.8 && moving < 60;
      ry = walking ? Math.sign(goal - prevX) * 1.2 : -0.55;
      pose = walking ? () => ({ ...REST, legs: 'walk' }) : () => ({ l: [-0.95, 1.1, 0.6], r: [0.6, 0.1, 0.3] });
    } else if (here === 5) {
      place(259.6, 0, 2.2);
      ry = -0.55;
      pose = (tt) => ({ l: [-1.0, 1.35 + 0.08 * Math.sin(tt * 4), 0.4], r: [0.6, 0.1, 0.25] });
    } else if (here === 7) {
      place(383, 0, 1.7);
      ry = 0.5;
      pose = () => ({ l: [-0.6, 0.06, 0.25], r: [0.4, 0.74, 0.85] });
    } else if (here === 8) {
      g.visible = false; // He is already standing in the line-up.
    } else {
      place(468.8, 0.02, 0.15);
      ry = 0.8;
      ladle.visible = true;
      pose = (tt) => ({ l: [-0.5, 0.2, 0.6], r: [0.5 + 0.1 * Math.cos(tt * 2), 0.78, 0.95 + 0.1 * Math.sin(tt * 2)], legs: 'sit' });
    }
    ganeshX = g.position.x;
    const turn = g.rotation.y + Math.atan2(Math.sin(ry - g.rotation.y), Math.cos(ry - g.rotation.y)) * (first || opts.reduced ? 1 : damp(8, dt));
    g.rotation.y = turn;
    ganesh.pose = pose;
    ganesh.worry = lerp(ganesh.worry, here === 2 ? 0.9 : here === 6 ? 0.8 : 0, damp(5, dt));
    v.copy(pip.root.position).sub(g.position);
    const toPip = Math.atan2(v.x, v.z) - g.rotation.y;
    ganesh.lookX = THREE.MathUtils.clamp(Math.atan2(Math.sin(toPip), Math.cos(toPip)), -0.55, 0.55) * 0.55 + px.x * 0.25;
    ganesh.lookY = px.y * 0.14 + (here === 2 ? 0.1 : 0);
    if (g.visible) ganesh.update(t, opts.reduced ? 1 : dt);

    people.forEach((q) => {
      if (!q.p.root.visible) return;
      q.p.lookX = px.x * 0.2 + (q.p === kid ? -0.1 : 0);
      q.p.update(t, opts.reduced ? 1 : dt);
    });

    cast.forEach((p, i) => {
      const vis = Math.abs(412 - tx) < 34;
      p.root.visible = vis;
      if (!vis) return;
      const on = i === role ? 1 : 0;
      const k = lerp(p.root.userData.k ?? 0, on, quick);
      p.root.userData.k = k;
      const hop = k > 0.02 && k < 0.98 && on ? Math.sin(k * Math.PI) * 0.8 : 0;
      p.root.position.set(412 + (i - 2.5) * ROLE_GAP, hop, 2.2 + k * 1.5);
      p.root.rotation.y = lerp((role - i) * 0.12, -0.1, k);
      p.root.scale.setScalar(lerp(0.92, 1.06, k));
      p.lookX = lerp((role - i) * 0.14, px.x * 0.4, k);
      p.lookY = px.y * 0.12;
      p.update(t, opts.reduced ? 1 : dt);
    });

    /* Pip leads the camera from scene to scene */
    const pa = PIP_AT[beat];
    const pb = PIP_AT[next];
    const pipX = (i: number, x: number) => (i === 4 ? roomX - 1.5 : i === 8 ? roleX - 1.7 : i === 3 ? 125.1 : x);
    pipGoal.set(lerp(pipX(beat, pa[0]), pipX(next, pb[0]), e), lerp(pa[1], pb[1], e) + arc * 2.4 * travel, lerp(pa[2], pb[2], e) + arc * 3 * travel);
    pipGoal.x = lerp(pipGoal.x, tx, narrow ** 4 * 0.3);
    // On phones the rescue list is tall: bring Pip down in front of the truck so his bubble clears it.
    const low = narrow ** 4 * ((beat === 6 ? 1 - e : 0) + (next === 6 && beat !== 6 ? e : 0));
    pipGoal.y -= low * 2.6;
    pipGoal.z += low * 5;
    if (beat === 0 && e < 0.5) pipGoal.y += Math.sin(t * 0.9) * 0.16;
    if (first || opts.reduced) pip.root.position.copy(pipGoal);
    else pip.root.position.lerp(pipGoal, damp(9, dt));
    pip.root.scale.setScalar(lerp(PIP_SIZE[beat], PIP_SIZE[next], e));
    pip.heat = lerp(pip.heat, here === 2 ? 0.95 : here === 6 ? 0.45 : 0, damp(3, dt));
    pip.cold = lerp(pip.cold, here === 4 && room === 2 ? 1 : 0, damp(4, dt));
    pip.lookX = (here === 0 ? 0.2 : 0.28) + px.x * 0.5;
    pip.lookY = px.y * 0.3;
    pip.update(t, opts.reduced ? 0.016 : dt);

    /* speech anchors */
    pip.root.getWorldPosition(v);
    v.y += 1.35 * pip.root.scale.y;
    project(v, anchors.pip);
    ganesh.head.getWorldPosition(v);
    v.y += 1.55;
    project(v, anchors.ganesh);
    anchors.ganesh.on = anchors.ganesh.on && g.visible;

    const fu = film.final.uniforms;
    fu.focus.value = dist;
    fu.time.value = t;
    fu.flash.value = flash * flash * 0.5;
    fu.veil.value.copy(cA.set(`rgb(${VEILS[beat]})`)).lerp(cB.set(`rgb(${VEILS[next]})`), e).convertLinearToSRGB();
    fu.veilAmt.value = lerp(beat === 0 ? 0.56 : 0.84, 0.84, e);
    fu.veilDown.value = W <= 900 ? 1 : 0;
    // Shadows refresh every other frame: invisible to the eye, a big saving for the GPU.
    tick += 1;
    if (tick % 2 === 0 || opts.reduced || (warming && !timing)) renderer.shadowMap.needsUpdate = true;
    film.render(scene, camera);
    first = false;
    if (!warming) world.onFrame?.();
  }

  function project(p: THREE.Vector3, out: Anchor) {
    p.project(camera);
    out.x = (p.x * 0.5 + 0.5) * W;
    out.y = (-p.y * 0.5 + 0.5) * H;
    out.on = p.z < 1 && out.x > -40 && out.x < W + 40;
  }

  resize();
  return world;
}

let dotTex: THREE.CanvasTexture | null = null;
function dot(): THREE.CanvasTexture {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}
