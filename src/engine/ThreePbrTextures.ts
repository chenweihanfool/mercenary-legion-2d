import * as THREE from 'three';

export interface PbrMapPair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
}

export interface PbrTextureSuite {
  armor: PbrMapPair;
  shield: PbrMapPair;
  cloth: PbrMapPair;
  stone: PbrMapPair;
  wood: PbrMapPair;
  canvas: PbrMapPair;
}

let cachedSuite: PbrTextureSuite | null = null;

function hash2d(x: number, y: number, seed = 1337): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function makeLinearTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  srgb = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

function makeTriple(
  size: number,
  drawColor: (ctx: CanvasRenderingContext2D, s: number) => void,
  drawBump: (ctx: CanvasRenderingContext2D, s: number) => void,
  drawRough: (ctx: CanvasRenderingContext2D, s: number) => void,
  drawMetal?: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1
): PbrMapPair {
  const [cCol, ctxCol] = makeCanvas(size);
  drawColor(ctxCol, size);

  const [cBmp, ctxBmp] = makeCanvas(size);
  drawBump(ctxBmp, size);

  const [cRgh, ctxRgh] = makeCanvas(size);
  drawRough(ctxRgh, size);

  let metalnessMap: THREE.CanvasTexture | undefined;
  if (drawMetal) {
    const [cMet, ctxMet] = makeCanvas(size);
    drawMetal(ctxMet, size);
    metalnessMap = makeLinearTex(cMet, repeatX, repeatY, false);
  }

  return {
    map: makeLinearTex(cCol, repeatX, repeatY, true),
    bumpMap: makeLinearTex(cBmp, repeatX, repeatY, false),
    roughnessMap: makeLinearTex(cRgh, repeatX, repeatY, false),
    metalnessMap,
  };
}

function buildArmorPair(): PbrMapPair {
  type Pass = 'col' | 'bmp' | 'rgh' | 'met';
  const paint = (ctx: CanvasRenderingContext2D, s: number, pass: Pass) => {
    // Forged steel base: medium-bright cold steel albedo, neutral bump, ~0.34 rough, high metal
    ctx.fillStyle =
      pass === 'col'
        ? '#aeb6c2'
        : pass === 'bmp'
        ? '#929292'
        : pass === 'rgh'
        ? '#585858' // ~0.34 roughness
        : '#eaeaea'; // ~0.92 metalness
    ctx.fillRect(0, 0, s, s);

    // Subtle hammered iron mottling (breaks flat CGI look)
    for (let i = 0; i < 160; i++) {
      const x = hash2d(i, 1, 7) * s;
      const y = hash2d(i, 2, 7) * s;
      const r = 6 + hash2d(i, 3, 7) * 14;
      const dark = i % 2 === 0;
      ctx.fillStyle =
        pass === 'col'
          ? dark
            ? 'rgba(55,62,72,0.16)'
            : 'rgba(225,232,240,0.14)'
          : pass === 'bmp'
          ? dark
            ? 'rgba(50,50,50,0.22)'
            : 'rgba(215,215,215,0.20)'
          : pass === 'rgh'
          ? dark
            ? 'rgba(130,130,130,0.24)'
            : 'rgba(35,35,35,0.24)'
          : 'rgba(235,235,235,0.1)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Battle-worn sword nicks & grazing scratches (bright raw steel + low roughness!)
    for (let i = 0; i < 320; i++) {
      const x = hash2d(i, 11, 29) * s;
      const y = hash2d(i, 12, 29) * s;
      const l = 7 + hash2d(i, 13, 29) * 24;
      const ang = (hash2d(i, 14, 29) - 0.5) * 1.1;
      const isDeepGash = i % 7 === 0;
      ctx.strokeStyle =
        pass === 'col'
          ? isDeepGash
            ? 'rgba(242,246,252,0.52)'
            : 'rgba(70,76,86,0.28)'
          : pass === 'bmp'
          ? isDeepGash
            ? 'rgba(28,28,28,0.68)'
            : 'rgba(220,220,220,0.24)'
          : pass === 'rgh'
          ? isDeepGash
            ? 'rgba(28,28,28,0.65)' // exposed fresh shiny scratch
            : 'rgba(120,120,120,0.24)'
          : isDeepGash
          ? 'rgba(255,255,255,0.6)'
          : 'rgba(210,210,210,0.25)';
      ctx.lineWidth = isDeepGash ? 1.5 : 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * l, y + Math.sin(ang) * l);
      ctx.stroke();
    }

    // Laminated plate bands, oil-quenched crevices & beveled edge highlights + rivets
    for (let y = 32; y < s; y += 64) {
      // Dark oil/soot seam AO
      ctx.fillStyle =
        pass === 'col'
          ? 'rgba(28,32,38,0.72)'
          : pass === 'bmp'
          ? 'rgba(24,24,24,0.8)'
          : pass === 'rgh'
          ? 'rgba(195,195,195,0.75)' // gritty oil seam ~0.76 rough
          : 'rgba(75,75,75,0.65)'; // soot reduces metallic glare in seam
      ctx.fillRect(0, y, s, 5);

      // Polished wear edge along plate lip
      ctx.fillStyle =
        pass === 'col'
          ? 'rgba(236,242,248,0.48)'
          : pass === 'bmp'
          ? 'rgba(245,245,245,0.62)'
          : pass === 'rgh'
          ? 'rgba(32,32,32,0.68)'
          : 'rgba(255,255,255,0.5)';
      ctx.fillRect(0, y + 5, s, 2.5);

      for (let x = 16; x < s; x += 32) {
        ctx.fillStyle =
          pass === 'col'
            ? '#dce3ec'
            : pass === 'bmp'
            ? '#efefef'
            : pass === 'rgh'
            ? '#323232'
            : '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y - 8, 3.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Lower hem mud splatter & oxidation patina
    const mudGrad = ctx.createLinearGradient(0, s * 0.68, 0, s);
    mudGrad.addColorStop(0, 'rgba(0,0,0,0)');
    mudGrad.addColorStop(
      1,
      pass === 'col'
        ? 'rgba(58,46,35,0.52)'
        : pass === 'bmp'
        ? 'rgba(120,120,120,0.22)'
        : pass === 'rgh'
        ? 'rgba(225,225,225,0.82)'
        : 'rgba(40,40,40,0.78)'
    );
    ctx.fillStyle = mudGrad;
    ctx.fillRect(0, s * 0.68, s, s * 0.32);

    // Chainmail rings along lower skirt
    ctx.strokeStyle =
      pass === 'col'
        ? 'rgba(82,92,106,0.52)'
        : pass === 'bmp'
        ? 'rgba(45,45,45,0.55)'
        : pass === 'rgh'
        ? 'rgba(95,95,95,0.45)'
        : 'rgba(230,230,230,0.45)';
    ctx.lineWidth = 1.2;
    for (let y = s - 56; y < s; y += 10) {
      for (let x = 6; x < s; x += 12) {
        ctx.beginPath();
        ctx.arc(x + ((y / 10) % 2) * 6, y, 4.3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  };
  return makeTriple(
    256,
    (ctx, s) => paint(ctx, s, 'col'),
    (ctx, s) => paint(ctx, s, 'bmp'),
    (ctx, s) => paint(ctx, s, 'rgh'),
    (ctx, s) => paint(ctx, s, 'met')
  );
}

function buildShieldPair(): PbrMapPair {
  type Pass = 'col' | 'bmp' | 'rgh' | 'met';
  const paint = (ctx: CanvasRenderingContext2D, s: number, pass: Pass) => {
    // Painted shield face (higher roughness, lower metal) vs battered forged iron rim & boss
    ctx.fillStyle =
      pass === 'col'
        ? '#9da7b4'
        : pass === 'bmp'
        ? '#808080'
        : pass === 'rgh'
        ? '#8a8a8a' // ~0.54 painted wood/iron coat
        : '#6c6c6c'; // ~0.42 base painted plate
    ctx.fillRect(0, 0, s, s);

    // Heavy iron border rim (high metal, lower roughness)
    ctx.strokeStyle =
      pass === 'col'
        ? '#cfd7e3'
        : pass === 'bmp'
        ? '#dcdcdc'
        : pass === 'rgh'
        ? '#3b3b3b'
        : '#f2f2f2';
    ctx.lineWidth = 24;
    ctx.strokeRect(12, 12, s - 24, s - 24);
    ctx.strokeStyle =
      pass === 'col'
        ? '#333b46'
        : pass === 'bmp'
        ? '#262626'
        : pass === 'rgh'
        ? '#b8b8b8'
        : '#555555';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, s - 48, s - 48);

    // Embossed cross + center boss
    ctx.fillStyle =
      pass === 'col'
        ? '#cbd3de'
        : pass === 'bmp'
        ? '#dadada'
        : pass === 'rgh'
        ? '#454545'
        : '#dcdcdc';
    ctx.fillRect(s * 0.5 - 14, 24, 28, s - 48);
    ctx.fillRect(24, s * 0.42 - 12, s - 48, 24);

    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.25);
    ctx.lineTo(s * 0.68, s * 0.42);
    ctx.lineTo(s * 0.5, s * 0.6);
    ctx.lineTo(s * 0.32, s * 0.42);
    ctx.closePath();
    ctx.fillStyle =
      pass === 'col'
        ? '#c7a454' // tarnished brass boss instead of bright toy yellow
        : pass === 'bmp'
        ? '#f2f2f2'
        : pass === 'rgh'
        ? '#303030'
        : '#fafafa';
    ctx.fill();

    // Sword & axe battle gashes across shield face (exposed raw steel!)
    for (let i = 0; i < 24; i++) {
      const x1 = 30 + hash2d(i, 1, 91) * (s - 60);
      const y1 = 30 + hash2d(i, 2, 91) * (s - 60);
      const ang = -0.6 + hash2d(i, 3, 91) * 1.2;
      const len = 18 + hash2d(i, 4, 91) * 44;
      ctx.strokeStyle =
        pass === 'col'
          ? 'rgba(235,241,248,0.68)'
          : pass === 'bmp'
          ? 'rgba(20,20,20,0.85)'
          : pass === 'rgh'
          ? 'rgba(30,30,30,0.85)'
          : 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
      ctx.stroke();
    }

    // Soot & mud patina around rim corners
    for (let i = 0; i < 45; i++) {
      const x = hash2d(i, 5, 31) * s;
      const y = hash2d(i, 6, 31) * s;
      const r = 8 + hash2d(i, 7, 31) * 18;
      ctx.fillStyle =
        pass === 'col'
          ? 'rgba(42,34,26,0.18)'
          : pass === 'rgh'
          ? 'rgba(210,210,210,0.22)'
          : pass === 'met'
          ? 'rgba(35,35,35,0.24)'
          : 'rgba(90,90,90,0.1)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  return makeTriple(
    256,
    (ctx, s) => paint(ctx, s, 'col'),
    (ctx, s) => paint(ctx, s, 'bmp'),
    (ctx, s) => paint(ctx, s, 'rgh'),
    (ctx, s) => paint(ctx, s, 'met')
  );
}

function buildClothPair(): PbrMapPair {
  type Pass = 'col' | 'bmp' | 'rgh';
  const paint = (ctx: CanvasRenderingContext2D, s: number, pass: Pass) => {
    ctx.fillStyle = pass === 'col' ? '#c5ccd6' : pass === 'bmp' ? '#888888' : '#dcdcdc';
    ctx.fillRect(0, 0, s, s);

    // Coarse linen weave
    ctx.strokeStyle =
      pass === 'col'
        ? 'rgba(255,255,255,0.18)'
        : pass === 'bmp'
        ? 'rgba(195,195,195,0.34)'
        : 'rgba(245,245,245,0.24)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 5) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, s);
      ctx.moveTo(0, i);
      ctx.lineTo(s, i);
      ctx.stroke();
    }

    // Heavy drapery folds + mud-stained bottom hem
    for (let x = 0; x < s; x += 42) {
      const grad = ctx.createLinearGradient(x, 0, x + 42, 0);
      grad.addColorStop(
        0,
        pass === 'col'
          ? 'rgba(15,20,28,0.28)'
          : pass === 'bmp'
          ? 'rgba(30,30,30,0.4)'
          : 'rgba(230,230,230,0.25)'
      );
      grad.addColorStop(
        0.5,
        pass === 'col'
          ? 'rgba(255,255,255,0.10)'
          : pass === 'bmp'
          ? 'rgba(220,220,220,0.22)'
          : 'rgba(195,195,195,0.2)'
      );
      grad.addColorStop(
        1,
        pass === 'col'
          ? 'rgba(15,20,28,0.28)'
          : pass === 'bmp'
          ? 'rgba(30,30,30,0.4)'
          : 'rgba(230,230,230,0.25)'
      );
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 42, s);
    }

    const hem = ctx.createLinearGradient(0, s * 0.72, 0, s);
    hem.addColorStop(0, 'rgba(0,0,0,0)');
    hem.addColorStop(1, pass === 'col' ? 'rgba(48,38,28,0.46)' : 'rgba(242,242,242,0.5)');
    ctx.fillStyle = hem;
    ctx.fillRect(0, s * 0.72, s, s * 0.28);
  };
  return makeTriple(
    256,
    (ctx, s) => paint(ctx, s, 'col'),
    (ctx, s) => paint(ctx, s, 'bmp'),
    (ctx, s) => paint(ctx, s, 'rgh')
  );
}

function buildStonePair(): PbrMapPair {
  type Pass = 'col' | 'bmp' | 'rgh';
  const paint = (ctx: CanvasRenderingContext2D, s: number, pass: Pass) => {
    ctx.fillStyle = pass === 'col' ? '#363f4b' : pass === 'bmp' ? '#2c2c2c' : '#e6e6e6';
    ctx.fillRect(0, 0, s, s);

    const rows = 4;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * 32;
      const bw = 64;
      for (let x = -offset; x < s; x += bw) {
        const shade = Math.floor(hash2d(x, r, 41) * 34) - 17;
        const base = (pass === 'bmp' ? 158 : 118) + shade;
        ctx.fillStyle =
          pass === 'col'
            ? `rgb(${base - 8},${base},${base + 10})`
            : pass === 'bmp'
            ? `rgb(${base},${base},${base})`
            : `rgb(${212 + Math.floor(shade * 0.8)},${212 + Math.floor(shade * 0.8)},${212 + Math.floor(shade * 0.8)})`;
        ctx.fillRect(x + 3, r * rh + 3, bw - 6, rh - 6);

        ctx.fillStyle =
          pass === 'col'
            ? 'rgba(255,255,255,0.12)'
            : pass === 'bmp'
            ? 'rgba(235,235,235,0.34)'
            : 'rgba(175,175,175,0.28)';
        ctx.fillRect(x + 3, r * rh + 3, bw - 6, 4);
      }
    }

    // Weathering moss/soot speckles & cracks
    for (let i = 0; i < 420; i++) {
      const x = hash2d(i, 3, 53) * s;
      const y = hash2d(i, 4, 53) * s;
      ctx.fillStyle =
        pass === 'col'
          ? i % 5 === 0
            ? 'rgba(54,70,45,0.26)'
            : 'rgba(22,26,34,0.32)'
          : pass === 'bmp'
          ? 'rgba(30,30,30,0.42)'
          : 'rgba(235,235,235,0.32)';
      ctx.fillRect(x, y, 2 + (i % 3), 2);
    }
  };
  return makeTriple(
    256,
    (ctx, s) => paint(ctx, s, 'col'),
    (ctx, s) => paint(ctx, s, 'bmp'),
    (ctx, s) => paint(ctx, s, 'rgh'),
    undefined,
    2,
    2
  );
}

function buildWoodPair(): PbrMapPair {
  type Pass = 'col' | 'bmp' | 'rgh';
  const paint = (ctx: CanvasRenderingContext2D, s: number, pass: Pass) => {
    ctx.fillStyle = pass === 'col' ? '#6d4421' : pass === 'bmp' ? '#929292' : '#d2d2d2';
    ctx.fillRect(0, 0, s, s);

    const planks = 6;
    const ph = s / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      const shade = Math.floor(hash2d(p, 1, 77) * 26) - 13;
      ctx.fillStyle =
        pass === 'col'
          ? `rgb(${112 + shade},${70 + Math.round(shade * 0.6)},${36 + Math.round(shade * 0.4)})`
          : pass === 'bmp'
          ? `rgb(${150 + shade},${150 + shade},${150 + shade})`
          : `rgb(${205 - shade},${205 - shade},${205 - shade})`;
      ctx.fillRect(0, y + 2, s, ph - 3);

      ctx.strokeStyle =
        pass === 'col'
          ? 'rgba(38,18,6,0.42)'
          : pass === 'bmp'
          ? 'rgba(52,52,52,0.36)'
          : 'rgba(235,235,235,0.28)';
      ctx.lineWidth = 1.2;
      for (let g = 0; g < 6; g++) {
        const gy = y + 6 + ((g * 7) % Math.max(8, ph - 10));
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(s * 0.3, gy + 2, s * 0.7, gy - 2, s, gy);
        ctx.stroke();
      }

      ctx.fillStyle =
        pass === 'col' ? '#241106' : pass === 'bmp' ? '#202020' : '#ececec';
      ctx.fillRect(0, y, s, 2.5);
      for (const nx of [18, s - 18]) {
        ctx.fillStyle =
          pass === 'col' ? '#7a8694' : pass === 'bmp' ? '#eaeaea' : '#646464';
        ctx.beginPath();
        ctx.arc(nx, y + ph * 0.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  return makeTriple(
    256,
    (ctx, s) => paint(ctx, s, 'col'),
    (ctx, s) => paint(ctx, s, 'bmp'),
    (ctx, s) => paint(ctx, s, 'rgh')
  );
}

function buildCanvasPair(): PbrMapPair {
  type Pass = 'col' | 'bmp' | 'rgh';
  const paint = (ctx: CanvasRenderingContext2D, s: number, pass: Pass) => {
    ctx.fillStyle = pass === 'col' ? '#c8c3b8' : pass === 'bmp' ? '#9c9c9c' : '#e0e0e0';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 32) {
      ctx.fillStyle =
        pass === 'col'
          ? 'rgba(255,255,255,0.18)'
          : pass === 'bmp'
          ? 'rgba(220,220,220,0.4)'
          : 'rgba(215,215,215,0.3)';
      ctx.fillRect(x, 0, 2, s);
      ctx.fillStyle =
        pass === 'col'
          ? 'rgba(84,74,62,0.16)'
          : pass === 'bmp'
          ? 'rgba(40,40,40,0.25)'
          : 'rgba(240,240,240,0.2)';
      ctx.fillRect(x + 2, 0, 14, s);
    }
  };
  return makeTriple(
    256,
    (ctx, s) => paint(ctx, s, 'col'),
    (ctx, s) => paint(ctx, s, 'bmp'),
    (ctx, s) => paint(ctx, s, 'rgh')
  );
}

export function getPbrTextures(): PbrTextureSuite {
  if (cachedSuite) return cachedSuite;
  cachedSuite = {
    armor: buildArmorPair(),
    shield: buildShieldPair(),
    cloth: buildClothPair(),
    stone: buildStonePair(),
    wood: buildWoodPair(),
    canvas: buildCanvasPair(),
  };
  return cachedSuite;
}

export function buildTerrainRoughnessTexture(): THREE.CanvasTexture {
  const S = 256;
  const [canvas, ctx] = makeCanvas(S);
  const img = ctx.createImageData(S, S);
  const d = img.data;

  const periodicNoise = (x: number, y: number, period: number, seed: number) => {
    const gx = (x / S) * period;
    const gy = (y / S) * period;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const xf = gx - x0;
    const yf = gy - y0;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const mx0 = ((x0 % period) + period) % period;
    const my0 = ((y0 % period) + period) % period;
    const mx1 = (mx0 + 1) % period;
    const my1 = (my0 + 1) % period;
    const a = hash2d(mx0, my0, seed);
    const b = hash2d(mx1, my0, seed);
    const c = hash2d(mx0, my1, seed);
    const e = hash2d(mx1, my1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v;
  };

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const f1 = periodicNoise(x, y, 6, 901);
      const f2 = periodicNoise(x, y, 16, 977);
      const f3 = hash2d(x, y, 1021);
      const n = f1 * 0.56 + f2 * 0.3 + f3 * 0.14;
      // Matte dry earth/rock (185..248 -> 0.72..0.97 roughness) with natural irregular crevices
      const v = Math.max(176, Math.min(248, Math.round(180 + n * 68)));
      const idx = (y * S + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 6);
  return tex;
}

export function buildArenaEnvMap(
  renderer: THREE.WebGLRenderer,
  theme: 'plains' | 'ruins' | 'volcano',
  darkMode = false
): THREE.Texture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // High-contrast physical sky + crisp horizon specular band + dark ground hemisphere
  // (Sharp contrast between dark ground bounce and bright sky/horizon streaks creates crisp steel glints!)
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  if (darkMode || theme === 'ruins') {
    grad.addColorStop(0.0, '#101a2c');
    grad.addColorStop(0.32, '#3b506c');
    grad.addColorStop(0.47, '#b6cade'); // bright cool sky horizon band
    grad.addColorStop(0.505, '#2b323d'); // sharp horizon cutoff!
    grad.addColorStop(0.66, '#151920');
    grad.addColorStop(1.0, '#090b0e');
  } else if (theme === 'plains') {
    grad.addColorStop(0.0, '#1c4166');
    grad.addColorStop(0.30, '#5a8ab5');
    grad.addColorStop(0.465, '#f2ecd8'); // bright sunlit horizon haze
    grad.addColorStop(0.505, '#3b422a'); // sharp earth cutoff!
    grad.addColorStop(0.68, '#1e2517');
    grad.addColorStop(1.0, '#0c1009');
  } else {
    grad.addColorStop(0.0, '#180908');
    grad.addColorStop(0.32, '#5a2214');
    grad.addColorStop(0.465, '#f5a55d'); // smoky ember horizon band
    grad.addColorStop(0.505, '#29120c'); // dark volcanic basalt ground
    grad.addColorStop(0.68, '#140906');
    grad.addColorStop(1.0, '#080403');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Anisotropic sky cloud & reflection ribbons for metallic surface variation
  for (let i = 0; i < 28; i++) {
    const cx = hash2d(i, 1, 303) * W;
    const cy = 48 + hash2d(i, 2, 303) * (H * 0.40);
    const rw = 90 + hash2d(i, 3, 303) * 260;
    const rh = 8 + hash2d(i, 4, 303) * 24;
    const cGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw * 0.5);
    cGrad.addColorStop(0, theme === 'volcano' ? 'rgba(255, 200, 140, 0.36)' : 'rgba(255, 255, 255, 0.42)');
    cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, rh / rw);
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.arc(0, 0, rw * 0.5, 0, Math.PI * 2);
    ctx.restore();
    ctx.fill();
  }

  // Razor-sharp key sun specular hotspot + secondary rim reflection band
  const sunX = 680;
  const sunY = 128;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  sunGrad.addColorStop(0.0, 'rgba(255, 253, 245, 1.0)');
  sunGrad.addColorStop(0.16, 'rgba(255, 245, 214, 0.92)');
  sunGrad.addColorStop(0.45, theme === 'volcano' ? 'rgba(251, 146, 60, 0.45)' : 'rgba(254, 240, 185, 0.38)');
  sunGrad.addColorStop(1.0, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, W, H);

  // Cool sky rim strip on opposite azimuth so blade bevels catch dual-tone metallic highlights
  const rimX = 180;
  const rimY = 175;
  const rimGrad = ctx.createRadialGradient(rimX, rimY, 6, rimX, rimY, 145);
  rimGrad.addColorStop(0, theme === 'volcano' ? 'rgba(253, 186, 116, 0.58)' : 'rgba(186, 230, 253, 0.65)');
  rimGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle warm ground firelight bounce near horizon in volcano / ruins
  if (theme === 'volcano' || theme === 'ruins') {
    const fireGrad = ctx.createLinearGradient(0, H * 0.52, 0, H * 0.72);
    fireGrad.addColorStop(0, theme === 'volcano' ? 'rgba(234, 88, 12, 0.42)' : 'rgba(217, 119, 6, 0.16)');
    fireGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fireGrad;
    ctx.fillRect(0, H * 0.52, W, H * 0.2);
  }

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();

  return envRT.texture;
}
