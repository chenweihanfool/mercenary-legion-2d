import * as THREE from 'three';
import { ExplosionVfx, FrostFieldVfx, MeteorVfx } from './BattleTypes';

/**
 * Builds an asymmetric 3-prism hexagonal ice crystal cluster geometry (unit radius/height).
 */
export function createIceCrystalClusterGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const addPrism = (
    ox: number,
    oz: number,
    rad: number,
    height: number,
    tiltX: number,
    tiltZ: number,
    sides: number
  ) => {
    const rotMat = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tiltX, 0, tiltZ));
    const offset = new THREE.Vector3(ox, 0, oz);
    const tipHeight = height;
    const shoulderHeight = height * 0.68;

    const pushVert = (vx: number, vy: number, vz: number, u: number, v: number) => {
      const p = new THREE.Vector3(vx, vy, vz).applyMatrix4(rotMat).add(offset);
      positions.push(p.x, p.y, p.z);
      normals.push(0, 1, 0);
      uvs.push(u, v);
    };

    // Base ring (y = 0) and shoulder ring (y = shoulderHeight)
    const baseStart = vertOffset;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const jitter = 0.88 + ((i * 37) % 5) * 0.06;
      pushVert(Math.cos(a) * rad * jitter, 0, Math.sin(a) * rad * jitter, i / sides, 0);
    }
    const shoulderStart = baseStart + sides;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + 0.08;
      const jitter = 0.8 + ((i * 53) % 5) * 0.05;
      pushVert(
        Math.cos(a) * rad * 0.86 * jitter,
        shoulderHeight,
        Math.sin(a) * rad * 0.86 * jitter,
        i / sides,
        0.68
      );
    }
    const tipIdx = shoulderStart + sides;
    pushVert(0, tipHeight, 0, 0.5, 1.0);
    vertOffset = tipIdx + 1;

    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides;
      const b0 = baseStart + i;
      const b1 = baseStart + n;
      const s0 = shoulderStart + i;
      const s1 = shoulderStart + n;
      indices.push(b0, s0, b1);
      indices.push(b1, s0, s1);
      indices.push(s0, tipIdx, s1);
    }
  };

  addPrism(0, 0, 0.72, 2.8, 0.04, -0.04, 6);
  addPrism(0.45, 0.25, 0.48, 1.9, 0.26, -0.18, 5);
  addPrism(-0.42, -0.22, 0.44, 1.65, -0.24, 0.22, 5);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom GLSL Fresnel + Internal Striation Glacial Ice Shader (supports InstancedMesh + instanceColor).
 */
export function createGlacialIceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec2 vUv;
      varying vec3 vInstCol;

      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vInstCol = instanceColor;
        #else
          vInstCol = vec3(0.45, 0.88, 1.0);
        #endif

        vec4 localPos = vec4(position, 1.0);
        vec3 localNorm = normal;
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
          localNorm = mat3(instanceMatrix) * localNorm;
        #endif

        vec4 worldPos = modelMatrix * localPos;
        vWorldNormal = normalize(mat3(modelMatrix) * localNorm);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec2 vUv;
      varying vec3 vInstCol;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float ndv = abs(dot(n, v));
        float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.1);

        // Internal icy striations & facet sparkle
        float striation = 0.5 + 0.5 * sin(vUv.y * 28.0 + vUv.x * 14.0 + uTime * 2.2);
        float facetGlow = smoothstep(0.55, 0.98, striation) * 0.28;

        vec3 deepCore = vec3(0.06, 0.34, 0.62) * (0.65 + 0.35 * vInstCol);
        vec3 midFrost = mix(deepCore, vInstCol * 1.15, 0.48 + 0.32 * vUv.y);
        vec3 rimFrost = vec3(0.86, 0.97, 1.0);

        vec3 col = mix(midFrost, rimFrost, fresnel * 0.88 + facetGlow);
        col += vec3(0.4, 0.85, 1.0) * smoothstep(0.75, 1.0, vUv.y) * 0.45;

        float alpha = clamp(0.62 + fresnel * 0.36 + vUv.y * 0.14, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Custom GLSL Crisp Radial Shockwave / Targeting Ring Shader (supports InstancedMesh + instanceColor).
 * Keeps ring thickness crisp and glowing regardless of world scale.
 */
export function createShockwaveRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vInstCol;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vInstCol = instanceColor;
        #else
          vInstCol = vec3(1.0, 0.7, 0.3);
        #endif
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * localPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vInstCol;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);

        float crest = smoothstep(0.085, 0.0, abs(r - 0.91));
        float wake = smoothstep(0.56, 0.91, r) * (1.0 - smoothstep(0.91, 1.0, r)) * 0.42;
        float shimmer = 0.78 + 0.22 * sin(ang * 16.0 + uTime * 8.0);

        float alpha = clamp((crest * 0.95 + wake) * shimmer, 0.0, 0.92);
        if (alpha < 0.015) discard;
        vec3 col = mix(vInstCol, vec3(1.0, 0.98, 0.9), crest * 0.55);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Custom GLSL Scrolling Energy Pillar Shader (soft edges, no harsh cylinder borders).
 */
export function createEnergyBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec2 vUv;
      varying vec3 vInstCol;

      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vInstCol = instanceColor;
        #else
          vInstCol = vec3(1.0, 0.8, 0.4);
        #endif

        vec4 localPos = vec4(position, 1.0);
        vec3 localNorm = normal;
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
          localNorm = mat3(instanceMatrix) * localNorm;
        #endif

        vec4 worldPos = modelMatrix * localPos;
        vWorldNormal = normalize(mat3(modelMatrix) * localNorm);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec2 vUv;
      varying vec3 vInstCol;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        // Core-bright radial falloff eliminates hard cylinder silhouette edges
        float facing = abs(dot(n, v));
        float radialFade = pow(clamp(facing, 0.0, 1.0), 1.45);

        float scroll1 = 0.5 + 0.5 * sin(vUv.x * 25.1327 - uTime * 7.5 + vUv.y * 9.0);
        float scroll2 = 0.5 + 0.5 * cos(vUv.x * 43.9822 + uTime * 11.0 - vUv.y * 14.0);
        float streaks = 0.45 + 0.55 * (scroll1 * 0.65 + scroll2 * 0.35);

        float vertFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float intensity = radialFade * vertFade * streaks;

        vec3 col = mix(vInstCol, vec3(1.0, 0.98, 0.92), pow(radialFade, 2.2) * 0.55);
        gl_FragColor = vec4(col * 1.4, clamp(intensity * 0.92, 0.0, 0.95));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Generates soft radial billow cloud texture for volumetric smoke, dust, heal & frost mist particles.
 */
export function createSoftCloudTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 64, y: 64, r: 52, a: 0.62 },
    { x: 48, y: 56, r: 34, a: 0.45 },
    { x: 80, y: 58, r: 32, a: 0.45 },
    { x: 62, y: 44, r: 30, a: 0.42 },
    { x: 56, y: 78, r: 32, a: 0.38 },
    { x: 74, y: 76, r: 30, a: 0.36 },
  ];
  for (const pf of puffs) {
    const g = ctx.createRadialGradient(pf.x, pf.y, 2, pf.x, pf.y, pf.r);
    g.addColorStop(0, `rgba(255,255,255,${pf.a})`);
    g.addColorStop(0.45, `rgba(255,255,255,${pf.a * 0.52})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates radial charred blast crater / organic ground decal texture (no hard circle edges).
 */
export function createDecalTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.76, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Add organic radial splat streaks
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.19;
    const len = 34 + (i % 4) * 7;
    ctx.lineWidth = 2.5 + (i % 3) * 1.4;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14);
    ctx.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ExplosionInstance {
  group: THREE.Group;
  fireball: THREE.Mesh;
  fireballMat: THREE.ShaderMaterial;
  shockDome: THREE.Mesh;
  shockDomeMat: THREE.ShaderMaterial;
  blastWave: THREE.Mesh;
  blastWaveMat: THREE.ShaderMaterial;
}

interface FrostFieldInstance {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

interface MeteorVisualInstance {
  group: THREE.Group;
  core: THREE.Mesh;
  coreMat: THREE.ShaderMaterial;
  tail: THREE.Mesh;
  tailMat: THREE.MeshBasicMaterial;
}

const EXPLOSION_FIREBALL_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uProg;
  varying vec3 vLocalPos;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  varying float vNoise;

  float turb(vec3 p) {
    float n = sin(p.x * 2.6 + uTime * 6.5) * cos(p.y * 2.8 - uTime * 5.6) * sin(p.z * 2.7 + uTime * 5.1);
    n += 0.55 * sin(p.x * 5.4 - uTime * 9.5) * cos(p.y * 5.1 + uTime * 8.0);
    n += 0.28 * cos(p.z * 9.8 + p.x * 8.4 - uTime * 12.5);
    return n * 0.54;
  }

  void main() {
    float n = turb(position * 1.6);
    vNoise = n;
    vLocalPos = position;

    float dispAmp = mix(0.14, 0.36, uProg);
    vec3 displaced = position + normal * (n * dispAmp);

    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    vNormalDir = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const EXPLOSION_FIREBALL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uProg;
  uniform vec3 uOuterColor;
  uniform vec3 uCoreColor;
  varying vec3 vLocalPos;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  varying float vNoise;

  float fbmDetail(vec3 p) {
    float a = sin(p.x * 3.4 + uTime * 3.2) * cos(p.y * 3.7 - uTime * 2.9) * sin(p.z * 3.5 + uTime * 2.4);
    float b = sin(p.x * 7.2 - uTime * 5.1 + p.z * 2.1) * cos(p.y * 6.8 + uTime * 4.4);
    float c = cos(p.z * 13.5 + p.x * 11.2 - uTime * 7.3) * sin(p.y * 12.1);
    return (a * 0.55 + b * 0.3 + c * 0.15);
  }

  void main() {
    vec3 n = normalize(vNormalDir);
    vec3 v = normalize(vViewDir);
    float centerDot = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(1.0 - centerDot, 1.6);

    float detail = fbmDetail(vLocalPos * 1.85);
    float turbField = vNoise * 0.45 + detail * 0.72;

    // Sharp temperature gradient: blazing white core -> rich plasma -> cooling crimson/amber -> dark soot crust
    float heat = clamp((1.0 - uProg * 1.08) * 1.02 + turbField * 0.62 - fresnel * 0.38, -0.2, 1.45);

    vec3 soot = vec3(0.06, 0.045, 0.04);
    vec3 darkFlame = uOuterColor * 0.52;
    vec3 brightFlame = uOuterColor * 1.25;
    vec3 coreHot = mix(uOuterColor, uCoreColor, 0.88);

    vec3 col = soot;
    col = mix(col, darkFlame, smoothstep(0.04, 0.32, heat));
    col = mix(col, brightFlame, smoothstep(0.32, 0.66, heat));
    col = mix(col, coreHot, smoothstep(0.66, 1.04, heat));

    // Organic smoky dissolution toward end of life
    float dissolveMask = smoothstep(uProg * 1.05 - 0.3, uProg * 1.05 + 0.16, 0.58 + turbField * 0.55 + centerDot * 0.22);
    float fade = (1.0 - smoothstep(0.62, 1.0, uProg)) * dissolveMask;
    float alpha = clamp(fade * (0.58 + 0.42 * centerDot), 0.0, 0.96);
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

const BLAST_DOME_VERT = /* glsl */ `
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalDir = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const BLAST_DOME_FRAG = /* glsl */ `
  uniform float uProg;
  uniform vec3 uColor;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  varying vec2 vUv;
  void main() {
    float ndv = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
    float rim = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.2);
    float fade = 1.0 - smoothstep(0.12, 1.0, uProg);
    float alpha = clamp((rim * 0.92 + 0.08) * fade * smoothstep(0.0, 0.15, vUv.y), 0.0, 0.88);
    gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.97, 0.9), rim * 0.5), alpha);
  }
`;

const BLAST_WAVE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BLAST_WAVE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uProg;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);

    float waveFront = mix(0.18, 0.94, pow(uProg, 0.62));
    float ringNoise = 0.04 * sin(ang * 14.0 + uTime * 9.0) + 0.025 * cos(ang * 23.0 - uTime * 13.0);
    float ringDist = abs(r - (waveFront + ringNoise));
    float ringBand = smoothstep(0.14, 0.0, ringDist);

    // Secondary turbulent flame wisps inside blast radius
    float rays = 0.5 + 0.5 * sin(ang * 18.0 + r * 8.0 - uTime * 12.0);
    float innerGlow = smoothstep(waveFront, 0.0, r) * (0.25 + 0.45 * rays) * (1.0 - uProg);

    float fade = 1.0 - smoothstep(0.35, 1.0, uProg);
    float alpha = clamp((ringBand * 0.92 + innerGlow * 0.48) * fade, 0.0, 0.92);
    vec3 col = mix(uColor, vec3(1.0, 0.96, 0.82), ringBand * 0.68);
    gl_FragColor = vec4(col, alpha);
  }
`;

const FROST_FIELD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FROST_FIELD_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uProg;
  varying vec2 vUv;

  vec2 hash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
  }

  // Cellular Voronoi distance to edge for cracked glacier veins
  float voronoiCrack(vec2 x) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    float md = 8.0;
    float md2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = hash22(n + g);
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < md) {
          md2 = md;
          md = d;
        } else if (d < md2) {
          md2 = d;
        }
      }
    }
    return sqrt(md2) - sqrt(md);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.y, p.x);

    // Rapid radial freeze expansion during first 12% of duration
    float expandR = smoothstep(0.0, 0.14, uProg);
    float edgeNoise = 0.09 * sin(ang * 9.0 + 1.2) + 0.055 * cos(ang * 17.0 - 0.7) + 0.03 * sin(ang * 29.0);
    float effR = r / max(0.08, expandR);
    float mask = 1.0 - smoothstep(0.68 + edgeNoise, 0.96 + edgeNoise, effR);
    if (mask < 0.01) discard;

    float cracks = voronoiCrack(p * 6.5);
    float vein = 1.0 - smoothstep(0.015, 0.11, cracks);
    float frostRays = pow(0.5 + 0.5 * sin(ang * 24.0 + r * 10.0), 3.0) * (1.0 - r);
    float shimmer = 0.5 + 0.5 * sin(p.x * 16.0 - p.y * 14.0 + uTime * 2.8);

    vec3 glacierBase = vec3(0.05, 0.38, 0.64);
    vec3 icyCyan = vec3(0.42, 0.90, 1.0);
    vec3 snowWhite = vec3(0.92, 0.98, 1.0);

    vec3 col = mix(glacierBase, icyCyan, (1.0 - r * 0.75) * 0.65 + frostRays * 0.45);
    col = mix(col, snowWhite, vein * 0.85 + shimmer * 0.16);

    float fadeOut = 1.0 - smoothstep(0.68, 1.0, uProg);
    float alpha = clamp(mask * (0.48 + vein * 0.46 + frostRays * 0.24) * fadeOut, 0.0, 0.92);
    gl_FragColor = vec4(col, alpha);
  }
`;

export class ThreeSpellVfxManager {
  readonly group = new THREE.Group();

  private explosions: ExplosionInstance[] = [];
  private frostFields: FrostFieldInstance[] = [];
  private meteors: MeteorVisualInstance[] = [];
  private fireballGeo: THREE.IcosahedronGeometry;
  private domeGeo: THREE.SphereGeometry;
  private quadGeo: THREE.PlaneGeometry;
  private tailGeo: THREE.ConeGeometry;
  private disposables: { dispose: () => void }[] = [];

  constructor() {
    this.fireballGeo = new THREE.IcosahedronGeometry(1, 3);
    this.domeGeo = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadGeo.rotateX(-Math.PI / 2);
    this.tailGeo = new THREE.ConeGeometry(1, 3.8, 14, 1, true);
    this.tailGeo.rotateX(Math.PI);
    this.tailGeo.translate(0, 1.9, 0);
    this.disposables.push(this.fireballGeo, this.domeGeo, this.quadGeo, this.tailGeo);

    // Pre-allocate 14 pooled explosion shader assemblies
    for (let i = 0; i < 14; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const fireballMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uProg: { value: 0 },
          uOuterColor: { value: new THREE.Color(0xf97316) },
          uCoreColor: { value: new THREE.Color(0xfffbeb) },
        },
        vertexShader: EXPLOSION_FIREBALL_VERT,
        fragmentShader: EXPLOSION_FIREBALL_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const fireball = new THREE.Mesh(this.fireballGeo, fireballMat);

      const shockDomeMat = new THREE.ShaderMaterial({
        uniforms: {
          uProg: { value: 0 },
          uColor: { value: new THREE.Color(0xf97316) },
        },
        vertexShader: BLAST_DOME_VERT,
        fragmentShader: BLAST_DOME_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const shockDome = new THREE.Mesh(this.domeGeo, shockDomeMat);

      const blastWaveMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uProg: { value: 0 },
          uColor: { value: new THREE.Color(0xf97316) },
        },
        vertexShader: BLAST_WAVE_VERT,
        fragmentShader: BLAST_WAVE_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const blastWave = new THREE.Mesh(this.quadGeo, blastWaveMat);
      blastWave.position.y = 2.0;

      group.add(blastWave, shockDome, fireball);
      this.group.add(group);
      this.explosions.push({
        group,
        fireball,
        fireballMat,
        shockDome,
        shockDomeMat,
        blastWave,
        blastWaveMat,
      });
      this.disposables.push(fireballMat, shockDomeMat, blastWaveMat);
    }

    // Pre-allocate 6 pooled Voronoi frost ground fields
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uProg: { value: 0 },
        },
        vertexShader: FROST_FIELD_VERT,
        fragmentShader: FROST_FIELD_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.quadGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.frostFields.push({ mesh, mat });
      this.disposables.push(mat);
    }

    // Pre-allocate 12 pooled turbulent plasma meteors with trailing fire wakes
    for (let i = 0; i < 12; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const coreMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uProg: { value: 0.14 },
          uOuterColor: { value: new THREE.Color(0xf97316) },
          uCoreColor: { value: new THREE.Color(0xfffbeb) },
        },
        vertexShader: EXPLOSION_FIREBALL_VERT,
        fragmentShader: EXPLOSION_FIREBALL_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const core = new THREE.Mesh(this.fireballGeo, coreMat);
      core.scale.setScalar(16);

      const tailMat = new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const tail = new THREE.Mesh(this.tailGeo, tailMat);
      tail.scale.set(14, 18, 14);
      tail.position.y = 4;

      group.add(tail, core);
      this.group.add(group);
      this.meteors.push({ group, core, coreMat, tail, tailMat });
      this.disposables.push(coreMat, tailMat);
    }
  }

  update(
    explosions: ExplosionVfx[],
    frostFields: FrostFieldVfx[],
    meteors: MeteorVfx[],
    elapsedSec: number,
    heightFn: (x: number, z: number) => number
  ) {
    // 1. Update Volumetric Fireball Explosions + Shock Domes + Blast Waves
    for (let i = 0; i < this.explosions.length; i++) {
      const inst = this.explosions[i];
      const ex = explosions[i];
      if (!ex) {
        inst.group.visible = false;
        continue;
      }
      inst.group.visible = true;
      const gy = heightFn(ex.x, ex.y);
      const prog = Math.min(1, Math.max(0, 1 - ex.life / ex.maxLife));

      inst.group.position.set(ex.x, gy, ex.y);

      // Fireball expands sharply at blast onset then rises slightly as buoyant plume
      const fbRadius = ex.radius * (0.16 + 0.34 * Math.pow(prog, 0.34));
      inst.fireball.position.y = ex.z + fbRadius * 0.48 + prog * 22;
      inst.fireball.scale.set(fbRadius, fbRadius * (0.9 + prog * 0.34), fbRadius);
      inst.fireballMat.uniforms.uTime.value = elapsedSec;
      inst.fireballMat.uniforms.uProg.value = prog;
      inst.fireballMat.uniforms.uOuterColor.value.set(ex.color);
      inst.fireballMat.uniforms.uCoreColor.value.set(ex.coreColor);

      // Shock dome shoots outward faster than the fireball
      const domeProg = Math.min(1, prog * 1.85);
      inst.shockDome.visible = domeProg < 0.99;
      if (inst.shockDome.visible) {
        const domeR = ex.radius * (0.22 + 0.95 * Math.pow(domeProg, 0.55));
        inst.shockDome.scale.set(domeR, domeR * 0.72, domeR);
        inst.shockDomeMat.uniforms.uProg.value = domeProg;
        inst.shockDomeMat.uniforms.uColor.value.set(ex.color);
      }

      // Ground radial blast shockwave
      const waveProg = Math.min(1, prog * 1.45);
      inst.blastWave.visible = waveProg < 0.99;
      if (inst.blastWave.visible) {
        inst.blastWave.scale.setScalar(ex.radius * 1.15);
        inst.blastWaveMat.uniforms.uTime.value = elapsedSec;
        inst.blastWaveMat.uniforms.uProg.value = waveProg;
        inst.blastWaveMat.uniforms.uColor.value.set(ex.color);
      }
    }

    // 2. Update Sub-Zero Voronoi Permafrost Ground Fields
    for (let i = 0; i < this.frostFields.length; i++) {
      const inst = this.frostFields[i];
      const ff = frostFields[i];
      if (!ff) {
        inst.mesh.visible = false;
        continue;
      }
      inst.mesh.visible = true;
      const gy = heightFn(ff.x, ff.y);
      const prog = Math.min(1, Math.max(0, 1 - ff.life / ff.maxLife));
      inst.mesh.position.set(ff.x, gy + 1.9, ff.y);
      inst.mesh.scale.setScalar(ff.radius);
      inst.mat.uniforms.uTime.value = elapsedSec;
      inst.mat.uniforms.uProg.value = prog;
    }

    // 3. Update Falling Turbulent Plasma Meteors
    for (let i = 0; i < this.meteors.length; i++) {
      const inst = this.meteors[i];
      const m = meteors[i];
      if (!m || m.exploded) {
        inst.group.visible = false;
        continue;
      }
      inst.group.visible = true;
      const gy = heightFn(m.x, m.y);
      inst.group.position.set(m.x, gy + m.z, m.y);
      inst.core.rotation.set(elapsedSec * 2.4, elapsedSec * 3.2, 0);
      inst.coreMat.uniforms.uTime.value = elapsedSec;
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
