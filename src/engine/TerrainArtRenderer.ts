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

  // Drop shadow on ground (2.5D oblique)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(8, 7, 24, 10, 0.12, 0, Math.PI * 2);
  ctx.fill();

  if (theme === 'volcano') {
    // Basalt rock spire + glowing ember cracks
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.moveTo(-16, 4);
    ctx.lineTo(-9, -32);
    ctx.lineTo(2, -42);
    ctx.lineTo(14, -22);
    ctx.lineTo(18, 4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#44403c';
    ctx.beginPath();
    ctx.moveTo(-9, -32);
    ctx.lineTo(2, -42);
    ctx.lineTo(5, 2);
    ctx.lineTo(-10, 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(249, 115, 22, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-2, -30);
    ctx.lineTo(1, -14);
    ctx.lineTo(-4, -2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (theme === 'ruins') {
    if (rng() < 0.45) {
      // Broken marble pillar & moss
      ctx.fillStyle = '#475569';
      ctx.fillRect(-9, -24, 18, 28);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-11, 0, 22, 6);
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(-9, -24);
      ctx.lineTo(-2, -29);
      ctx.lineTo(9, -21);
      ctx.lineTo(9, -24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(103, 232, 249, 0.25)';
      ctx.fillRect(-9, -24, 6, 24);
    } else {
      // Frost-dusted pine tree
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-4, -8, 8, 12);
      const layers = [
        { y: -12, w: 22, h: 18, c: '#1e3a4c' },
        { y: -24, w: 17, h: 16, c: '#254a60' },
        { y: -35, w: 12, h: 14, c: '#33617a' },
      ];
      for (const l of layers) {
        ctx.fillStyle = l.c;
        ctx.beginPath();
        ctx.moveTo(0, l.y - l.h);
        ctx.lineTo(l.w, l.y);
        ctx.lineTo(-l.w, l.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.beginPath();
        ctx.moveTo(0, l.y - l.h);
        ctx.lineTo(l.w * 0.45, l.y - l.h * 0.45);
        ctx.lineTo(-l.w * 0.45, l.y - l.h * 0.45);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Lush plains layered oak tree
  ctx.fillStyle = '#452410';
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.lineTo(-3, -14);
  ctx.lineTo(3, -14);
  ctx.lineTo(5, 4);
  ctx.closePath();
  ctx.fill();

  const blobs = [
    { x: -10, y: -18, r: 14, c: '#14532d' },
    { x: 10, y: -17, r: 13, c: '#166534' },
    { x: 0, y: -26, r: 16, c: '#15803d' },
    { x: -4, y: -30, r: 11, c: '#22c55e' },
  ];
  for (const b of blobs) {
    ctx.fillStyle = b.c;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sunlit rim highlight
  ctx.fillStyle = 'rgba(190, 242, 100, 0.28)';
  ctx.beginPath();
  ctx.arc(-5, -33, 7, 0, Math.PI * 2);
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

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 3, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const dark = theme === 'volcano' ? '#292524' : theme === 'ruins' ? '#334155' : '#4b5563';
  const light = theme === 'volcano' ? '#57534e' : theme === 'ruins' ? '#64748b' : '#9ca3af';

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(-2, 0, 11, 7, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.ellipse(-4, -2, 7, 4.5, -0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(8, 2, 6, 4.5, 0.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function buildBattlefieldTerrainCanvas(
  worldWidth: number,
  worldHeight: number,
  theme: 'plains' | 'ruins' | 'volcano',
  controlPoints: ControlPointState[],
  seed: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = worldWidth;
  canvas.height = worldHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rng = mulberry32(seed);

  // 1. Base rich gradient meadow / slate / volcanic basalt
  const bg = ctx.createLinearGradient(0, 0, 0, worldHeight);
  if (theme === 'plains') {
    bg.addColorStop(0, '#1e3c20');
    bg.addColorStop(0.5, '#2b5226');
    bg.addColorStop(1, '#1b351d');
  } else if (theme === 'ruins') {
    bg.addColorStop(0, '#1b2638');
    bg.addColorStop(0.5, '#263449');
    bg.addColorStop(1, '#162030');
  } else {
    bg.addColorStop(0, '#23110c');
    bg.addColorStop(0.5, '#341911');
    bg.addColorStop(1, '#1d0d09');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, worldWidth, worldHeight);

  // 2. Painterly terrain mottling patches (meadow moss, dry soil, frost lichen, ash)
  const patchCount = worldWidth > 2000 ? 150 : 90;
  for (let i = 0; i < patchCount; i++) {
    const px = rng() * worldWidth;
    const py = rng() * worldHeight;
    const rx = 55 + rng() * 145;
    const ry = rx * (0.45 + rng() * 0.25);
    const rot = (rng() - 0.5) * 0.6;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    if (theme === 'plains') {
      ctx.fillStyle =
        rng() < 0.5
          ? `rgba(74, 124, 52, ${0.12 + rng() * 0.14})`
          : rng() < 0.75
          ? `rgba(22, 68, 32, ${0.16 + rng() * 0.14})`
          : `rgba(133, 108, 66, ${0.09 + rng() * 0.08})`;
    } else if (theme === 'ruins') {
      ctx.fillStyle =
        rng() < 0.55
          ? `rgba(71, 85, 105, ${0.16 + rng() * 0.14})`
          : `rgba(56, 189, 248, ${0.05 + rng() * 0.06})`;
    } else {
      ctx.fillStyle =
        rng() < 0.65
          ? `rgba(28, 25, 23, ${0.22 + rng() * 0.18})`
          : `rgba(180, 60, 18, ${0.1 + rng() * 0.1})`;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Signature Mid-Field Environmental Landmark (Creek / Ancient Causeway / Magma Rift)
  const riverX = worldWidth * 0.5;
  const amp = worldWidth > 2000 ? 110 : 68;
  const riverPoints: { x: number; y: number }[] = [];
  for (let y = 0; y <= worldHeight; y += 32) {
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

  if (theme === 'plains') {
    // Muddy bank -> shallow teal -> sunlit water sheen
    drawRiverPath();
    ctx.strokeStyle = 'rgba(110, 92, 62, 0.45)';
    ctx.lineWidth = 48;
    ctx.stroke();

    drawRiverPath();
    ctx.strokeStyle = 'rgba(14, 116, 144, 0.58)';
    ctx.lineWidth = 32;
    ctx.stroke();

    drawRiverPath();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.25)';
    ctx.lineWidth = 10;
    ctx.stroke();
  } else if (theme === 'ruins') {
    // Ancient weathered stone causeway / frozen canal
    drawRiverPath();
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.65)';
    ctx.lineWidth = 54;
    ctx.stroke();

    drawRiverPath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 36;
    ctx.stroke();
  } else {
    // Glowing volcanic magma fissure
    drawRiverPath();
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.85)';
    ctx.lineWidth = 44;
    ctx.stroke();

    drawRiverPath();
    ctx.strokeStyle = 'rgba(234, 88, 12, 0.52)';
    ctx.lineWidth = 20;
    ctx.stroke();

    drawRiverPath();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  ctx.restore();

  // 4. Organic Packed-Earth War Roads connecting Ally Camp -> Randomized Camps -> Enemy Camp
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

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const roadOuterColor =
    theme === 'plains'
      ? 'rgba(120, 96, 62, 0.36)'
      : theme === 'ruins'
      ? 'rgba(100, 116, 139, 0.26)'
      : 'rgba(120, 53, 15, 0.32)';
  const roadInnerColor =
    theme === 'plains'
      ? 'rgba(161, 130, 88, 0.30)'
      : theme === 'ruins'
      ? 'rgba(148, 163, 184, 0.18)'
      : 'rgba(180, 83, 9, 0.22)';

  for (const seg of roadSegments) {
    ctx.strokeStyle = roadOuterColor;
    ctx.lineWidth = worldWidth > 2000 ? 54 : 42;
    ctx.beginPath();
    ctx.moveTo(seg.ax, seg.ay);
    ctx.lineTo(seg.bx, seg.by);
    ctx.stroke();

    ctx.strokeStyle = roadInnerColor;
    ctx.lineWidth = worldWidth > 2000 ? 28 : 22;
    ctx.beginPath();
    ctx.moveTo(seg.ax, seg.ay);
    ctx.lineTo(seg.bx, seg.by);
    ctx.stroke();
  }

  // Worn dirt clearing pads beneath each functional camp
  for (const cp of sortedCps) {
    const grad = ctx.createRadialGradient(cp.x, cp.y, cp.radius * 0.25, cp.x, cp.y, cp.radius * 1.05);
    if (theme === 'plains') {
      grad.addColorStop(0, 'rgba(138, 112, 74, 0.56)');
      grad.addColorStop(0.65, 'rgba(110, 88, 56, 0.28)');
      grad.addColorStop(1, 'rgba(110, 88, 56, 0)');
    } else if (theme === 'ruins') {
      grad.addColorStop(0, 'rgba(100, 116, 139, 0.45)');
      grad.addColorStop(0.65, 'rgba(71, 85, 105, 0.22)');
      grad.addColorStop(1, 'rgba(71, 85, 105, 0)');
    } else {
      grad.addColorStop(0, 'rgba(87, 50, 32, 0.52)');
      grad.addColorStop(0.65, 'rgba(68, 40, 28, 0.24)');
      grad.addColorStop(1, 'rgba(68, 40, 28, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, cp.radius * 1.05, cp.radius * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 5. Timber / Basalt Bridges where roads cross the mid-field creek/fissure
  for (const yRatio of [0.23, 0.5, 0.77]) {
    const by = worldHeight * yRatio;
    const wave = Math.sin((by / worldHeight) * Math.PI * 2.4 + (seed % 7)) * amp;
    const bx = riverX + wave;
    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-38, -22, 78, 48);
    ctx.fillStyle = theme === 'volcano' ? '#44403c' : theme === 'ruins' ? '#64748b' : '#78350f';
    ctx.fillRect(-36, -24, 72, 46);
    // Planks / flagstones
    ctx.strokeStyle = theme === 'volcano' ? '#292524' : theme === 'ruins' ? '#334155' : '#451a03';
    ctx.lineWidth = 2;
    for (let px = -30; px <= 30; px += 10) {
      ctx.beginPath();
      ctx.moveTo(px, -23);
      ctx.lineTo(px, 21);
      ctx.stroke();
    }
    // Bridge side rails
    ctx.fillStyle = theme === 'volcano' ? '#78716c' : theme === 'ruins' ? '#94a3b8' : '#b45309';
    ctx.fillRect(-38, -26, 76, 5);
    ctx.fillRect(-38, 19, 76, 5);
    ctx.restore();
  }

  // 6. Subtle tactical grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = 1;
  for (let gx = 120; gx < worldWidth; gx += 120) {
    ctx.beginPath();
    ctx.moveTo(gx, 72);
    ctx.lineTo(gx, worldHeight - 72);
    ctx.stroke();
  }
  for (let gy = 120; gy < worldHeight; gy += 120) {
    ctx.beginPath();
    ctx.moveTo(56, gy);
    ctx.lineTo(worldWidth - 56, gy);
    ctx.stroke();
  }

  // 7. Grass tufts, pebbles, and cracks across open ground
  const tuftCount = worldWidth > 2000 ? 320 : 180;
  for (let i = 0; i < tuftCount; i++) {
    const gx = 70 + rng() * (worldWidth - 140);
    const gy = 85 + rng() * (worldHeight - 170);
    if (theme === 'plains') {
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(134, 239, 172, 0.22)' : 'rgba(74, 222, 128, 0.18)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 3, gy - 6);
      ctx.moveTo(gx + 2, gy);
      ctx.lineTo(gx + 3, gy - 7);
      ctx.moveTo(gx + 5, gy);
      ctx.lineTo(gx + 8, gy - 5);
      ctx.stroke();
    } else if (theme === 'ruins') {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(gx, gy, 5 + rng() * 5, 3 + rng() * 3);
    } else {
      ctx.fillStyle = rng() < 0.35 ? 'rgba(251, 146, 60, 0.25)' : 'rgba(68, 64, 60, 0.45)';
      ctx.beginPath();
      ctx.arc(gx, gy, 1.8 + rng() * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 8. Valley Perimeter Forest / Cliff Framing + Safe Inner Props (avoiding roads & camps)
  const props: { x: number; y: number; kind: 'tree' | 'rock'; scale: number }[] = [];
  const perimeterCount = worldWidth > 2000 ? 70 : 42;
  for (let i = 0; i < perimeterCount; i++) {
    const x = 60 + rng() * (worldWidth - 120);
    const topBand = i % 2 === 0;
    const y = topBand ? 52 + rng() * 52 : worldHeight - 98 + rng() * 48;
    props.push({
      x,
      y,
      kind: rng() < 0.72 ? 'tree' : 'rock',
      scale: 0.85 + rng() * 0.45,
    });
  }

  const innerCount = worldWidth > 2000 ? 28 : 16;
  for (let i = 0; i < innerCount; i++) {
    const x = 160 + rng() * (worldWidth - 320);
    const y = 145 + rng() * (worldHeight - 290);
    // Keep away from deploy zones, camps, and roads
    if (x < 480 || x > worldWidth - 480) continue;
    const nearCp = sortedCps.some((c) => Math.hypot(c.x - x, c.y - y) < c.radius + 55);
    if (nearCp) continue;
    const nearRoad = roadSegments.some((s) => pointToSegmentDist(x, y, s.ax, s.ay, s.bx, s.by) < 48);
    if (nearRoad) continue;
    const nearRiver = riverPoints.some((rp) => Math.hypot(rp.x - x, rp.y - y) < 50);
    if (nearRiver) continue;

    props.push({
      x,
      y,
      kind: rng() < 0.55 ? 'tree' : 'rock',
      scale: 0.78 + rng() * 0.32,
    });
  }

  // Depth sort props top-to-bottom so 2.5D overlapping looks crisp
  props.sort((a, b) => a.y - b.y);
  for (const p of props) {
    if (p.kind === 'tree') drawTree(ctx, p.x, p.y, p.scale, theme, rng);
    else drawRockCluster(ctx, p.x, p.y, p.scale, theme);
  }

  // 9. Edge Shadow Vignette & Ornate Tactical Border
  const edgeTop = ctx.createLinearGradient(0, 0, 0, 78);
  edgeTop.addColorStop(0, 'rgba(4, 8, 18, 0.65)');
  edgeTop.addColorStop(1, 'rgba(4, 8, 18, 0)');
  ctx.fillStyle = edgeTop;
  ctx.fillRect(0, 0, worldWidth, 78);

  const edgeBot = ctx.createLinearGradient(0, worldHeight - 78, 0, worldHeight);
  edgeBot.addColorStop(0, 'rgba(4, 8, 18, 0)');
  edgeBot.addColorStop(1, 'rgba(4, 8, 18, 0.65)');
  ctx.fillStyle = edgeBot;
  ctx.fillRect(0, worldHeight - 78, worldWidth, 78);

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 68, worldWidth - 96, worldHeight - 136);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(56, 76, worldWidth - 112, worldHeight - 152);

  return canvas;
}
