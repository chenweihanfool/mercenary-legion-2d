interface TexRecord {
  tex: WebGLTexture;
  width: number;
  height: number;
  ready: boolean;
}

export interface DepthRenderParams {
  colorUrl: string;
  auxUrl: string;
  timeSec: number;
  parallaxX: number; // -1..1
  parallaxY: number; // -1..1
  accentColor: string;
  viewport: { cx: number; cy: number; halfW: number; halfH: number };
  dofStrength?: number;
  parallaxScale?: number;
  bounce?: number;
  glowBoost?: number;
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uColorMap;
uniform sampler2D uAuxMap;
uniform float uTime;
uniform vec2 uParallax;
uniform vec4 uViewport;
uniform vec2 uTexel;
uniform vec3 uAccent;
uniform float uDofStrength;
uniform float uBounce;
uniform float uGlowBoost;

vec2 mapToImageUv(vec2 screenUv) {
  return uViewport.xy + (screenUv - 0.5) * 2.0 * uViewport.zw;
}

void main() {
  vec2 baseUv = mapToImageUv(vUv);

  // Subtle ambient + pointer-driven relief raymarching (8 steps)
  float focusDepth = 0.62;
  vec2 rayDir = uParallax;

  float prevRayZ = 1.05;
  float prevSurfZ = texture2D(uAuxMap, clamp(baseUv - rayDir * 0.45, 0.002, 0.998)).r;
  vec2 hitUv = baseUv;
  float hitDepth = prevSurfZ;

  const int STEPS = 8;
  for (int i = 0; i < STEPS; i++) {
    float t = float(i) / float(STEPS - 1); // 0..1
    float rayZ = 1.02 - t * 0.96;
    vec2 sampleUv = clamp(baseUv + rayDir * (focusDepth - rayZ), 0.002, 0.998);
    float surfZ = texture2D(uAuxMap, sampleUv).r;
    if (surfZ >= rayZ) {
      float denom = (prevRayZ - prevSurfZ) - (rayZ - surfZ);
      float alpha = abs(denom) > 0.0001 ? clamp((prevRayZ - prevSurfZ) / denom, 0.0, 1.0) : 0.5;
      float interpZ = mix(prevRayZ, rayZ, alpha);
      hitUv = clamp(baseUv + rayDir * (focusDepth - interpZ), 0.002, 0.998);
      hitDepth = texture2D(uAuxMap, hitUv).r;
      break;
    }
    prevRayZ = rayZ;
    prevSurfZ = surfZ;
    hitUv = sampleUv;
    hitDepth = surfZ;
  }

  vec4 aux = texture2D(uAuxMap, hitUv);
  float depth = hitDepth;
  float sway = aux.g;
  float breath = aux.b;
  float emissive = aux.a;

  // Localized micro-breeze sway (hair tips, ribbons, capes, flags)
  float wave1 = sin(uTime * 2.15 + hitUv.y * 12.5 + hitUv.x * 4.5);
  float wave2 = cos(uTime * 3.45 + hitUv.y * 20.0 - hitUv.x * 6.5);
  vec2 swayOffset = vec2(
    (wave1 * 0.0085 + wave2 * 0.0032) * sway,
    (wave2 * 0.0036 + wave1 * 0.0018) * sway
  );

  // Localized chest breathing + subtle upper-body natural bob & bounce
  float breathCycle = 0.5 - 0.5 * cos(uTime * 1.65);
  float headCoupling = smoothstep(0.42, 0.80, depth) * smoothstep(0.45, 0.16, hitUv.y) * 0.28;
  vec2 breathOffset = vec2(
    (hitUv.x - 0.5) * (-0.017 * breathCycle - 0.024 * uBounce) * breath,
    (0.0082 * breathCycle + 0.010 * uBounce) * breath + (0.0022 * breathCycle) * headCoupling
  );

  vec2 finalUv = clamp(hitUv + swayOffset + breathOffset, 0.002, 0.998);

  // Layered Bokeh Depth-of-Field: far background & slight near foreground blur
  float bgBlur = smoothstep(0.40, 0.08, depth) * uDofStrength * 3.8;
  float fgBlur = smoothstep(0.91, 0.99, depth) * uDofStrength * 1.1;
  float blurPx = max(bgBlur, fgBlur);

  vec3 col;
  if (blurPx > 0.25) {
    vec2 r = uTexel * blurPx;
    vec3 acc = texture2D(uColorMap, finalUv).rgb * 0.20;
    acc += texture2D(uColorMap, clamp(finalUv + vec2( r.x,  0.0), 0.002, 0.998)).rgb * 0.10;
    acc += texture2D(uColorMap, clamp(finalUv + vec2(-r.x,  0.0), 0.002, 0.998)).rgb * 0.10;
    acc += texture2D(uColorMap, clamp(finalUv + vec2( 0.0,  r.y), 0.002, 0.998)).rgb * 0.10;
    acc += texture2D(uColorMap, clamp(finalUv + vec2( 0.0, -r.y), 0.002, 0.998)).rgb * 0.10;
    acc += texture2D(uColorMap, clamp(finalUv + vec2( r.x,  r.y) * 0.72, 0.002, 0.998)).rgb * 0.10;
    acc += texture2D(uColorMap, clamp(finalUv + vec2(-r.x,  r.y) * 0.72, 0.002, 0.998)).rgb * 0.10;
    acc += texture2D(uColorMap, clamp(finalUv + vec2( r.x, -r.y) * 0.72, 0.002, 0.998)).rgb * 0.10;
    acc += texture2D(uColorMap, clamp(finalUv + vec2(-r.x, -r.y) * 0.72, 0.002, 0.998)).rgb * 0.10;
    col = acc;
  } else {
    col = texture2D(uColorMap, finalUv).rgb;
  }

  // Subtle silhouette rim light reactive to pointer parallax
  float dR = texture2D(uAuxMap, clamp(finalUv + vec2(uTexel.x * 2.5, 0.0), 0.002, 0.998)).r;
  float dL = texture2D(uAuxMap, clamp(finalUv - vec2(uTexel.x * 2.5, 0.0), 0.002, 0.998)).r;
  float dD = texture2D(uAuxMap, clamp(finalUv + vec2(0.0, uTexel.y * 2.5), 0.002, 0.998)).r;
  float dU = texture2D(uAuxMap, clamp(finalUv - vec2(0.0, uTexel.y * 2.5), 0.002, 0.998)).r;
  vec2 grad = vec2(dL - dR, dU - dD);
  float rim = clamp(dot(grad, normalize(uParallax + vec2(0.001, -0.002))) * 2.8, 0.0, 1.0);
  col += uAccent * rim * 0.24 * smoothstep(0.25, 0.75, depth);

  // Atmospheric depth separation tint on far background
  float bgMist = smoothstep(0.38, 0.05, depth);
  col = mix(col, col * 0.88 + uAccent * 0.07, bgMist * 0.45);

  // Emissive / eye catchlight / metallic gleam pulse
  float pulse = 0.72 + 0.28 * sin(uTime * 2.5) + uGlowBoost * 0.45 + uBounce * 0.4;
  float sheen = smoothstep(0.32, 0.0, abs((vUv.x * 0.85 + vUv.y * 0.45) - (0.65 + uParallax.x * 4.0)));
  col += col * emissive * (0.28 * pulse + 0.30 * sheen);
  col += uAccent * emissive * (0.10 * pulse + 0.14 * sheen);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const n = parseInt(clean, 16);
    if (!Number.isNaN(n)) {
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
  }
  return [0.98, 0.75, 0.24];
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('[DepthPortraitEngine] Shader compile error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

class DepthPortraitEngine {
  private glCanvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texCache = new Map<string, TexRecord>();
  private loadingUrls = new Set<string>();
  private failed = false;

  private uColorMap: WebGLUniformLocation | null = null;
  private uAuxMap: WebGLUniformLocation | null = null;
  private uTime: WebGLUniformLocation | null = null;
  private uParallax: WebGLUniformLocation | null = null;
  private uViewport: WebGLUniformLocation | null = null;
  private uTexel: WebGLUniformLocation | null = null;
  private uAccent: WebGLUniformLocation | null = null;
  private uDofStrength: WebGLUniformLocation | null = null;
  private uBounce: WebGLUniformLocation | null = null;
  private uGlowBoost: WebGLUniformLocation | null = null;

  private ensureInit(): boolean {
    if (this.failed) return false;
    if (this.gl && this.program) return true;

    const canvas = document.createElement('canvas');
    canvas.width = 424;
    canvas.height = 632;
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      this.failed = true;
      return false;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      this.failed = true;
      return false;
    }

    const prog = gl.createProgram();
    if (!prog) {
      this.failed = true;
      return false;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[DepthPortraitEngine] Link error:', gl.getProgramInfoLog(prog));
      this.failed = true;
      return false;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(prog);

    this.uColorMap = gl.getUniformLocation(prog, 'uColorMap');
    this.uAuxMap = gl.getUniformLocation(prog, 'uAuxMap');
    this.uTime = gl.getUniformLocation(prog, 'uTime');
    this.uParallax = gl.getUniformLocation(prog, 'uParallax');
    this.uViewport = gl.getUniformLocation(prog, 'uViewport');
    this.uTexel = gl.getUniformLocation(prog, 'uTexel');
    this.uAccent = gl.getUniformLocation(prog, 'uAccent');
    this.uDofStrength = gl.getUniformLocation(prog, 'uDofStrength');
    this.uBounce = gl.getUniformLocation(prog, 'uBounce');
    this.uGlowBoost = gl.getUniformLocation(prog, 'uGlowBoost');

    this.glCanvas = canvas;
    this.gl = gl;
    this.program = prog;
    return true;
  }

  private getOrLoadTexture(url: string): TexRecord | null {
    const existing = this.texCache.get(url);
    if (existing) return existing.ready ? existing : null;
    if (this.loadingUrls.has(url) || !this.gl) return null;

    this.loadingUrls.add(url);
    const gl = this.gl;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.loadingUrls.delete(url);
      if (!this.gl) return;
      const tex = gl.createTexture();
      if (!tex) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      this.texCache.set(url, {
        tex,
        width: img.naturalWidth || 424,
        height: img.naturalHeight || 632,
        ready: true,
      });
    };
    img.onerror = () => {
      this.loadingUrls.delete(url);
    };
    img.src = url;
    return null;
  }

  preload(colorUrl: string, auxUrl: string) {
    if (!this.ensureInit()) return;
    this.getOrLoadTexture(colorUrl);
    this.getOrLoadTexture(auxUrl);
  }

  renderToCanvas(target: HTMLCanvasElement, params: DepthRenderParams): boolean {
    if (!this.ensureInit() || !this.gl || !this.glCanvas || !this.program) return false;

    const colorRec = this.getOrLoadTexture(params.colorUrl);
    const auxRec = this.getOrLoadTexture(params.auxUrl);
    if (!colorRec || !auxRec) return false;

    const w = Math.max(2, Math.round(target.width));
    const h = Math.max(2, Math.round(target.height));
    if (this.glCanvas.width !== w || this.glCanvas.height !== h) {
      this.glCanvas.width = w;
      this.glCanvas.height = h;
    }

    const gl = this.gl;
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, colorRec.tex);
    gl.uniform1i(this.uColorMap, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, auxRec.tex);
    gl.uniform1i(this.uAuxMap, 1);

    const pScale = params.parallaxScale ?? 0.028;
    const [ar, ag, ab] = hexToRgbNorm(params.accentColor);

    gl.uniform1f(this.uTime, params.timeSec);
    gl.uniform2f(this.uParallax, params.parallaxX * pScale, params.parallaxY * pScale * 0.75);
    gl.uniform4f(
      this.uViewport,
      params.viewport.cx,
      params.viewport.cy,
      params.viewport.halfW,
      params.viewport.halfH
    );
    gl.uniform2f(this.uTexel, 1 / colorRec.width, 1 / colorRec.height);
    gl.uniform3f(this.uAccent, ar, ag, ab);
    gl.uniform1f(this.uDofStrength, params.dofStrength ?? 1.0);
    gl.uniform1f(this.uBounce, params.bounce ?? 0.0);
    gl.uniform1f(this.uGlowBoost, params.glowBoost ?? 0.0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);

    const ctx = target.getContext('2d');
    if (!ctx) return false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.glCanvas, 0, 0, w, h);
    return true;
  }
}

export const depthPortraitEngine = new DepthPortraitEngine();

/**
 * Compute UV viewport for full-portrait cover framing (preserving aspect ratio, top-biased).
 */
export function computeCoverViewport(
  targetWidth: number,
  targetHeight: number,
  imgAspect = 848 / 1264
): { cx: number; cy: number; halfW: number; halfH: number } {
  const targetAspect = targetWidth / Math.max(1, targetHeight);
  let halfW = 0.5;
  let halfH = 0.5;
  if (targetAspect > imgAspect) {
    // Container is wider than 2:3 portrait -> crop vertically, bias slightly toward top
    halfH = (imgAspect / targetAspect) * 0.5;
  } else {
    // Container is taller than 2:3 portrait -> crop horizontally
    halfW = (targetAspect / imgAspect) * 0.5;
  }
  const cy = Math.min(1 - halfH, Math.max(halfH, halfH * 1.02));
  return { cx: 0.5, cy, halfW, halfH };
}
