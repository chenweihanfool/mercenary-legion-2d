import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface SculptedUnitGeos {
  torsoGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  crestGeo: THREE.BufferGeometry;
  legGeo: THREE.BufferGeometry;
  capeGeo: THREE.BufferGeometry;
  shieldGeo: THREE.BufferGeometry;
  spearGeo: THREE.BufferGeometry;
  swordGeo: THREE.BufferGeometry;
  bowGeo: THREE.BufferGeometry;
  horseBodyGeo: THREE.BufferGeometry;
  horseHeadGeo: THREE.BufferGeometry;
  horseLegGeo: THREE.BufferGeometry;
}

function finalizePart(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = geo.index ? geo.toNonIndexed() : geo;
  if (!out.getAttribute('uv')) {
    const pos = out.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) * 0.12 + 0.5;
      uv[i * 2 + 1] = pos.getY(i) * 0.12 + 0.5;
    }
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  out.deleteAttribute('tangent');
  return out;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map(finalizePart);
  const merged = mergeGeometries(prepared, false);
  for (const p of parts) p.dispose();
  for (const pr of prepared) {
    if (!parts.includes(pr)) pr.dispose();
  }
  return merged ?? new THREE.BoxGeometry(1, 1, 1);
}

/**
 * Build curved lofted tube along spine points with elliptical (rx/rz or ry/rz) cross-sections.
 * Forward axis can be configured along X (horse torso/neck) or Y (cape/plume).
 */
function buildLoftedHull(
  rings: { cx: number; cy: number; cz: number; rx: number; ry: number; rz: number; segs?: number }[],
  axis: 'x' | 'y' = 'x',
  segsDefault = 12
): THREE.BufferGeometry {
  const segs = rings[0]?.segs ?? segsDefault;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rings.length; r++) {
    const rg = rings[r];
    const v = r / Math.max(1, rings.length - 1);
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      if (axis === 'x') {
        positions.push(rg.cx, rg.cy + sa * rg.ry, rg.cz + ca * rg.rz);
      } else {
        positions.push(rg.cx + ca * rg.rx, rg.cy, rg.cz + sa * rg.rz);
      }
      uvs.push(u, v);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createSculptedUnitGeos(): SculptedUnitGeos {
  // 1. Sculpted Armor Cuirass + Flared Faulds + Layered Pauldrons (local Y: 0 hip -> 10 neck)
  const cuirass = new THREE.LatheGeometry(
    [
      new THREE.Vector2(3.35, -2.1),
      new THREE.Vector2(3.15, -0.4),
      new THREE.Vector2(2.35, 1.8),
      new THREE.Vector2(2.85, 4.4),
      new THREE.Vector2(3.55, 6.9),
      new THREE.Vector2(3.35, 8.6),
      new THREE.Vector2(2.05, 9.6),
      new THREE.Vector2(1.75, 10.3),
    ],
    12
  );
  cuirass.scale(0.84, 1.0, 1.12);

  const pauldronL = new THREE.SphereGeometry(2.15, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
  pauldronL.scale(0.95, 0.85, 1.05);
  pauldronL.rotateX(-0.35);
  pauldronL.translate(0.1, 8.3, -3.55);

  const pauldronR = new THREE.SphereGeometry(2.15, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
  pauldronR.scale(0.95, 0.85, 1.05);
  pauldronR.rotateX(0.35);
  pauldronR.translate(0.1, 8.3, 3.55);

  const belt = new THREE.CylinderGeometry(2.55, 2.65, 1.15, 12);
  belt.scale(0.88, 1.0, 1.14);
  belt.translate(0, 1.5, 0);

  const torsoGeo = mergeParts([cuirass, pauldronL, pauldronR, belt]);

  // 2. Visored War-Helmet (Sallet / Barbute crown + angular visor + neck guard)
  const skull = new THREE.SphereGeometry(2.55, 10, 8);
  skull.scale(1.06, 1.14, 0.96);
  skull.translate(0, 0.5, 0);

  const visor = new THREE.CylinderGeometry(2.15, 1.75, 2.55, 7);
  visor.scale(0.9, 1.0, 0.88);
  visor.rotateZ(-0.18);
  visor.translate(0.95, -0.35, 0);

  const neckGuard = new THREE.CylinderGeometry(2.4, 3.05, 1.65, 8, 1, false, Math.PI * 0.35, Math.PI * 1.3);
  neckGuard.rotateZ(0.22);
  neckGuard.translate(-0.75, -1.35, 0);

  const headGeo = mergeParts([skull, visor, neckGuard]);

  // 3. Swept War-Crest / Twin Iron Horns
  const hornL = new THREE.ConeGeometry(0.68, 3.8, 6);
  hornL.rotateZ(-0.35);
  hornL.rotateX(-0.62);
  hornL.translate(-0.2, 0.7, -1.55);

  const hornR = new THREE.ConeGeometry(0.68, 3.8, 6);
  hornR.rotateZ(-0.35);
  hornR.rotateX(0.62);
  hornR.translate(-0.2, 0.7, 1.55);

  const centerRidge = new THREE.BoxGeometry(2.6, 1.6, 0.52);
  centerRidge.rotateZ(-0.25);
  centerRidge.translate(-0.35, 0.2, 0);

  const crestGeo = mergeParts([hornL, hornR, centerRidge]);

  // 4. Articulated Greaves & Sabatons (pivots at y=0 down to y=-7.0)
  const thigh = new THREE.CylinderGeometry(1.38, 1.12, 3.3, 8);
  thigh.translate(0, -1.65, 0);
  const knee = new THREE.SphereGeometry(1.22, 8, 6);
  knee.translate(0.32, -3.3, 0);
  const greave = new THREE.CylinderGeometry(1.08, 0.84, 3.4, 8);
  greave.translate(0, -5.0, 0);
  const boot = new THREE.BoxGeometry(2.55, 1.25, 1.65);
  boot.translate(0.68, -6.55, 0);
  const legGeo = mergeParts([thigh, knee, greave, boot]);

  // 5. Draped Pleated Cloak (tapers down & sweeps backward to -X)
  const capeGeo = buildLoftedHull(
    [
      { cx: -2.5, cy: 8.6, cz: 0, rx: 0.48, ry: 0, rz: 2.35, segs: 10 },
      { cx: -3.25, cy: 5.5, cz: 0, rx: 0.56, ry: 0, rz: 2.85, segs: 10 },
      { cx: -3.95, cy: 2.2, cz: 0, rx: 0.62, ry: 0, rz: 3.35, segs: 10 },
      { cx: -4.45, cy: -0.6, cz: 0, rx: 0.55, ry: 0, rz: 3.75, segs: 10 },
    ],
    'y',
    10
  );

  // 6. Curved Heater Shield + Central Steel Boss Umbo
  const shieldBody = new THREE.CylinderGeometry(5.6, 4.9, 8.6, 10, 1, false, -0.58, 1.16);
  shieldBody.rotateY(Math.PI * 0.5);
  shieldBody.scale(0.38, 1.0, 0.92);
  const boss = new THREE.SphereGeometry(1.45, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  boss.rotateZ(-Math.PI * 0.5);
  boss.translate(2.05, 0.4, 0);
  const rimBar = new THREE.BoxGeometry(0.55, 8.5, 0.65);
  rimBar.translate(1.85, 0, 0);
  const shieldGeo = mergeParts([shieldBody, boss, rimBar]);

  // 7. Halberd / Winged War-Spear
  const shaft = new THREE.CylinderGeometry(0.38, 0.46, 20.5, 7);
  shaft.rotateZ(-Math.PI * 0.5);
  shaft.translate(5.5, 0, 0);
  const spearTip = new THREE.ConeGeometry(1.02, 4.8, 4);
  spearTip.scale(0.85, 1.0, 0.45);
  spearTip.rotateZ(-Math.PI * 0.5);
  spearTip.translate(17.8, 0, 0);
  const axeWing = new THREE.CylinderGeometry(1.95, 0.85, 0.45, 6, 1, false, -0.8, 1.6);
  axeWing.rotateX(Math.PI * 0.5);
  axeWing.translate(14.5, 1.35, 0);
  const spearGeo = mergeParts([shaft, spearTip, axeWing]);

  // 8. Forged Tapered Broadsword (pommel + guard + fuller blade + diamond point)
  const hilt = new THREE.CylinderGeometry(0.35, 0.35, 3.0, 6);
  hilt.rotateZ(-Math.PI * 0.5);
  hilt.translate(-0.6, 0, 0);
  const pommel = new THREE.OctahedronGeometry(0.68, 0);
  pommel.translate(-2.2, 0, 0);
  const guard = new THREE.BoxGeometry(0.65, 3.6, 0.72);
  guard.translate(1.0, 0, 0);
  const blade = new THREE.CylinderGeometry(0.35, 0.95, 10.6, 4);
  blade.scale(1.0, 1.0, 0.35);
  blade.rotateZ(-Math.PI * 0.5);
  blade.translate(6.6, 0, 0);
  const swordTip = new THREE.ConeGeometry(0.6, 2.2, 4);
  swordTip.scale(0.6, 1.0, 0.35);
  swordTip.rotateZ(-Math.PI * 0.5);
  swordTip.translate(12.9, 0, 0);
  const swordGeo = mergeParts([hilt, pommel, guard, blade, swordTip]);

  // 9. Recurve Warbow + Taught Bowstring
  const staveCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.3, 5.2, 0),
    new THREE.Vector3(0.4, 3.2, 0),
    new THREE.Vector3(1.1, 0, 0),
    new THREE.Vector3(0.4, -3.2, 0),
    new THREE.Vector3(-1.3, -5.2, 0),
  ]);
  const stave = new THREE.TubeGeometry(staveCurve, 14, 0.38, 6, false);
  const string = new THREE.CylinderGeometry(0.11, 0.11, 10.2, 4);
  string.translate(-1.25, 0, 0);
  const bowGeo = mergeParts([stave, string]);

  // 10. Anatomical Warhorse Barrel + Barding Caparison + Saddle + Tail
  const horseHull = buildLoftedHull(
    [
      { cx: -7.8, cy: 1.3, cz: 0, rx: 0, ry: 1.6, rz: 1.4, segs: 12 },
      { cx: -5.6, cy: 1.0, cz: 0, rx: 0, ry: 3.7, rz: 3.1, segs: 12 },
      { cx: -2.5, cy: 0.4, cz: 0, rx: 0, ry: 4.1, rz: 3.5, segs: 12 },
      { cx: 1.2, cy: 0.0, cz: 0, rx: 0, ry: 3.7, rz: 3.2, segs: 12 },
      { cx: 4.8, cy: 0.7, cz: 0, rx: 0, ry: 4.3, rz: 3.5, segs: 12 },
      { cx: 7.4, cy: 1.2, cz: 0, rx: 0, ry: 3.2, rz: 2.7, segs: 12 },
      { cx: 8.8, cy: 1.6, cz: 0, rx: 0, ry: 1.5, rz: 1.3, segs: 12 },
    ],
    'x',
    12
  );
  const saddleCantle = new THREE.BoxGeometry(4.6, 1.5, 4.4);
  saddleCantle.translate(0.4, 3.6, 0);
  const peytralSkirt = new THREE.CylinderGeometry(3.55, 4.15, 4.2, 10, 1, false, -1.2, 2.4);
  peytralSkirt.rotateY(Math.PI * 0.5);
  peytralSkirt.scale(0.85, 1.0, 0.96);
  peytralSkirt.translate(4.9, 0.1, 0);
  const tailGeo = new THREE.ConeGeometry(1.15, 6.8, 7);
  tailGeo.rotateZ(-0.52);
  tailGeo.translate(-9.4, -0.8, 0);
  const horseBodyGeo = mergeParts([horseHull, saddleCantle, peytralSkirt, tailGeo]);

  // 11. Arched Equine Neck + Chamfron Helmeted Head (NO brick box!)
  const horseNeck = buildLoftedHull(
    [
      { cx: -1.4, cy: -2.2, cz: 0, rx: 0, ry: 2.9, rz: 2.35, segs: 10 },
      { cx: 0.2, cy: 0.3, cz: 0, rx: 0, ry: 2.55, rz: 1.95, segs: 10 },
      { cx: 1.7, cy: 2.6, cz: 0, rx: 0, ry: 2.05, rz: 1.55, segs: 10 },
    ],
    'x',
    10
  );
  const horseSkull = new THREE.CylinderGeometry(1.05, 1.95, 5.4, 8);
  horseSkull.scale(0.88, 1.0, 0.78);
  horseSkull.rotateZ(-1.02);
  horseSkull.translate(3.5, 2.05, 0);
  const earL = new THREE.ConeGeometry(0.38, 1.55, 5);
  earL.rotateZ(-0.2);
  earL.translate(1.85, 4.45, -0.78);
  const earR = new THREE.ConeGeometry(0.38, 1.55, 5);
  earR.rotateZ(-0.2);
  earR.translate(1.85, 4.45, 0.78);
  const horseHeadGeo = mergeParts([horseNeck, horseSkull, earL, earR]);

  // 12. Tapered Warhorse Leg + Hock + Shod Hoof (pivots at y=0 down to y=-8.0)
  const hThigh = new THREE.CylinderGeometry(1.38, 0.95, 3.8, 8);
  hThigh.translate(0, -1.9, 0);
  const hCannon = new THREE.CylinderGeometry(0.82, 0.62, 3.6, 8);
  hCannon.translate(0, -5.5, 0);
  const hoof = new THREE.CylinderGeometry(0.75, 1.05, 1.05, 8);
  hoof.translate(0.18, -7.55, 0);
  const horseLegGeo = mergeParts([hThigh, hCannon, hoof]);

  return {
    torsoGeo,
    headGeo,
    crestGeo,
    legGeo,
    capeGeo,
    shieldGeo,
    spearGeo,
    swordGeo,
    bowGeo,
    horseBodyGeo,
    horseHeadGeo,
    horseLegGeo,
  };
}
