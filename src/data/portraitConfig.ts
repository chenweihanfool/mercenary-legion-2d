export interface AvatarViewport {
  /** Normalized face center X in [0..1] */
  cx: number;
  /** Normalized face center Y in [0..1] */
  cy: number;
  /** Zoom factor relative to original portrait width (larger = tighter headshot) */
  zoom: number;
}

/**
 * Calibrated headshot focal viewports for all 10 hero portraits (848x1264).
 * Ensures eyes & headwear sit cleanly centered across square avatars and Cut-In banners.
 */
export const AVATAR_VIEWPORT: Record<string, AvatarViewport> = {
  valkyrie: { cx: 0.51, cy: 0.23, zoom: 2.15 },
  mage: { cx: 0.53, cy: 0.27, zoom: 2.25 },
  archer: { cx: 0.54, cy: 0.24, zoom: 2.15 },
  knight: { cx: 0.56, cy: 0.29, zoom: 2.40 },
  priest: { cx: 0.50, cy: 0.27, zoom: 2.10 },
  assassin: { cx: 0.49, cy: 0.25, zoom: 2.15 },
  frost: { cx: 0.48, cy: 0.28, zoom: 2.20 },
  samurai: { cx: 0.54, cy: 0.27, zoom: 2.15 },
  dancer: { cx: 0.54, cy: 0.21, zoom: 2.35 },
  gunner: { cx: 0.49, cy: 0.22, zoom: 2.15 },
};

/**
 * RGBA Live2D auxiliary maps (R=Depth, G=Sway, B=Breath, A=Emissive)
 * enabled for all 10 heroines.
 */
export const HERO_L2D_MAPS: Record<string, string> = {
  valkyrie: 'assets/heroes/l2d/valkyrie_l2d.webp',
  mage: 'assets/heroes/l2d/mage_l2d.webp',
  archer: 'assets/heroes/l2d/archer_l2d.webp',
  knight: 'assets/heroes/l2d/knight_l2d.webp',
  priest: 'assets/heroes/l2d/priest_l2d.webp',
  assassin: 'assets/heroes/l2d/assassin_l2d.webp',
  frost: 'assets/heroes/l2d/frost_l2d.webp',
  samurai: 'assets/heroes/l2d/samurai_l2d.webp',
  dancer: 'assets/heroes/l2d/dancer_l2d.webp',
  gunner: 'assets/heroes/l2d/gunner_l2d.webp',
};

const PORTRAIT_TO_HERO_ID: Record<string, string> = {
  'assets/heroes/hero_valkyrie.jpg': 'valkyrie',
  'assets/heroes/hero_mage.jpg': 'mage',
  'assets/heroes/hero_archer.jpg': 'archer',
  'assets/heroes/hero_cavalry.jpg': 'knight',
  'assets/heroes/hero_priest.jpg': 'priest',
  'assets/heroes/hero_assassin.jpg': 'assassin',
  'assets/heroes/hero_frost.jpg': 'frost',
  'assets/heroes/hero_samurai.jpg': 'samurai',
  'assets/heroes/hero_dancer.jpg': 'dancer',
  'assets/heroes/hero_gunner.jpg': 'gunner',
};

export function resolveHeroIdFromPortrait(portraitPath?: string): string {
  if (!portraitPath) return 'valkyrie';
  const normalized = portraitPath.replace(/^\/+/, '');
  return PORTRAIT_TO_HERO_ID[normalized] ?? 'valkyrie';
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Compute pixel source rectangle for Canvas drawImage() to crop a clean headshot
 * matching targetAspect (width / height) without stretching.
 */
export function getAvatarCropRect(
  heroId: string,
  imgW: number,
  imgH: number,
  targetAspect = 1
): CropRect {
  const vp = AVATAR_VIEWPORT[heroId] ?? { cx: 0.5, cy: 0.25, zoom: 2.15 };
  const sw = Math.min(imgW, imgW / vp.zoom);
  const sh = Math.min(imgH, sw / Math.max(0.2, targetAspect));
  const actualSw = sh * Math.max(0.2, targetAspect);

  const cxPx = vp.cx * imgW;
  const cyPx = vp.cy * imgH;
  const sx = Math.max(0, Math.min(imgW - actualSw, cxPx - actualSw * 0.5));
  const sy = Math.max(0, Math.min(imgH - sh, cyPx - sh * 0.48));

  return { sx, sy, sw: actualSw, sh };
}
