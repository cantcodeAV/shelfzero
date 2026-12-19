import * as THREE from 'three';

/** One small film-look pipeline: background defocus, bloom, grade, vignette and grain. */

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BLUR = /* glsl */ `
varying vec2 vUv; uniform sampler2D tex; uniform vec2 dir;
void main() {
  vec3 c = texture2D(tex, vUv).rgb * 0.227;
  c += (texture2D(tex, vUv + dir * 1.385).rgb + texture2D(tex, vUv - dir * 1.385).rgb) * 0.316;
  c += (texture2D(tex, vUv + dir * 3.231).rgb + texture2D(tex, vUv - dir * 3.231).rgb) * 0.0703;
  gl_FragColor = vec4(min(c, vec3(4.0)), 1.0);
}`;

const FINAL = /* glsl */ `
#include <packing>
varying vec2 vUv;
uniform sampler2D tex, soft, wide, depthTex;
uniform vec3 veil; uniform float veilAmt, veilDown;
uniform vec2 texel;
uniform float near, far, focus, time, blurAmt, flash;
void main() {
  vec3 col = texture2D(tex, vUv).rgb;
  // Sharpen, held inside the range of the neighbours so edges never ring.
  vec3 n1 = texture2D(tex, vUv + vec2(texel.x, 0.0)).rgb;
  vec3 n2 = texture2D(tex, vUv - vec2(texel.x, 0.0)).rgb;
  vec3 n3 = texture2D(tex, vUv + vec2(0.0, texel.y)).rgb;
  vec3 n4 = texture2D(tex, vUv - vec2(0.0, texel.y)).rgb;
  vec3 lo = min(col, min(min(n1, n2), min(n3, n4)));
  vec3 hi = max(col, max(max(n1, n2), max(n3, n4)));
  col = clamp(col + (col * 4.0 - n1 - n2 - n3 - n4) * 0.22, lo, hi);
  vec3 s = texture2D(soft, vUv).rgb;
  vec3 w = texture2D(wide, vUv).rgb;
  float d = texture2D(depthTex, vUv).r;
  float z = -perspectiveDepthToViewZ(d, near, far);
  float coc = d > 0.99999 ? 0.0 : smoothstep(focus * 1.25, focus * 2.9, z);
  col = mix(col, s, coc * 0.85 * blurAmt);
  vec3 b = max(w - 0.72, 0.0) + max(s - 0.95, 0.0) * 0.5;
  col += b * 0.55;
  col += flash * vec3(0.5, 0.55, 0.8);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, 1.1);
  vec3 over = max(col - 0.78, 0.0);
  col = min(col, 0.78) + over / (1.0 + over / 0.24);
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * 0.3;
  col = pow(max(col, 0.0), vec3(1.04, 1.03, 1.0));
  col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  // Shade behind the copy: from the left on wide screens, from the top on phones.
  float side = smoothstep(0.0, 1.0, clamp(1.0 - vUv.x / 0.52, 0.0, 1.0) * 1.35);
  float down = smoothstep(0.0, 1.0, clamp((vUv.y - 0.34) / 0.5, 0.0, 1.0));
  col = mix(col, veil, mix(side, down, veilDown) * veilAmt);
  float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - 0.5) * 0.018;
  gl_FragColor = vec4(col, 1.0);
}`;

export class Film {
  private main: THREE.WebGLRenderTarget;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private c: THREE.WebGLRenderTarget;
  private d: THREE.WebGLRenderTarget;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private scene = new THREE.Scene();
  private blur: THREE.ShaderMaterial;
  readonly final: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, samples: number) {
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples });
    this.main.depthTexture = new THREE.DepthTexture(2, 2, THREE.UnsignedIntType);
    this.a = new THREE.WebGLRenderTarget(2, 2, half);
    this.b = new THREE.WebGLRenderTarget(2, 2, half);
    this.c = new THREE.WebGLRenderTarget(2, 2, half);
    this.d = new THREE.WebGLRenderTarget(2, 2, half);
    const base = { vertexShader: VERT, depthTest: false, depthWrite: false };
    this.blur = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: BLUR,
      uniforms: { tex: { value: null }, dir: { value: new THREE.Vector2() } },
    });
    this.final = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: FINAL,
      uniforms: {
        tex: { value: this.main.texture },
        soft: { value: this.b.texture },
        wide: { value: this.d.texture },
        depthTex: { value: this.main.depthTexture },
        texel: { value: new THREE.Vector2() },
        near: { value: 1 },
        far: { value: 100 },
        focus: { value: 15 },
        time: { value: 0 },
        blurAmt: { value: 1 },
        flash: { value: 0 },
        veil: { value: new THREE.Color() },
        veilAmt: { value: 0.8 },
        veilDown: { value: 0 },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Scene pixels drawn per frame. */
  get pixels() {
    return this.main.width * this.main.height;
  }

  setSize(w: number, h: number) {
    this.main.setSize(w, h);
    this.final.uniforms.texel.value.set(1 / w, 1 / h);
    const q = (n: number) => [Math.max(2, Math.round(w / n)), Math.max(2, Math.round(h / n))] as const;
    this.a.setSize(...q(3));
    this.b.setSize(...q(3));
    this.c.setSize(...q(10));
    this.d.setSize(...q(10));
  }

  private pass(src: THREE.WebGLRenderTarget, dst: THREE.WebGLRenderTarget, x: number, y: number) {
    this.quad.material = this.blur;
    this.blur.uniforms.tex.value = src.texture;
    this.blur.uniforms.dir.value.set(x / dst.width, y / dst.height);
    this.renderer.setRenderTarget(dst);
    this.renderer.render(this.scene, this.cam);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer.setRenderTarget(this.main);
    this.renderer.render(scene, camera);
    this.pass(this.main, this.a, 1, 0);
    this.pass(this.a, this.b, 0, 1);
    this.pass(this.b, this.c, 1.4, 0);
    this.pass(this.c, this.d, 0, 1.4);
    const u = this.final.uniforms;
    u.near.value = camera.near;
    u.far.value = camera.far;
    this.quad.material = this.final;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.cam);
  }

  dispose() {
    [this.main, this.a, this.b, this.c, this.d].forEach((t) => t.dispose());
    this.blur.dispose();
    this.final.dispose();
    this.quad.geometry.dispose();
  }
}
