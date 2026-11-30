import { Texture } from 'pixi.js';
import { ControlPointType } from '../types/game';

type CampOwner = 'neutral' | 'ally' | 'enemy';

const campTexCache = new Map<string, Texture>();

const OWNER_COLORS: Record<
  CampOwner,
  { main: string; dark: string; light: string; trim: string }
> = {
  neutral: { main: '#eab308', dark: '#a16207', light: '#fef08a', trim: '#fbbf24' },
  ally: { main: '#0ea5e9', dark: '#0369a1', light: '#bae6fd', trim: '#38bdf8' },
  enemy: { main: '#e11d48', dark: '#9f1239', light: '#fecdd3', trim: '#f43f5e' },
};

function drawWoodenCrate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(-size * 0.5 + 3, -size * 0.4 + 3, size, size * 0.85);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(-size * 0.5, -size * 0.4, size, size * 0.85);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-size * 0.5, -size * 0.55, size, size * 0.35);
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-size * 0.5, -size * 0.55, size, size);
  ctx.beginPath();
  ctx.moveTo(-size * 0.45, -size * 0.15);
  ctx.lineTo(size * 0.45, size * 0.4);
  ctx.stroke();
  ctx.restore();
}

function drawBarrel(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(2, 6, 7, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.roundRect(-6, -8, 12, 14, 3);
  ctx.fill();
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.ellipse(0, -8, 6, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-6, -3);
  ctx.lineTo(6, -3);
  ctx.moveTo(-6, 2);
  ctx.lineTo(6, 2);
  ctx.stroke();
  ctx.restore();
}

function drawBrazier(ctx: CanvasRenderingContext2D, x: number, y: number, glow: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#334155';
  ctx.fillRect(-4, -3, 8, 8);
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(-7, -4);
  ctx.lineTo(7, -4);
  ctx.lineTo(4, 2);
  ctx.lineTo(-4, 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -6, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStake(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.lineTo(dir * 10, -10);
  ctx.stroke();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(dir * 7, -6);
  ctx.lineTo(dir * 11, -11);
  ctx.stroke();
  ctx.restore();
}

export function getCampTexture(type: ControlPointType, owner: CampOwner): Texture {
  const key = `${type}_${owner}`;
  const cached = campTexCache.get(key);
  if (cached) return cached;

  const size = 240;
  const cx = size / 2;
  const cy = size / 2 + 8;
  const pal = OWNER_COLORS[owner];

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.EMPTY;

  // Ground shadow base
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(cx + 6, cy + 16, 62, 34, 0, 0, Math.PI * 2);
  ctx.fill();

  if (type === 'banner') {
    // Stepped stone command dais
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 8, 52, 27, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 42, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.trim;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Faction carpet
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy + 10);
    ctx.lineTo(cx + 12, cy + 10);
    ctx.lineTo(cx + 18, cy + 32);
    ctx.lineTo(cx - 18, cy + 32);
    ctx.closePath();
    ctx.fill();

    // Command pavilion behind flagpole
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.moveTo(cx - 32, cy - 18);
    ctx.lineTo(cx, cy - 38);
    ctx.lineTo(cx + 32, cy - 18);
    ctx.lineTo(cx + 28, cy + 2);
    ctx.lineTo(cx - 28, cy + 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.moveTo(cx - 32, cy - 18);
    ctx.lineTo(cx, cy - 38);
    ctx.lineTo(cx + 32, cy - 18);
    ctx.lineTo(cx, cy - 14);
    ctx.closePath();
    ctx.fill();

    // Braziers & corner posts
    drawBrazier(ctx, cx - 34, cy + 12, '#fb923c');
    drawBrazier(ctx, cx + 34, cy + 12, '#fb923c');
    drawWoodenCrate(ctx, cx - 44, cy - 2, 13);
  } else if (type === 'watchtower') {
    // Timber & stone sentry tower
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12, 44, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer wooden stakes
    drawStake(ctx, cx - 42, cy + 12, -1);
    drawStake(ctx, cx - 34, cy + 20, -1);
    drawStake(ctx, cx + 42, cy + 12, 1);
    drawStake(ctx, cx + 34, cy + 20, 1);

    // Stone base
    ctx.fillStyle = '#475569';
    ctx.fillRect(cx - 22, cy - 14, 44, 28);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(cx - 22, cy - 14, 16, 28);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(cx - 22, cy - 14, 44, 28);

    // Timber upper tower gallery
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 26, cy - 42, 52, 28);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(cx - 26, cy - 42, 20, 28);

    // Battlements & arrow slits
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 14, cy - 32, 5, 11);
    ctx.fillRect(cx + 9, cy - 32, 5, 11);

    // Sloped shingle roof
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.moveTo(cx - 33, cy - 40);
    ctx.lineTo(cx, cy - 66);
    ctx.lineTo(cx + 33, cy - 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.moveTo(cx - 33, cy - 40);
    ctx.lineTo(cx, cy - 66);
    ctx.lineTo(cx - 2, cy - 40);
    ctx.closePath();
    ctx.fill();

    // Wooden ladder
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 12);
    ctx.lineTo(cx - 8, cy + 16);
    ctx.moveTo(cx + 5, cy - 12);
    ctx.lineTo(cx + 2, cy + 16);
    ctx.stroke();
  } else if (type === 'supply') {
    // Field medical & supply tent
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 10, 50, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hay bales
    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(cx - 46, cy + 4, 18, 12);
    ctx.strokeStyle = '#854d0e';
    ctx.strokeRect(cx - 46, cy + 4, 18, 12);

    // Canvas tent body
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy - 12);
    ctx.lineTo(cx, cy - 44);
    ctx.lineTo(cx + 34, cy - 12);
    ctx.lineTo(cx + 30, cy + 10);
    ctx.lineTo(cx - 30, cy + 10);
    ctx.closePath();
    ctx.fill();

    // Tent colored roof stripes
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy - 12);
    ctx.lineTo(cx, cy - 44);
    ctx.lineTo(cx + 12, cy - 12);
    ctx.closePath();
    ctx.fill();

    // Medical green cross emblem on tent
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(cx - 4, cy - 28, 8, 20);
    ctx.fillRect(cx - 10, cy - 22, 20, 8);

    // Crates & water barrels
    drawBarrel(ctx, cx + 36, cy + 6);
    drawBarrel(ctx, cx + 25, cy + 13);
    drawWoodenCrate(ctx, cx - 34, cy + 14, 15);
    drawWoodenCrate(ctx, cx - 18, cy + 16, 12);
  } else if (type === 'stronghold') {
    // Hexagonal stone bastion fortress
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 10, 56, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer defensive stakes
    drawStake(ctx, cx - 48, cy + 12, -1);
    drawStake(ctx, cx + 48, cy + 12, 1);

    // Main stone curtain walls
    ctx.fillStyle = '#475569';
    ctx.fillRect(cx - 36, cy - 26, 72, 38);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(cx - 36, cy - 26, 28, 38);

    // Corner turrets
    for (const tx of [cx - 38, cx + 26]) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(tx, cy - 38, 14, 48);
      ctx.fillStyle = pal.dark;
      ctx.beginPath();
      ctx.moveTo(tx - 2, cy - 38);
      ctx.lineTo(tx + 7, cy - 52);
      ctx.lineTo(tx + 16, cy - 38);
      ctx.closePath();
      ctx.fill();
    }

    // Iron-bound gatehouse
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.roundRect(cx - 11, cy - 10, 22, 22, [10, 10, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Crenellations
    for (let bx = cx - 26; bx <= cx + 18; bx += 14) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(bx, cy - 32, 9, 8);
    }

    // Mounted faction shields on wall
    for (const sx of [cx - 20, cx + 20]) {
      ctx.fillStyle = pal.main;
      ctx.beginPath();
      ctx.arc(sx, cy - 12, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  } else {
    // 'forge': Timber blacksmith shed + stone furnace + anvil + weapon rack
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12, 52, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stone coal furnace with chimney
    ctx.fillStyle = '#44403c';
    ctx.fillRect(cx - 34, cy - 34, 28, 42);
    ctx.fillStyle = '#57534e';
    ctx.fillRect(cx - 26, cy - 52, 12, 20);
    // Glowing hearth mouth
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(cx - 20, cy - 4, 8, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cx - 20, cy - 3, 4, Math.PI, 0);
    ctx.fill();

    // Timber forge awning
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 4, cy - 30, 42, 6);
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - 30);
    ctx.lineTo(cx + 18, cy - 46);
    ctx.lineTo(cx + 42, cy - 30);
    ctx.closePath();
    ctx.fill();

    // Iron anvil & quench barrel
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx + 2, cy + 2, 14, 7);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(cx - 2, cy - 3, 22, 6);
    drawBarrel(ctx, cx + 30, cy + 8);

    // Weapon rack
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + 20, cy - 22);
    ctx.lineTo(cx + 22, cy - 2);
    ctx.moveTo(cx + 26, cy - 24);
    ctx.lineTo(cx + 28, cy - 2);
    ctx.stroke();
  }

  const tex = Texture.from(canvas);
  campTexCache.set(key, tex);
  return tex;
}
