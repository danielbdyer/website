// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import * as THREE from 'three'
import { createVoiceMeter } from './voiceLevel'

/**
 * The orb is the glass sphere shown for voice and chat. It is one noise-displaced sphere drawn in
 * four passes (the far wall, a warm cloud moving inside, a nearly clear front shell with an
 * iridescent rim, and a soft outer glow), lit by a key light and a warm fill. Its colours are the
 * accent plus two companion colours turned around the hue wheel, so it follows whatever accent is set.
 *
 * This module is loaded on demand because three.js is large. `createOrb` draws on a canvas and
 * returns a handle.
 */

export type OrbMode = 'idle' | 'listening' | 'thinking' | 'speaking'

export interface OrbOptions {
  accent?: string
  mode?: OrbMode
  /** How clear the middle of the glass is, 0 (solid) to 0.95. */
  glass?: number
  /** A soft glow behind the orb, scaled with the level; its colours follow the accent. */
  halo?: HTMLElement | null
  /** Icosahedron subdivisions: 24 for a big orb, 10 for a small one. */
  detail?: number
  /** Draw a few frames and stop, for an orb that does not animate (the launcher). */
  still?: boolean
  /** The audio node to read a voice level from. While it is set, the shape follows the voice instead of its built-in motion. */
  voice?: AnalyserNode | null
}

export interface OrbHandle {
  setMode(mode: OrbMode): void
  setAccent(hex: string): void
  setGlass(value: number): void
  /** Reads the voice level (the microphone, or the speaker) from this node; null returns to the built-in motion. */
  setVoice(source: AnalyserNode | null): void
  destroy(): void
}

/* ————— shaders ————— */

const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`

/** The vertex displacement. One low-frequency noise octave sets the shape, and a faint second octave adds small motion. */
const VERT = /* glsl */ `
uniform float uTime; uniform float uAmp; uniform float uFreq;
varying vec3 vN; varying vec3 vP; varying float vD;
${NOISE}
float disp(vec3 q){
  float a=snoise(q*uFreq+vec3(0.0,uTime*0.3,uTime*0.2));
  float b=snoise(q*uFreq*2.0-vec3(uTime*0.45,0.0,uTime*0.25));
  return a*0.85+b*0.15;
}
void main(){
  vec3 p=normalize(position);
  float d=disp(p); vec3 pos=p*(1.0+uAmp*d);
  vec3 up=abs(p.y)<0.98?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0);
  vec3 tg=normalize(cross(p,up)); vec3 bt=cross(p,tg); float e=0.02;
  vec3 p1=normalize(p+tg*e); vec3 p2=normalize(p+bt*e);
  vec3 q1=p1*(1.0+uAmp*disp(p1)); vec3 q2=p2*(1.0+uAmp*disp(p2));
  vec3 n=normalize(cross(q1-pos,q2-pos));
  vN=normalize(normalMatrix*n);
  vP=normalize(mat3(modelViewMatrix)*pos)*length(pos);
  vD=d;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.0);
}`

/** One fragment shader for three layers, chosen by uLayer: 0 the front shell, 1 the far wall, 2 the cloud inside. */
const FRAG = /* glsl */ `
precision highp float;
varying vec3 vN; varying vec3 vP; varying float vD;
uniform vec3 cA; uniform vec3 cL; uniform vec3 cD; uniform vec3 cW; uniform vec3 cC;
uniform float uLevel; uniform float uLift; uniform float uGlass; uniform float uLayer;
void main(){
  bool front=gl_FrontFacing; vec3 N=normalize(vN); if(!front) N=-N; vec3 V=vec3(0.0,0.0,1.0);
  float ndv=max(dot(N,V),0.0);
  vec3 L1=normalize(vec3(-0.55,0.8,0.65)); vec3 L2=normalize(vec3(0.7,-0.35,0.45));
  float d1=max(dot(N,L1),0.0); float d2=max(dot(N,L2),0.0);
  float s1=pow(max(dot(reflect(-L1,N),V),0.0),42.0); float s2=pow(max(dot(reflect(-L2,N),V),0.0),16.0);
  float ramp=smoothstep(-1.0,0.8,vP.y*0.9+vP.x*0.5);
  vec3 col; float alpha; vec3 add=vec3(0.0);
  if(uLayer>1.5){
    vec3 base=mix(cW,cA,ramp);
    base=mix(base,cC,clamp(vD*0.5+0.3,0.0,1.0)*0.4+uLift*0.3);
    float glow=pow(ndv,2.5);
    col=base*(0.8+0.35*d1+0.15*d2)+cW*glow*(0.35+0.35*uLevel)+cL*glow*0.15;
    alpha=(0.42+0.3*uGlass)*pow(ndv,1.3);
  } else if(uLayer>0.5){
    float fres=pow(1.0-ndv,2.0);
    col=mix(cA,cC,0.5)*(0.75+0.35*d1)+cC*fres*0.6;
    alpha=uGlass*(0.05+0.3*fres);
  } else {
    float fr=pow(1.0-ndv,2.6); float fg=pow(1.0-ndv,2.0); float fb=pow(1.0-ndv,1.4); float edge=pow(1.0-ndv,7.0);
    vec3 rim=cW*fr*0.6+cA*fg*0.7+cC*fb*0.6+vec3(1.0)*edge*0.4;
    vec3 body=mix(cL,cC,0.35);
    float tint=0.45+0.25*(1.0-uGlass);
    col=body*tint*(0.7+0.3*d1)+rim*(0.9+0.7*uLevel)+cL*max(vD,0.0)*0.1;
    float sheen=pow(max(dot(reflect(-L1,N),V),0.0),6.0);
    add=vec3(1.0)*s1*0.5+cL*sheen*0.14+cW*s2*0.28;
    float clear=0.05+(1.0-uGlass)*0.5;
    alpha=mix(clear,0.94,pow(1.0-ndv,1.5));
  }
  gl_FragColor=vec4(col*alpha+add,alpha);
}`

const AURA_FRAG = /* glsl */ `
precision highp float;
varying vec3 vN; varying vec3 vP; varying float vD;
uniform vec3 cA; uniform vec3 cC; uniform float uLevel;
void main(){
  vec3 N=normalize(vN); vec3 V=vec3(0.0,0.0,1.0);
  float fres=pow(1.0-max(dot(N,V),0.0),1.8);
  float a=fres*(0.18+0.5*uLevel);
  gl_FragColor=vec4(mix(cA,cC,0.5)*a,a);
}`

/* ————— motion ————— */

interface ModeSpec {
  amp: number
  freq: number
  scale: number
  speed: number
  /** How much the level (the mic, or the built-in pulse) shows in the shape. */
  react: number
}

const MODES: Record<OrbMode, ModeSpec> = {
  idle: { amp: 0.14, freq: 0.95, scale: 1, speed: 0.28, react: 0.3 },
  listening: { amp: 0.17, freq: 1.1, scale: 1.02, speed: 0.5, react: 1 },
  thinking: { amp: 0.24, freq: 1.45, scale: 0.97, speed: 1.1, react: 0.5 },
  speaking: { amp: 0.16, freq: 1, scale: 1.03, speed: 0.65, react: 1 },
}

/** The level the orb moves to when no voice is set. */
function builtInLevel(mode: OrbMode, t: number): number {
  if (mode === 'idle') return 0.12 + 0.1 * Math.sin(t * 1.25)
  if (mode === 'listening') {
    const e = Math.max(0, Math.sin(t * 2.1)) * (0.55 + 0.45 * Math.sin(t * 9.3 + 1)) * (0.7 + 0.3 * Math.sin(t * 0.7))
    return Math.min(1, e * 1.1)
  }
  if (mode === 'thinking') return 0.35 + 0.15 * Math.sin(t * 4.2)
  return Math.min(1, Math.pow(Math.max(0, Math.sin(t * 4.4)), 2.2) * (0.7 + 0.3 * Math.sin(t * 13)))
}

/* ————— colour ————— */

type Rgb = [number, number, number]

function hexToRgb(hex: string | undefined): Rgb {
  const digits = String(hex ?? '#5b5bd6').trim().replace('#', '')
  const h = digits.length === 3 ? digits[0] + digits[0] + digits[1] + digits[1] + digits[2] + digits[2] : digits
  const parsed = Number.parseInt(h, 16)
  const n = Number.isNaN(parsed) ? 0x5B_5B_D6 : parsed
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
const toLin = (c: number) => (c <= 0.040_45 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const toSrgb = (c: number) => (c <= 0.003_130_8 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)
const clamp01 = (c: number) => Math.max(0, Math.min(1, c))

function rgbToOklab(rgb: Rgb): Rgb {
  const r = toLin(rgb[0]), g = toLin(rgb[1]), b = toLin(rgb[2])
  const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b)
  const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b)
  const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b)
  return [
    0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s,
    1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s,
    0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s,
  ]
}
function oklabToRgb(lab: Rgb): Rgb {
  const l_ = lab[0] + 0.396_337_777_4 * lab[1] + 0.215_803_757_3 * lab[2]
  const m_ = lab[0] - 0.105_561_345_8 * lab[1] - 0.063_854_172_8 * lab[2]
  const s_ = lab[0] - 0.089_484_177_5 * lab[1] - 1.291_485_548 * lab[2]
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3
  return [
    clamp01(toSrgb(clamp01(4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s))),
    clamp01(toSrgb(clamp01(-1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s))),
    clamp01(toSrgb(clamp01(-0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s))),
  ]
}
/** The colour turned `deg` around the hue wheel, `dl` lighter, with chroma scaled by `dc`. */
function turn(rgb: Rgb, deg: number, dl: number, dc: number): Rgb {
  const lab = rgbToOklab(rgb)
  const chroma = Math.max(0.09, Math.hypot(lab[1], lab[2]) * dc)
  const hue = Math.atan2(lab[2], lab[1]) + (deg * Math.PI) / 180
  return oklabToRgb([clamp01(lab[0] + dl), chroma * Math.cos(hue), chroma * Math.sin(hue)])
}

interface Palette { A: Rgb; L: Rgb; D: Rgb; W: Rgb; C: Rgb }

function palette(hex: string | undefined): Palette {
  const A = hexToRgb(hex)
  return {
    A,
    L: mix(A, [1, 1, 1], 0.55),
    D: mix(A, [0.03, 0.02, 0.07], 0.58),
    W: turn(A, 58, 0.08, 1.15), // the warm companion, inside
    C: turn(A, -78, 0.14, 1.05), // the cool companion, at the rim
  }
}
const css = (c: Rgb, alpha: number) => `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)} / ${alpha}%)`

/* ————— the orb ————— */

/** Does nothing. Every method of the handle returned without WebGL uses it. */
function doNothing(): void {
  // Without WebGL there is no orb to change.
}

const NO_ORB: OrbHandle = { setMode: doNothing, setAccent: doNothing, setGlass: doNothing, setVoice: doNothing, destroy: doNothing }

function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer | null {
  try {
    return new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' })
  } catch {
    return null
  }
}

const BLEND = {
  transparent: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const

/** The palette uniforms, shared by every layer. */
function createColorUniforms() {
  return {
    cA: { value: new THREE.Vector3() },
    cL: { value: new THREE.Vector3() },
    cD: { value: new THREE.Vector3() },
    cW: { value: new THREE.Vector3() },
    cC: { value: new THREE.Vector3() },
  }
}

/** The level, lift and glass uniforms, shared by every layer. */
function createSharedUniforms(glass: number | undefined) {
  return {
    uLevel: { value: 0 },
    uLift: { value: 0 },
    uGlass: { value: typeof glass === 'number' ? glass : 0.55 },
  }
}

type ColorUniforms = ReturnType<typeof createColorUniforms>
type SharedUniforms = ReturnType<typeof createSharedUniforms>
type OrbMesh = THREE.Mesh<THREE.IcosahedronGeometry, THREE.ShaderMaterial>

interface OrbMeshes {
  wall: OrbMesh
  cloud: OrbMesh
  shell: OrbMesh
  aura: OrbMesh
}

function layerMaterial(layer: number, side: THREE.Side, colors: ColorUniforms, shared: SharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uAmp: { value: 0 }, uFreq: { value: 1 }, ...colors, ...shared, uLayer: { value: layer } },
    side,
    depthTest: true,
    depthWrite: true,
    ...BLEND,
  })
}

/** The four meshes, added to the scene in drawing order. */
function createMeshes(scene: THREE.Scene, geometry: THREE.IcosahedronGeometry, colors: ColorUniforms, shared: SharedUniforms): OrbMeshes {
  const wall = new THREE.Mesh(geometry, layerMaterial(1, THREE.BackSide, colors, shared))
  const cloud = new THREE.Mesh(geometry, layerMaterial(2, THREE.FrontSide, colors, shared))
  const shell = new THREE.Mesh(geometry, layerMaterial(0, THREE.FrontSide, colors, shared))
  const aura = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: AURA_FRAG,
      uniforms: { uTime: { value: 0 }, uAmp: { value: 0 }, uFreq: { value: 1 }, cA: colors.cA, cC: colors.cC, uLevel: shared.uLevel },
      side: THREE.FrontSide,
      depthTest: false,
      depthWrite: false,
      ...BLEND,
    }),
  )
  wall.renderOrder = 0
  cloud.renderOrder = 1
  shell.renderOrder = 2
  aura.renderOrder = 3
  for (const m of [wall, cloud, shell, aura]) {
    m.rotation.order = 'YXZ'
    m.frustumCulled = false
    scene.add(m)
  }
  return { wall, cloud, shell, aura }
}

interface Pose {
  rx: number
  ry: number
  time: number
  amp: number
  freq: number
  scale: number
}

function poseMeshes({ wall, cloud, shell, aura }: OrbMeshes, pose: Pose, t: number) {
  for (const m of [wall, shell, aura]) {
    m.rotation.set(pose.rx, pose.ry, 0)
    const u = m.material.uniforms
    u.uTime.value = pose.time
    u.uAmp.value = pose.amp
    u.uFreq.value = pose.freq
  }
  wall.scale.setScalar(pose.scale)
  shell.scale.setScalar(pose.scale)
  aura.scale.setScalar(pose.scale * 1.15)
  // The cloud moves slightly inside the shell, so the shell looks like a volume around it.
  cloud.position.set(0.06 * Math.sin(t * 0.45), 0.05 * Math.cos(t * 0.37) - 0.02, 0.08 * Math.sin(t * 0.3))
  cloud.rotation.set(pose.rx * 0.6, pose.ry * 1.3, 0)
  cloud.scale.setScalar(pose.scale * 0.78)
  const cu = cloud.material.uniforms
  cu.uTime.value = pose.time + 3.7
  cu.uAmp.value = pose.amp * 0.55
  cu.uFreq.value = pose.freq * 1.25
}

/** The three.js objects that draw the orb. */
interface OrbScene {
  setLevel(level: number, lift: number): void
  setGlass(value: number): void
  setAccent(hex: string | undefined): void
  draw(pose: Pose, t: number): void
  dispose(): void
}

/** The orb's renderer, scene, camera and meshes on this canvas, or null without WebGL. */
function createOrbScene(canvas: HTMLCanvasElement, opts: OrbOptions): OrbScene | null {
  const renderer = createRenderer(canvas)
  if (!renderer) return null
  renderer.setClearColor(0x00_00_00, 0)
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 10)
  camera.position.z = 3.6

  const geometry = new THREE.IcosahedronGeometry(1, opts.detail ?? 24)
  const colors = createColorUniforms()
  const shared = createSharedUniforms(opts.glass)
  const meshes = createMeshes(scene, geometry, colors, shared)

  const halo = opts.halo ?? null
  function setAccent(hex: string | undefined) {
    const p = palette(hex)
    colors.cA.value.fromArray(p.A)
    colors.cL.value.fromArray(p.L)
    colors.cD.value.fromArray(p.D)
    colors.cW.value.fromArray(p.W)
    colors.cC.value.fromArray(p.C)
    if (halo) halo.style.background = `radial-gradient(circle, ${css(p.A, 24)} 0%, ${css(p.W, 14)} 34%, ${css(p.C, 6)} 52%, transparent 70%)`
  }
  setAccent(opts.accent)

  const fitToCanvas = () => {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    const size = renderer.getSize(new THREE.Vector2())
    if (size.x !== w || size.y !== h) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
  }

  return {
    setLevel(level, lift) {
      shared.uLevel.value = level
      shared.uLift.value = lift
    },
    setGlass(value) {
      shared.uGlass.value = value
    },
    setAccent,
    draw(pose, t) {
      fitToCanvas()
      poseMeshes(meshes, pose, t)
      renderer.render(scene, camera)
    },
    dispose() {
      for (const m of [meshes.wall, meshes.cloud, meshes.shell, meshes.aura]) m.material.dispose()
      geometry.dispose()
      renderer.dispose()
      // Browsers allow a limited number of WebGL contexts, so release this one now instead of waiting for garbage collection.
      renderer.forceContextLoss()
    },
  }
}

/** The current motion values, eased toward the mode's each frame, and the eased level. */
interface Motion extends ModeSpec {
  lvl: number
}

const approach = (from: number, to: number, k: number) => from + (to - from) * k

/** The motion one frame later: each value a step toward the mode's, and the level a step toward `level`. */
function nextMotion(cur: Motion, spec: ModeSpec, level: number, dt: number): Motion {
  const k = 1 - Math.pow(0.001, dt)
  return {
    amp: approach(cur.amp, spec.amp, k),
    freq: approach(cur.freq, spec.freq, k),
    scale: approach(cur.scale, spec.scale, k),
    speed: approach(cur.speed, spec.speed, k),
    react: approach(cur.react, spec.react, k),
    // The level rises quickly and falls slowly, so the shape follows each syllable of speech.
    lvl: approach(cur.lvl, level, Math.min(1, dt * (level > cur.lvl ? 30 : 9))),
  }
}

/** The pose for the frame at `t` seconds, from the motion, the phase and the level's drive. */
function orbPose(cur: Motion, phase: number, drive: number, t: number): Pose {
  return {
    rx: 0.28 + 0.05 * Math.sin(t * 0.4),
    ry: phase * 0.5,
    time: phase * 1.6,
    amp: cur.amp + drive * 0.3,
    freq: cur.freq,
    scale: 0.72 * (cur.scale + drive * 0.12),
  }
}

/** Reads a voice's level from an analyser node through a voice meter. */
function createVoiceReader() {
  const meter = createVoiceMeter()
  let wave = new Float32Array(0)
  return {
    /** The voice's current level, 0 to 1. */
    level(voice: AnalyserNode, dt: number): number {
      if (wave.length !== voice.fftSize) wave = new Float32Array(voice.fftSize)
      voice.getFloatTimeDomainData(wave)
      const sum = wave.reduce((acc, x) => acc + x * x, 0)
      return meter.sample(Math.sqrt(sum / wave.length), dt)
    },
    reset: () => meter.reset(),
  }
}

export function createOrb(canvas: HTMLCanvasElement, opts: OrbOptions = {}): OrbHandle {
  const orb = createOrbScene(canvas, opts)
  if (!orb) {
    canvas.classList.add('fallback')
    return NO_ORB
  }
  return animateOrb(orb, opts)
}

/** Starts the orb's animation loop and returns its handle. */
function animateOrb(orb: OrbScene, opts: OrbOptions): OrbHandle {
  let mode: OrbMode = opts.mode && MODES[opts.mode] ? opts.mode : 'idle'
  let cur: Motion = { ...MODES[mode], lvl: 0 }
  let voice: AnalyserNode | null = opts.voice ?? null
  const reader = createVoiceReader()
  const halo = opts.halo ?? null
  const still = Boolean(opts.still) || (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  let raf = 0
  let running = false
  let destroyed = false
  let phase = 0
  const t0 = performance.now()
  let last = t0
  let frames = 0

  function schedule() {
    if (destroyed || running) return
    running = true
    raf = requestAnimationFrame(frame)
  }
  /** A still orb draws a few frames after a change, then stops again. */
  function redraw() {
    if (!still) return
    frames = 0
    schedule()
  }

  function frame(now: number) {
    running = false
    if (destroyed) return
    frames = frames + 1
    // A still orb (the launcher, or reduced motion) renders three frames and then stops; an animated
    // orb in idle mode renders every other frame. Browsers send no frames to hidden tabs.
    if (!(still && frames >= 3)) schedule()
    if (!still && mode === 'idle' && frames % 2) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const t = (now - t0) / 1000
    cur = nextMotion(cur, MODES[mode], voice ? reader.level(voice, dt) : builtInLevel(mode, t), dt)
    const drive = cur.lvl * cur.react
    phase = phase + dt * (cur.speed + drive * 1.4)
    orb.setLevel(cur.lvl, mode === 'thinking' ? 1 : 0)
    orb.draw(orbPose(cur, phase, drive, t), t)
    if (halo) {
      halo.style.transform = `translate(-50%,-50%) scale(${1 + drive * 0.4 + 0.04 * Math.sin(t * 1.25)})`
      halo.style.opacity = String(0.55 + cur.lvl * 0.45)
    }
  }
  schedule()

  return {
    setMode(m) {
      if (MODES[m]) mode = m
      redraw()
    },
    setAccent(hex) {
      orb.setAccent(hex)
      redraw()
    },
    setGlass(v) {
      orb.setGlass(Math.max(0, Math.min(0.95, Number(v) || 0)))
      redraw()
    },
    setVoice(source) {
      if (source === voice) return
      voice = source
      reader.reset()
      redraw()
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(raf)
      orb.dispose()
    },
  }
}
