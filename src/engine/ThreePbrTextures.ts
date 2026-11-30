import * as THREE from 'three';

export interface PbrMapPair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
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

function makePair(
  size: number,
  drawColor: (ctx: CanvasRenderingContext2D, s: number) => void,
  drawBump: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1
): PbrMapPair {
  const cCol = document.createElement('canvas');
  cCol.width = size;
  cCol.height = size;
  const ctxCol = cCol.getContext('2d')!;
  drawColor(ctxCol, size);

  const cBmp = document.createElement('canvas');
  cBmp.width = size;
  cBmp.height = size;
  const ctxBmp = cBmp.getContext('2d')!;
  drawBump(ctxBmp, size);

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(cBmp);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

function buildArmorPair(): PbrMapPair {
  const paint = (ctx: CanvasRenderingContext2D, s: number, isBump: boolean) => {
    ctx.fillStyle = isBump ? '#9a9a9a' : '#d8dde6';
    ctx.fillRect(0, 0, s, s);

    // Hammered steel grain & fine battle scratches
    for (let i = 0; i < 420; i++) {
      const x = (i * 73) % s;
      const y = (i * 137) % s;
      const l = 6 + (i % 18);
      ctx.strokeStyle = isBump
        ? i % 2 === 0
          ? 'rgba(220,220,220,0.22)'
          : 'rgba(60,60,60,0.28)'
        : i % 2 === 0
        ? 'rgba(255,255,255,0.24)'
        : 'rgba(90,100,115,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + l, y + (i % 5) - 2);
      ctx.stroke();
    }

    // Horizontal laminated armor plate bands + rivets
    for (let y = 32; y < s; y += 64) {
      ctx.fillStyle = isBump ? 'rgba(30,30,30,0.65)' : 'rgba(55,65,81,0.45)';
      ctx.fillRect(0, y, s, 4);
      ctx.fillStyle = isBump ? 'rgba(240,240,240,0.55)' : 'rgba(255,255,255,0.35)';
      ctx.fillRect(0, y + 4, s, 2);

      for (let x = 16; x < s; x += 32) {
        ctx.fillStyle = isBump ? '#efefef' : '#f1f5f9';
        ctx.beginPath();
        ctx.arc(x, y - 8, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Chainmail micro-rings along lower third
    ctx.strokeStyle = isBump ? 'rgba(45,45,45,0.45)' : 'rgba(100,116,139,0.42)';
    ctx.lineWidth = 1.2;
    for (let y = s - 56; y < s; y += 10) {
      for (let x = 6; x < s; x += 12) {
        ctx.beginPath();
        ctx.arc(x + ((y / 10) % 2) * 6, y, 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  };
  return makePair(
    256,
    (ctx, s) => paint(ctx, s, false),
    (ctx, s) => paint(ctx, s, true)
  );
}

function buildShieldPair(): PbrMapPair {
  const paint = (ctx: CanvasRenderingContext2D, s: number, isBump: boolean) => {
    ctx.fillStyle = isBump ? '#808080' : '#cfd8e3';
    ctx.fillRect(0, 0, s, s);

    // Metallic rim border
    ctx.strokeStyle = isBump ? '#dcdcdc' : '#e2e8f0';
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, s - 22, s - 22);
    ctx.strokeStyle = isBump ? '#303030' : '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(22, 22, s - 44, s - 44);

    // Embossed heraldic cross + center diamond boss
    ctx.fillStyle = isBump ? '#dadada' : '#f8fafc';
    ctx.fillRect(s * 0.5 - 14, 24, 28, s - 48);
    ctx.fillRect(24, s * 0.42 - 12, s - 48, 24);

    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.25);
    ctx.lineTo(s * 0.68, s * 0.42);
    ctx.lineTo(s * 0.5, s * 0.6);
    ctx.lineTo(s * 0.32, s * 0.42);
    ctx.closePath();
    ctx.fillStyle = isBump ? '#f2f2f2' : '#fef08a';
    ctx.fill();

    // Corner rivets
    for (const rx of [32, s - 32]) {
      for (const ry of [32, s - 32]) {
        ctx.fillStyle = isBump ? '#ffffff' : '#f1f5f9';
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  return makePair(
    256,
    (ctx, s) => paint(ctx, s, false),
    (ctx, s) => paint(ctx, s, true)
  );
}

function buildClothPair(): PbrMapPair {
  const paint = (ctx: CanvasRenderingContext2D, s: number, isBump: boolean) => {
    ctx.fillStyle = isBump ? '#888888' : '#e2e8f0';
    ctx.fillRect(0, 0, s, s);

    // Woven crosshatch thread
    ctx.strokeStyle = isBump ? 'rgba(190,190,190,0.32)' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, s);
      ctx.moveTo(0, i);
      ctx.lineTo(s, i);
      ctx.stroke();
    }

    // Vertical drapery folds
    for (let x = 0; x < s; x += 42) {
      const grad = ctx.createLinearGradient(x, 0, x + 42, 0);
      grad.addColorStop(0, isBump ? 'rgba(30,30,30,0.38)' : 'rgba(15,23,42,0.22)');
      grad.addColorStop(0.5, isBump ? 'rgba(220,220,220,0.22)' : 'rgba(255,255,255,0.12)');
      grad.addColorStop(1, isBump ? 'rgba(30,30,30,0.38)' : 'rgba(15,23,42,0.22)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 42, s);
    }
  };
  return makePair(
    256,
    (ctx, s) => paint(ctx, s, false),
    (ctx, s) => paint(ctx, s, true)
  );
}

function buildStonePair(): PbrMapPair {
  const paint = (ctx: CanvasRenderingContext2D, s: number, isBump: boolean) => {
    ctx.fillStyle = isBump ? '#3a3a3a' : '#475569';
    ctx.fillRect(0, 0, s, s);

    const rows = 4;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * 32;
      const bw = 64;
      for (let x = -offset; x < s; x += bw) {
        const shade = ((r * 17 + Math.abs(x)) % 30) - 15;
        const base = isBump ? 155 + shade : 140 + shade;
        ctx.fillStyle = isBump
          ? `rgb(${base},${base},${base})`
          : `rgb(${base - 12},${base},${base + 14})`;
        ctx.fillRect(x + 3, r * rh + 3, bw - 6, rh - 6);

        // Beveled stone top highlight
        ctx.fillStyle = isBump ? 'rgba(235,235,235,0.35)' : 'rgba(255,255,255,0.16)';
        ctx.fillRect(x + 3, r * rh + 3, bw - 6, 4);
      }
    }

    // Weathering speckles
    for (let i = 0; i < 300; i++) {
      const x = (i * 89) % s;
      const y = (i * 53) % s;
      ctx.fillStyle = isBump ? 'rgba(40,40,40,0.35)' : 'rgba(30,41,59,0.28)';
      ctx.fillRect(x, y, 2, 2);
    }
  };
  return makePair(
    256,
    (ctx, s) => paint(ctx, s, false),
    (ctx, s) => paint(ctx, s, true),
    2,
    2
  );
}

function buildWoodPair(): PbrMapPair {
  const paint = (ctx: CanvasRenderingContext2D, s: number, isBump: boolean) => {
    ctx.fillStyle = isBump ? '#929292' : '#9a5b25';
    ctx.fillRect(0, 0, s, s);

    const planks = 6;
    const ph = s / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      const shade = ((p * 23) % 24) - 12;
      ctx.fillStyle = isBump
        ? `rgb(${150 + shade},${150 + shade},${150 + shade})`
        : `rgb(${145 + shade},${88 + Math.round(shade * 0.6)},${40 + Math.round(shade * 0.4)})`;
      ctx.fillRect(0, y + 2, s, ph - 3);

      // Wood grain streaks
      ctx.strokeStyle = isBump ? 'rgba(60,60,60,0.32)' : 'rgba(69,26,3,0.35)';
      ctx.lineWidth = 1.2;
      for (let g = 0; g < 6; g++) {
        const gy = y + 6 + ((g * 7) % Math.max(8, ph - 10));
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(s * 0.3, gy + 2, s * 0.7, gy - 2, s, gy);
        ctx.stroke();
      }

      // Plank seam + iron nail heads
      ctx.fillStyle = isBump ? '#222222' : '#3b1806';
      ctx.fillRect(0, y, s, 2.5);
      for (const nx of [18, s - 18]) {
        ctx.fillStyle = isBump ? '#eaeaea' : '#94a3b8';
        ctx.beginPath();
        ctx.arc(nx, y + ph * 0.5, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  return makePair(
    256,
    (ctx, s) => paint(ctx, s, false),
    (ctx, s) => paint(ctx, s, true)
  );
}

function buildCanvasPair(): PbrMapPair {
  const paint = (ctx: CanvasRenderingContext2D, s: number, isBump: boolean) => {
    ctx.fillStyle = isBump ? '#9c9c9c' : '#e2e8f0';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 32) {
      ctx.fillStyle = isBump ? 'rgba(220,220,220,0.4)' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(x, 0, 2, s);
      ctx.fillStyle = isBump ? 'rgba(40,40,40,0.25)' : 'rgba(100,116,139,0.16)';
      ctx.fillRect(x + 2, 0, 14, s);
    }
  };
  return makePair(
    256,
    (ctx, s) => paint(ctx, s, false),
    (ctx, s) => paint(ctx, s, true)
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
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  // High base roughness (dry soil/grass = ~232) with damp mud slicks & puddles (low ~55)
  ctx.fillStyle = 'rgb(232,232,232)';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 18; i++) {
    const x = (i * 83 + 29) % 256;
    const y = (i * 137 + 41) % 256;
    const r = 18 + (i % 5) * 10;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, 'rgba(48, 48, 48, 0.92)');
    grad.addColorStop(0.55, 'rgba(115, 115, 115, 0.65)');
    grad.addColorStop(1, 'rgba(232, 232, 232, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 6);
  return tex;
}

export function buildArenaEnvMap(
  renderer: THREE.WebGLRenderer,
  theme: 'plains' | 'ruins' | 'volcano',
  darkMode = true
): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (darkMode) {
    if (theme === 'plains') {
      grad.addColorStop(0, '#070b14');
      grad.addColorStop(0.45, '#1e293b');
      grad.addColorStop(0.55, '#1f291c');
      grad.addColorStop(1, '#090d0a');
    } else if (theme === 'ruins') {
      grad.addColorStop(0, '#030712');
      grad.addColorStop(0.45, '#1e293b');
      grad.addColorStop(0.55, '#0f172a');
      grad.addColorStop(1, '#020617');
    } else {
      grad.addColorStop(0, '#120505');
      grad.addColorStop(0.45, '#7c2d12');
      grad.addColorStop(0.55, '#290f09');
      grad.addColorStop(1, '#090504');
    }
  } else if (theme === 'plains') {
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(0.45, '#bae6fd');
    grad.addColorStop(0.55, '#6b8e4e');
    grad.addColorStop(1, '#2a3d1f');
  } else if (theme === 'ruins') {
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.45, '#64748b');
    grad.addColorStop(0.55, '#334155');
    grad.addColorStop(1, '#0f172a');
  } else {
    grad.addColorStop(0, '#450a0a');
    grad.addColorStop(0.45, '#fb923c');
    grad.addColorStop(0.55, '#7c2d12');
    grad.addColorStop(1, '#1c1917');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Sharp bright specular hotspot so steel armor & blades glint starkly even in low light
  const sunX = 340;
  const sunY = darkMode ? 52 : 64;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, darkMode ? 65 : 80);
  sunGrad.addColorStop(0, 'rgba(255, 252, 240, 1)');
  sunGrad.addColorStop(
    0.25,
    darkMode ? 'rgba(253, 186, 116, 0.72)' : 'rgba(254, 240, 138, 0.75)'
  );
  sunGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 512, 256);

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
