/**
 * The live orb, loaded with `import()` the first time an orb has to move
 * (never under reduced motion, never at icon size). A small fragment shader
 * draws the Prisme sphere — soft lights drifting on a warped noise field, a
 * pearl highlight; the film grain is CSS over it — straight into the orb's
 * own WebGL canvas: no shared canvas, no GPU-to-CPU copy per frame.
 *
 * Budget: one live orb in the app (util.orb-registry.ts), one
 * requestAnimationFrame for all of them, cancelled as soon as nothing moves,
 * a frame rate that follows the state, nothing allocated per frame, the
 * canvas at CSS size × min(DPR, 1.5), and the WebGL context released 30 s
 * after the orb last moved.
 */
import type { AiMascotRole, AiMascotState } from "./ai-mascot";
import { frameRateOf, MAX_DPR, paletteOf } from "./util.mascot-motion";

type Params = { speed: number; swirl: number; glow: number; dim: number; sat: number; scale: number; warp: number; tint: number };

const STATES: Record<AiMascotState, Params> = {
  idle: { speed: 0.22, swirl: 0, glow: 0.12, dim: 1, sat: 1, scale: 1, warp: 0, tint: 0 },
  listen: { speed: 0.34, swirl: 0, glow: 1.15, dim: 1.06, sat: 1.12, scale: 1.05, warp: 0, tint: 0 },
  think: { speed: 1.1, swirl: 1, glow: 0.6, dim: 1, sat: 1.05, scale: 1, warp: 0, tint: 0 },
  speak: { speed: 0.55, swirl: 0.1, glow: 0.5, dim: 1.05, sat: 1.1, scale: 1, warp: 1, tint: 0 },
  happy: { speed: 0.5, swirl: 0.2, glow: 1, dim: 1.18, sat: 1.15, scale: 1.06, warp: 0, tint: 0 },
  tired: { speed: 0.09, swirl: 0, glow: 0.08, dim: 0.82, sat: 0.32, scale: 0.95, warp: 0, tint: 0 },
  oops: { speed: 0.3, swirl: 0, glow: 0.55, dim: 1, sat: 1, scale: 1, warp: 0, tint: 1 },
  sleep: { speed: 0.035, swirl: 0, glow: 0, dim: 0.58, sat: 0.55, scale: 0.93, warp: 0, tint: 0 },
  empty: { speed: 0.03, swirl: 0, glow: 0, dim: 0.62, sat: 0.2, scale: 0.93, warp: 0, tint: 0 },
};
const KEYS = Object.keys(STATES.idle) as (keyof Params)[];

/** Released this long after the orb last moved; a wake within it reuses the context. */
const RELEASE_AFTER_MS = 30_000;

const VERT = "attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}";
// LOUEZ_ORB_SHADER: the id the bundle check greps for (lazy chunk only).
const FRAG = `/*LOUEZ_ORB_SHADER*/precision mediump float;varying vec2 v;
uniform float uT,uSpeed,uSwirl,uAmp,uGlow,uDim,uSat,uScale,uWarp,uShake,uBloom,uTint,uPx;uniform int uOct;
uniform vec3 uDeep,uSky,uLight,uRim;uniform vec2 uLightPos;
const vec3 AMBER=vec3(1.,.706,.42);
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),u.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5,w=0.;for(int i=0;i<4;i++){if(i>=uOct)break;s+=a*n(p);w+=a;p=p*2.03+vec2(1.7,9.2);a*=.5;}return s/w*.94;}
void main(){
 vec2 p=v*2.-1.;p.x+=uShake;
 float R=.72*uScale;float r=length(p);float aa=2.2/uPx;
 vec3 sky=mix(uSky,AMBER,uTint*.75);vec3 col=vec3(0.);float al=0.;
 if(r<R+aa){
  vec2 s=p/R;float rr=min(length(s),1.);float z=sqrt(max(1.-rr*rr,0.));
  vec2 q=s*(1.+.5*(1.-z));
  float ang=uSwirl*(uT*.9+rr*2.2);q=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*q;
  q.y+=uWarp*uAmp*.22*sin(q.x*4.+uT*7.);
  float t=uT*uSpeed;
  vec2 w=vec2(fbm(q*1.2+vec2(t,-t*.7)),fbm(q*1.2+vec2(-t*.8,t)+4.1));
  float base=fbm(q*1.05+w*1.5+vec2(t*.5,.4*sin(t*.4)));
  float bl=fbm(q*1.5-w*1.2+vec2(3.1,t*.6));
  vec3 blush=mix(sky,vec3(1.,.75,.9),.55);
  vec3 c=mix(uDeep,sky,smoothstep(.2,.72,base+q.y*.3));
  c=mix(c,blush,smoothstep(.5,.8,bl)*.75);
  c=mix(c,uLight,smoothstep(.62,.9,base+q.y*.18)*(.7+.4*uWarp*uAmp));
  c*=mix(.8,1.04,z);
  c=mix(c,uRim,pow(1.-z,2.4)*.5);
  c+=exp(-length(s-uLightPos)*5.5)*.32+exp(-length(s-uLightPos)*16.)*.18;
  c+=uBloom*.3*(1.-rr*.6)+exp(-pow((s.x+s.y*.4)-(uBloom*3.2-1.6),2.)*6.)*uBloom*.6;
  c=mix(vec3(dot(c,vec3(.299,.587,.114))),c,uSat);
  c*=uDim*(1.+.22*uWarp*uAmp);
  al=1.-smoothstep(R-aa,R+aa*.4,r);col=clamp(c,0.,1.)*al;
 }
 float d=max(r-R,0.);float halo=(exp(-d*7.)*uGlow*.55*(1.+.6*uWarp*uAmp)+uBloom*exp(-pow(d-(1.-uBloom)*.28,2.)*900.)*.9)*(1.-smoothstep(.8,1.,r));
 col+=mix(sky,uLight,.5)*halo*(1.-al);al+=halo*(1.-al);
 gl_FragColor=vec4(col,clamp(al,0.,1.));
}`;

const UNIFORMS = [
  "uT", "uSpeed", "uSwirl", "uAmp", "uGlow", "uDim", "uSat", "uScale", "uWarp", "uShake",
  "uBloom", "uTint", "uPx", "uOct", "uDeep", "uSky", "uLight", "uRim", "uLightPos",
] as const;
type Uniform = (typeof UNIFORMS)[number];

type Ctx = {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  u: Record<Uniform, WebGLUniformLocation | null>;
  releaseTimer: number | undefined;
};

/** One context per orb element, kept for a while after it freezes. */
const contexts = new WeakMap<HTMLElement, Ctx>();

const release = (stage: HTMLElement, ctx: Ctx) => {
  ctx.gl.getExtension("WEBGL_lose_context")?.loseContext();
  ctx.canvas.remove();
  contexts.delete(stage);
};

const createCtx = (stage: HTMLElement): Ctx | null => {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.clearColor(0, 0, 0, 0);
  const u = {} as Ctx["u"];
  for (const name of UNIFORMS) u[name] = gl.getUniformLocation(program, name);
  const ctx: Ctx = { canvas, gl, u, releaseTimer: undefined };
  canvas.addEventListener("webglcontextlost", () => contexts.delete(stage));
  stage.appendChild(canvas);
  contexts.set(stage, ctx);
  return ctx;
};

const hexToVec = (hex: string, out: Float32Array) => {
  out[0] = parseInt(hex.slice(1, 3), 16) / 255;
  out[1] = parseInt(hex.slice(3, 5), 16) / 255;
  out[2] = parseInt(hex.slice(5, 7), 16) / 255;
};

/** A plausible voice: phrases of syllables with breaths between them. */
const voiceAmp = (t: number) => {
  const phrase = ((t % 3.1) + 3.1) % 3.1;
  if (phrase > 2.4) return 0.02;
  const env = Math.sin((Math.PI * phrase) / 2.4);
  const syllable = Math.max(0, Math.sin(t * 13) * 0.55 + Math.sin(t * 7.3) * 0.45);
  return Math.max(0, Math.min(1, env * (0.25 + 0.85 * syllable)));
};

type Orb = { tick: (now: number) => boolean };

/* One requestAnimationFrame for the whole app, stopped when nothing moves. */
let current: Orb | null = null;
let raf = 0;
const loop = (now: number) => {
  raf = 0;
  if (!current || document.hidden) return;
  if (current.tick(now)) raf = requestAnimationFrame(loop);
};
const wake = () => {
  if (!raf && current && !document.hidden) raf = requestAnimationFrame(loop);
};
const sleep = () => {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
};
let listening = false;
const listenVisibility = () => {
  if (listening) return;
  listening = true;
  document.addEventListener("visibilitychange", () => (document.hidden ? sleep() : wake()));
};

export interface LiveOrb {
  update: (next: { state: AiMascotState; role: AiMascotRole; engaged: boolean }) => void;
  setLight: (x: number, y: number) => void;
  destroy: () => void;
}

/**
 * Draws the orb into a canvas placed in `stage`. Returns null when WebGL is
 * unavailable: the caller keeps its SVG.
 */
export const attachOrb = (
  stage: HTMLElement,
  init: { state: AiMascotState; role: AiMascotRole; engaged: boolean; cssSize: number },
): LiveOrb | null => {
  let ctx = contexts.get(stage);
  if (ctx?.gl.isContextLost()) {
    release(stage, ctx);
    ctx = undefined;
  }
  ctx ??= createCtx(stage) ?? undefined;
  if (!ctx) return null;
  window.clearTimeout(ctx.releaseTimer);
  const { gl, u, canvas } = ctx;

  const px = Math.max(8, Math.round(init.cssSize * Math.min(window.devicePixelRatio || 1, MAX_DPR)));
  if (canvas.width !== px) {
    canvas.width = px;
    canvas.height = px;
  }
  gl.viewport(0, 0, px, px);
  gl.uniform1f(u.uPx, px);
  gl.uniform1i(u.uOct, init.cssSize <= 48 ? 2 : 4);

  // Colours change only with the role: uploaded then, not per frame.
  const deep = new Float32Array(3);
  const sky = new Float32Array(3);
  const lightCol = new Float32Array(3);
  const rim = new Float32Array(3);
  let role: AiMascotRole | null = null;
  const setRole = (next: AiMascotRole) => {
    if (next === role) return;
    role = next;
    const pal = paletteOf(next);
    hexToVec(pal.deep, deep);
    hexToVec(pal.sky, sky);
    hexToVec(pal.light, lightCol);
    hexToVec(pal.rim, rim);
    gl.uniform3fv(u.uDeep, deep);
    gl.uniform3fv(u.uSky, sky);
    gl.uniform3fv(u.uLight, lightCol);
    gl.uniform3fv(u.uRim, rim);
  };
  setRole(init.role);

  let state = init.state;
  let engaged = init.engaged;
  const p: Params = { ...STATES[state] };
  let t = Math.random() * 20;
  let bloom = state === "happy" ? 1 : 0;
  let shake = state === "oops" ? 1 : 0;
  let amp = 0;
  let lx = -0.38;
  let ly = 0.42;
  let tx = lx;
  let ty = ly;
  let last = 0;
  let visible = true;
  let alive = true;

  const draw = () => {
    const listenBreath = state === "listen";
    const breathe = 1 + Math.sin(t * (listenBreath ? 2.4 : 1.6)) * (listenBreath ? 0.03 : 0.02);
    const bounce = bloom > 0 ? Math.sin((1 - bloom) * Math.PI) * 0.06 : 0;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(u.uT, t);
    gl.uniform1f(u.uSpeed, p.speed);
    gl.uniform1f(u.uSwirl, p.swirl);
    gl.uniform1f(u.uAmp, amp);
    gl.uniform1f(u.uGlow, p.glow * (listenBreath ? 0.75 + 0.25 * Math.sin(t * 3.2) : 1) + bloom * 0.6);
    gl.uniform1f(u.uDim, p.dim);
    gl.uniform1f(u.uSat, p.sat);
    gl.uniform1f(u.uScale, p.scale * breathe + bounce);
    gl.uniform1f(u.uWarp, p.warp);
    gl.uniform1f(u.uShake, Math.sin(t * 46) * 0.04 * shake);
    gl.uniform1f(u.uBloom, bloom);
    gl.uniform1f(u.uTint, p.tint);
    gl.uniform2f(u.uLightPos, lx, ly);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const orb: Orb = {
    tick: (now) => {
      if (!alive || !visible) return false;
      const fast = engaged || bloom > 0.01 || shake > 0.01;
      if (last && now - last < 1000 / frameRateOf(state, fast) - 3) return true;
      const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
      last = now;
      t += dt;
      const target = STATES[state];
      const k = 1 - Math.exp(-dt * 5);
      for (const key of KEYS) p[key] += (target[key] - p[key]) * k;
      bloom = Math.max(0, bloom - dt * 0.75);
      shake = Math.max(0, shake - dt * 1.4);
      amp += ((state === "speak" ? voiceAmp(t) : 0) - amp) * (1 - Math.exp(-dt * 18));
      lx += (tx - lx) * k * 1.6;
      ly += (ty - ly) * k * 1.6;
      draw();
      return true;
    },
  };

  const io =
    "IntersectionObserver" in window
      ? new IntersectionObserver(([entry]) => {
          visible = entry?.isIntersecting ?? true;
          if (visible) {
            last = 0;
            wake();
          }
        })
      : null;
  io?.observe(stage);

  listenVisibility();
  current = orb;
  draw();
  wake();

  return {
    update: (next) => {
      if (next.state !== state) {
        if (next.state === "happy") bloom = 1;
        if (next.state === "oops") shake = 1;
      }
      state = next.state;
      engaged = next.engaged;
      setRole(next.role);
      wake();
    },
    setLight: (x, y) => {
      tx = x;
      ty = y;
    },
    destroy: () => {
      alive = false;
      io?.disconnect();
      if (current === orb) {
        current = null;
        sleep();
      }
      const kept = contexts.get(stage);
      if (kept) kept.releaseTimer = window.setTimeout(() => release(stage, kept), RELEASE_AFTER_MS);
    },
  };
};
