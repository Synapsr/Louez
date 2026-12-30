import { BLUR_SHADER, COMPOSITE_SHADER, SKY_SHADER, VERTEX_SHADER } from "./matiere.shaders";
import type { MatiereSettings } from "./matiere.types";
import { hexToOklab } from "./util.matiere-color";

/**
 * The longest side, in pixels, the sky is drawn at before its blur and its bicubic scaling to
 * the canvas: blurred, a sky holds no detail a larger size would show.
 */
const WORK_MAX = 320;
/** Below this many texels of blur, the blur passes are skipped. */
const MIN_BLUR_SIGMA = 0.35;
const PALETTE_MAX = 6;

/**
 * The options of the canvas's context. `failIfMajorPerformanceCaveat` refuses the software
 * renderers (SwiftShader, WARP, llvmpipe) a browser falls back on without a usable GPU: on
 * them, every frame of the sky would hold the page.
 */
const MATIERE_CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: false,
  powerPreference: "low-power",
  failIfMajorPerformanceCaveat: true,
};

/** The renderers a browser falls back on without a usable GPU, by the name it gives them. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i;

/**
 * Whether the context draws on the CPU, for the browsers that hand one out despite
 * `failIfMajorPerformanceCaveat`. Firefox names the renderer in RENDERER; Chrome and Safari
 * mask it there, and name it through WEBGL_debug_renderer_info.
 */
const isSoftwareRenderer = (gl: WebGL2RenderingContext) => {
  const renderer = String(gl.getParameter(gl.RENDERER));
  if (SOFTWARE_RENDERER.test(renderer)) return true;
  if (!/webkit webgl/i.test(renderer)) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return (
    info !== null && SOFTWARE_RENDERER.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))
  );
};

/** Where the programs stand: the browser may compile them in the background. */
type SkyProgramsStatus = "pending" | "ready" | "failed";

interface SkyRenderer {
  /** Never blocks while the browser compiles in the background (KHR_parallel_shader_compile). */
  status: () => SkyProgramsStatus;
  /**
   * Draws the sky at `phase` (0 to 1) over the whole canvas, at the canvas's size. False when it
   * could not: its context is lost, or the GPU cannot draw into one of the sky's images.
   */
  draw: (frame: { phase: number; grainSeed: number }) => boolean;
  /** Frees the context and everything in it. */
  release: () => void;
}

interface Program {
  program: WebGLProgram;
  set: (name: string, x: number, y?: number) => void;
  setInt: (name: string, value: number) => void;
  setVec3Array: (name: string, values: Float32Array) => void;
  setTexture: (name: string, texture: WebGLTexture) => void;
}

interface Target {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  width: number;
  height: number;
}

const createProgram = (
  gl: WebGL2RenderingContext,
  vertex: WebGLShader,
  source: string,
): Program | null => {
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (!fragment || !program) return null;
  gl.shaderSource(fragment, source);
  gl.compileShader(fragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  // No status read here: asked before the browser is done, it would wait for the compiler.
  gl.linkProgram(program);
  const locations = new Map<string, WebGLUniformLocation | null>();
  const location = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name) ?? null;
  };
  return {
    program,
    set: (name, x, y) => {
      if (y === undefined) gl.uniform1f(location(name), x);
      else gl.uniform2f(location(name), x, y);
    },
    setInt: (name, value) => gl.uniform1i(location(name), value),
    setVec3Array: (name, values) => gl.uniform3fv(location(name), values),
    setTexture: (name, texture) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(location(name), 0);
    },
  };
};

/** The palette in Oklab (six slots), and the same sorted from its darkest colour to its lightest. */
const paletteUniforms = (palette: readonly string[]) => {
  const colours = palette.slice(0, PALETTE_MAX).map(hexToOklab);
  const lab = new Float32Array(PALETTE_MAX * 3);
  const ramp = new Float32Array(PALETTE_MAX * 3);
  colours.forEach((colour, index) => lab.set(colour, index * 3));
  colours.toSorted((a, b) => a[0] - b[0]).forEach((colour, index) => ramp.set(colour, index * 3));
  return { lab, ramp, count: colours.length };
};

/**
 * Draws `settings` straight into `canvas` with WebGL2: no copy to another canvas, which would
 * read every frame back from the GPU. Null, its context freed before a single shader is
 * compiled, where the browser has no WebGL2, only a software one, or cannot compile in the
 * background: the poster stays.
 */
export const createSkyRenderer = (
  canvas: HTMLCanvasElement,
  settings: MatiereSettings,
): SkyRenderer | null => {
  const gl = canvas.getContext("webgl2", MATIERE_CONTEXT_ATTRIBUTES);
  if (!gl) return null;
  const loseContext = gl.getExtension("WEBGL_lose_context");
  const release = () => loseContext?.loseContext();
  // Asked before any shader: each question waits for the GPU process to answer, so asked after,
  // it would wait for the compiler too.
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  // Without background compiling, the first look at the programs would wait for the whole compile
  // on the page's thread: seconds on some GPUs.
  if (!parallel || isSoftwareRenderer(gl)) {
    release();
    return null;
  }
  // Linear light is stored in half floats where the GPU can render to them.
  const halfFloat = gl.getExtension("EXT_color_buffer_float") !== null;
  // Its colours as the studio shows them, on a screen that can.
  if ("drawingBufferColorSpace" in gl) gl.drawingBufferColorSpace = "display-p3";
  const wide = "drawingBufferColorSpace" in gl && gl.drawingBufferColorSpace === "display-p3";

  const vertex = gl.createShader(gl.VERTEX_SHADER);
  if (!vertex) {
    release();
    return null;
  }
  gl.shaderSource(vertex, VERTEX_SHADER);
  gl.compileShader(vertex);
  const sky = createProgram(gl, vertex, SKY_SHADER);
  const blur = settings.blur > 0 ? createProgram(gl, vertex, BLUR_SHADER) : null;
  const composite = createProgram(gl, vertex, COMPOSITE_SHADER);
  if (!sky || !composite || (settings.blur > 0 && !blur)) {
    release();
    return null;
  }
  const programs = [sky, blur, composite].filter((program) => program !== null);

  let status: SkyProgramsStatus = "pending";
  const readStatus = (): SkyProgramsStatus => {
    // LINK_STATUS is read only once the browser is done: asked before, it waits for the compiler.
    const compiling = programs.some(
      ({ program }) => !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR),
    );
    if (compiling) return "pending";
    return programs.every(({ program }) => gl.getProgramParameter(program, gl.LINK_STATUS))
      ? "ready"
      : "failed";
  };

  /** The uniforms that hold for every frame, set once the programs are linked. */
  const setConstants = () => {
    const palette = paletteUniforms(settings.palette);
    gl.useProgram(sky.program);
    sky.set("uWide", wide ? 1 : 0);
    sky.set("uSeed", settings.seed);
    sky.set("uMotion", settings.motion);
    sky.setVec3Array("uLab[0]", palette.lab);
    sky.setInt("uCount", palette.count);
    gl.useProgram(composite.program);
    composite.set("uWide", wide ? 1 : 0);
    composite.set("uExposure", settings.exposure);
    composite.set("uContrast", settings.contrast);
    composite.set("uSaturation", settings.saturation);
    composite.set("uHue", (settings.hue * Math.PI) / 180);
    composite.set("uTemp", settings.temp);
    composite.set("uTint", settings.tint);
    composite.set("uFade", Math.min(1, settings.fade));
    composite.set("uGradMap", settings.gradMap);
    composite.setVec3Array("uRamp[0]", palette.ramp);
    composite.setInt("uRampCount", palette.count);
    composite.set("uHalation", settings.halation);
    composite.set("uVignette", settings.vignette);
    composite.set("uGrain", settings.grain);
    composite.set("uGrainSize", settings.grainSize);
  };

  const targets = new Map<string, Target>();
  /** An image the sky draws into, made at its size; null where the GPU cannot draw into it. */
  const target = (name: string, width: number, height: number): Target | null => {
    const current = targets.get(name);
    if (current?.width === width && current.height === height) return current;
    if (current) {
      gl.deleteTexture(current.texture);
      gl.deleteFramebuffer(current.framebuffer);
      targets.delete(name);
    }
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) return null;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (halfFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
      return null;
    }
    const created = { texture, framebuffer, width, height };
    targets.set(name, created);
    return created;
  };

  const drawInto = (destination: Target | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, destination?.framebuffer ?? null);
    gl.viewport(0, 0, destination?.width ?? canvas.width, destination?.height ?? canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return {
    status: () => {
      if (status !== "pending") return status;
      status = readStatus();
      if (status === "ready") setConstants();
      return status;
    },
    draw: ({ phase, grainSeed }) => {
      if (status !== "ready" || gl.isContextLost()) return false;
      const { width, height } = canvas;
      const aspect = width / height;
      const scale = Math.min(1, WORK_MAX / Math.max(width, height));
      const workWidth = Math.max(8, Math.round(width * scale));
      const workHeight = Math.max(8, Math.round(height * scale));

      const skyTarget = target("sky", workWidth, workHeight);
      if (!skyTarget) return false;
      gl.useProgram(sky.program);
      sky.set("uAspect", aspect);
      sky.set("uPhase", phase * Math.PI * 2);
      drawInto(skyTarget);

      let source = skyTarget;
      const sigma = settings.blur * Math.max(workWidth, workHeight);
      if (blur && sigma > MIN_BLUR_SIGMA) {
        const across = target("blur-x", workWidth, workHeight);
        const down = target("blur-y", workWidth, workHeight);
        if (!across || !down) return false;
        gl.useProgram(blur.program);
        blur.set("uSigma", sigma);
        blur.setTexture("uTex", skyTarget.texture);
        blur.set("uDir", 1 / workWidth, 0);
        drawInto(across);
        blur.setTexture("uTex", across.texture);
        blur.set("uDir", 0, 1 / workHeight);
        drawInto(down);
        source = down;
      }

      gl.useProgram(composite.program);
      composite.setTexture("uTex", source.texture);
      composite.set("uTexSize", source.width, source.height);
      composite.set("uOutRes", width, height);
      composite.set("uAspect", aspect);
      composite.set("uGrainSeed", grainSeed);
      drawInto(null);
      return true;
    },
    release,
  };
};
