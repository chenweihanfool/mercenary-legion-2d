import { ControlPointState } from './BattleTypes';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2d(x: number, y: number, seed: number): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2d(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi, seed);
  const b = hash2d(xi + 1, yi, seed);
  const c = hash2d(xi, yi + 1, seed);
  const d = hash2d(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm2d(x: number, y: number, seed: number): number {
  return (
    valueNoise2d(x, y, seed) * 0.55 +
    valueNoise2d(x * 2.1, y * 2.1, seed + 17) * 0.30 +
    valueNoise2d(x * 4.3, y * 4.3, seed + 53) * 0.15
  );
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function drawTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  theme: 'plains' | 'ruins' | 'volcano',
  rng: () => number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(8, 7, 24, 10, 0.12, 0, Math.PI * 2);
  ctx.fill();

  if (theme === 'volcano') {
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.moveTo(-16, 4);
    ctx.lineTo(-9, -32);
    ctx.lineTo(2, -42);
    ctx.lineTo(14, -22);
    ctx.lineTo(18, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  if (theme === 'ruins') {
    if (rng() < 0.45) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(-9, -24, 18, 28);
    } else {
      ctx.fillStyle = '#254a60';
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.lineTo(20, -10);
      ctx.lineTo(-20, -10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  ctx.fillStyle = '#452410';
  ctx.fillRect(-4, -14, 8, 18);
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(0, -24, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRockCluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  theme: 'plains' | 'ruins' | 'volcano'
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const dark = theme === 'volcano' ? '#292524' : theme === 'ruins' ? '#334155' : '#4b5563';
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(-2, 0, 11, 7, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawOrganicDirtRoad(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  seed: number,
  theme: 'plains' | 'ruins' | 'volcano',
  rng: () => number
) {
  const steps = 18;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;

  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const envelope = Math.sin(t * Math.PI);
    const wobble = (fbm2d(t * 3.5 + seed * 0.01, seed * 0.03, seed) - 0.5) * 46 * envelope;
    pts.push({ x: ax + dx * t + nx * wobble, y: ay + dy * t + ny * wobble });
  }

  const mudCol =
    theme === 'plains'
      ? 'rgba(72, 58, 40, 0.52)'
      : theme === 'ruins'
      ? 'rgba(54, 62, 74, 0.44)'
      : 'rgba(42, 26, 20, 0.55)';
  const rutCol =
    theme === 'plains'
      ? 'rgba(98, 80, 56, 0.38)'
      : theme === 'ruins'
      ? 'rgba(76, 86, 102, 0.28)'
      : 'rgba(74, 42, 26, 0.34)';

  // Scattered dirt shoulder dabbing (no clean sharp straight line edges)
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    ctx.strokeStyle = mudCol;
    ctx.lineWidth = 30 + (rng() - 0.5) * 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();

    // Twin wagon-wheel / boot ruts
    for (const offset of [-6, 6]) {
      ctx.strokeStyle = rutCol;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(p.x + nx * offset, p.y + ny * offset);
      ctx.lineTo(q.x + nx * offset, q.y + ny * offset);
      ctx.stroke();
    }
  }
}

export function buildBattlefieldTerrainCanvas(
  worldWidth: number,
  worldHeight: number,
  theme: 'plains' | 'ruins' | 'volcano',
  controlPoints: ControlPointState[],
  seed: number,
  for3D = false
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = worldWidth;
  canvas.height = worldHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rng = mulberry32(seed);

  // 1. Multi-octave procedural soil/grass/slate/basalt pixel ground (eliminates flat gradient + circle blobs)
  const sampleStep = 4;
  const sw = Math.ceil(worldWidth / sampleStep);
  const sh = Math.ceil(worldHeight / sampleStep);
  const offCanvas = document.createElement('canvas');
  offCanvas.width = sw;
  offCanvas.height = sh;
  const offCtx = offCanvas.getContext('2d')!;
  const imgData = offCtx.createImageData(sw, sh);
  const data = imgData.data;

  for (let py = 0; py < sh; py++) {
    for (let px = 0; px < sw; px++) {
      const nMacro = fbm2d(px * 0.024, py * 0.024, seed);
      const nDetail = valueNoise2d(px * 0.14, py * 0.14, seed + 99);
      const nGrit = hash2d(px, py, seed + 211);
      const blend = nMacro * 0.65 + nDetail * 0.25 + nGrit * 0.1;

      let r = 0;
      let g = 0;
      let b = 0;
      if (theme === 'plains') {
        // Olive war-meadow -> dry mud -> moss patches
        r = 52 + blend * 40 + (nMacro > 0.62 ? 16 : 0);
        g = 72 + blend * 38 - (nMacro > 0.66 ? 10 : 0);
        b = 40 + blend * 20;
      } else if (theme === 'ruins') {
        // Weathered slate-mud, damp charcoal stone & muted moss
        r = 50 + blend * 36;
        g = 57 + blend * 38;
        b = 64 + blend * 40;
      } else {
        // Charred ash, dark volcanic basalt & iron oxide earth
        r = 42 + blend * 38 + (nMacro > 0.68 ? 22 : 0);
        g = 28 + blend * 22;
        b = 22 + blend * 18;
      }

      const idx = (py * sw + px) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }
  offCtx.putImageData(imgData, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(offCanvas, 0, 0, worldWidth, worldHeight);

  // 2. Riverbed gravel & muddy shoreline transition
  const riverX = worldWidth * 0.5;
  const amp = worldWidth > 2000 ? 110 : 68;
  const riverPoints: { x: number; y: number }[] = [];
  for (let y = 0; y <= worldHeight; y += 24) {
    const wave = Math.sin((y / worldHeight) * Math.PI * 2.4 + (seed % 7)) * amp;
    riverPoints.push({ x: riverX + wave, y });
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const drawRiverPath = () => {
    ctx.beginPath();
    ctx.moveTo(riverPoints[0].x, riverPoints[0].y);
    for (let i = 1; i < riverPoints.length; i++) {
      ctx.lineTo(riverPoints[i].x, riverPoints[i].y);
    }
  };

  if (theme === 'volcano') {
    drawRiverPath();
    ctx.strokeStyle = 'rgba(20, 14, 12, 0.85)';
    ctx.lineWidth = 72;
    ctx.stroke();
    drawRiverPath();
    ctx.strokeStyle = 'rgba(180, 56, 14, 0.55)';
    ctx.lineWidth = 34;
    ctx.stroke();
  } else {
    drawRiverPath();
    ctx.strokeStyle = 'rgba(42, 34, 26, 0.62)';
    ctx.lineWidth = 76;
    ctx.stroke();
    drawRiverPath();
    ctx.strokeStyle = 'rgba(20, 28, 34, 0.72)';
    ctx.lineWidth = 46;
    ctx.stroke();
  }
  ctx.restore();

  // 3. Organic rutted war tracks connecting camps
  const roadSegments: { ax: number; ay: number; bx: number; by: number }[] = [];
  const allyAnchor = { x: 185, y: worldHeight * 0.5 };
  const enemyAnchor = { x: worldWidth - 185, y: worldHeight * 0.5 };
  const sortedCps = [...controlPoints].sort((a, b) => a.y - b.y);

  for (const cp of sortedCps) {
    roadSegments.push({ ax: allyAnchor.x, ay: allyAnchor.y, bx: cp.x, by: cp.y });
    roadSegments.push({ ax: cp.x, ay: cp.y, bx: enemyAnchor.x, by: enemyAnchor.y });
  }
  for (let i = 0; i < sortedCps.length - 1; i++) {
    roadSegments.push({
      ax: sortedCps[i].x,
      ay: sortedCps[i].y,
      bx: sortedCps[i + 1].x,
      by: sortedCps[i + 1].y,
    });
  }

  for (let sIdx = 0; sIdx < roadSegments.length; sIdx++) {
    const seg = roadSegments[sIdx];
    drawOrganicDirtRoad(ctx, seg.ax, seg.ay, seg.bx, seg.by, seed + sIdx * 37, theme, rng);
  }

  // Worn packed-mud clearing beneath each fortified camp
  for (const cp of sortedCps) {
    const grad = ctx.createRadialGradient(cp.x, cp.y, cp.radius * 0.2, cp.x, cp.y, cp.radius * 1.15);
    grad.addColorStop(
      0,
      theme === 'volcano'
        ? 'rgba(44, 28, 20, 0.62)'
        : theme === 'ruins'
        ? 'rgba(54, 62, 72, 0.52)'
        : 'rgba(72, 58, 40, 0.58)'
    );
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, cp.radius * 1.15, cp.radius * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Scattered stones, trampled earth & battlefield grit
  const gritCount = worldWidth > 2000 ? 640 : 380;
  for (let i = 0; i < gritCount; i++) {
    const gx = 40 + rng() * (worldWidth - 80);
    const gy = 50 + rng() * (worldHeight - 100);
    const sz = 1.6 + rng() * 3.2;
    ctx.fillStyle =
      theme === 'plains'
        ? rng() < 0.55
          ? 'rgba(34, 48, 22, 0.42)'
          : 'rgba(116, 102, 78, 0.34)'
        : theme === 'ruins'
        ? 'rgba(100, 112, 128, 0.28)'
        : rng() < 0.22
        ? 'rgba(217, 119, 6, 0.24)'
        : 'rgba(24, 20, 18, 0.48)';
    ctx.beginPath();
    ctx.ellipse(gx, gy, sz * 1.3, sz * 0.85, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Only paint 2D flat bridges/trees/board-lines for the legacy 2D canvas fallback, NOT 3D terrain!
  if (!for3D) {
    for (const yRatio of [0.23, 0.5, 0.77]) {
      const by = worldHeight * yRatio;
      const wave = Math.sin((by / worldHeight) * Math.PI * 2.4 + (seed % 7)) * amp;
      const bx = riverX + wave;
      ctx.fillStyle = theme === 'volcano' ? '#44403c' : theme === 'ruins' ? '#64748b' : '#78350f';
      ctx.fillRect(bx - 36, by - 24, 72, 46);
    }

    const props: { x: number; y: number; kind: 'tree' | 'rock'; scale: number }[] = [];
    for (let i = 0; i < 42; i++) {
      const x = 60 + rng() * (worldWidth - 120);
      const y = i % 2 === 0 ? 52 + rng() * 52 : worldHeight - 98 + rng() * 48;
      props.push({ x, y, kind: rng() < 0.72 ? 'tree' : 'rock', scale: 0.85 + rng() * 0.45 });
    }
    for (let i = 0; i < 16; i++) {
      const x = 160 + rng() * (worldWidth - 320);
      const y = 145 + rng() * (worldHeight - 290);
      if (x < 480 || x > worldWidth - 480) continue;
      if (sortedCps.some((c) => Math.hypot(c.x - x, c.y - y) < c.radius + 55)) continue;
      if (roadSegments.some((s) => pointToSegmentDist(x, y, s.ax, s.ay, s.bx, s.by) < 48)) continue;
      props.push({ x, y, kind: rng() < 0.55 ? 'tree' : 'rock', scale: 0.78 + rng() * 0.32 });
    }
    props.sort((a, b) => a.y - b.y);
    for (const p of props) {
      if (p.kind === 'tree') drawTree(ctx, p.x, p.y, p.scale, theme, rng);
      else drawRockCluster(ctx, p.x, p.y, p.scale, theme);
    }
  }

  // Natural valley shadow vignette at northern/southern embankment rims
  const edgeTop = ctx.createLinearGradient(0, 0, 0, 96);
  edgeTop.addColorStop(0, 'rgba(6, 8, 12, 0.55)');
  edgeTop.addColorStop(1, 'rgba(6, 8, 12, 0)');
  ctx.fillStyle = edgeTop;
  ctx.fillRect(0, 0, worldWidth, 96);

  const edgeBot = ctx.createLinearGradient(0, worldHeight - 96, 0, worldHeight);
  edgeBot.addColorStop(0, 'rgba(6, 8, 12, 0)');
  edgeBot.addColorStop(1, 'rgba(6, 8, 12, 0.55)');
  ctx.fillStyle = edgeBot;
  ctx.fillRect(0, worldHeight - 96, worldWidth, 96);

  return canvas;
}
