import * as THREE from 'three';
import { ControlPointState } from './BattleTypes';
import { getPbrTextures } from './ThreePbrTextures';

const OWNER_PALETTE = {
  neutral: { hex: 0xeab308, dark: 0xa16207 },
  ally: { hex: 0x0ea5e9, dark: 0x0369a1 },
  enemy: { hex: 0xe11d48, dark: 0x9f1239 },
} as const;

export interface CampVisual3D {
  group: THREE.Group;
  flagMesh: THREE.Mesh;
  flagBasePos: Float32Array;
  glowLight: THREE.PointLight | null;
  ringMat: THREE.MeshBasicMaterial;
  progressMesh: THREE.Mesh;
  progressMat: THREE.MeshBasicMaterial;
  accentMats: THREE.MeshStandardMaterial[];
  owner: 'neutral' | 'ally' | 'enemy';
  dispose: () => void;
}

function addShadowMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  disposables: { dispose: () => void }[],
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  disposables.push(geo);
  return m;
}

export function buildCamp3D(cp: ControlPointState, terrainY: number): CampVisual3D {
  const group = new THREE.Group();
  group.position.set(cp.x, terrainY, cp.y);

  const disposables: { dispose: () => void }[] = [];
  const accentMats: THREE.MeshStandardMaterial[] = [];
  const pal = OWNER_PALETTE[cp.owner];

  const pbr = getPbrTextures();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    map: pbr.stone.map,
    bumpMap: pbr.stone.bumpMap,
    bumpScale: 1.4,
    roughness: 0.85,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x526072,
    map: pbr.stone.map,
    bumpMap: pbr.stone.bumpMap,
    bumpScale: 1.5,
    roughness: 0.88,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xb87b44,
    map: pbr.wood.map,
    bumpMap: pbr.wood.bumpMap,
    bumpScale: 1.3,
    roughness: 0.84,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    map: pbr.armor.map,
    bumpMap: pbr.armor.bumpMap,
    bumpScale: 1.1,
    roughness: 0.34,
    metalness: 0.78,
  });
  const canvasMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    map: pbr.canvas.map,
    bumpMap: pbr.canvas.bumpMap,
    bumpScale: 0.9,
    roughness: 0.86,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: pal.hex,
    map: pbr.cloth.map,
    bumpMap: pbr.cloth.bumpMap,
    bumpScale: 0.8,
    roughness: 0.68,
  });
  const accentDarkMat = new THREE.MeshStandardMaterial({ color: pal.dark, roughness: 0.65 });
  accentMats.push(accentMat);
  disposables.push(stoneMat, darkStoneMat, woodMat, ironMat, canvasMat, accentMat, accentDarkMat);

  let glowLight: THREE.PointLight | null = null;
  let flagX = 0;
  let flagY = 44;
  let flagZ = 0;

  if (cp.type === 'banner') {
    // Stepped octagonal command dais
    addShadowMesh(group, new THREE.CylinderGeometry(42, 46, 5, 8), darkStoneMat, 0, 2.5, 0, disposables);
    addShadowMesh(group, new THREE.CylinderGeometry(31, 34, 4, 8), stoneMat, 0, 7, 0, disposables);
    // Faction carpet runner
    addShadowMesh(group, new THREE.BoxGeometry(16, 1, 24), accentMat, 0, 9.2, 16, disposables);
    // Command canopy pavilion behind flagpole
    addShadowMesh(group, new THREE.ConeGeometry(28, 20, 4), accentMat, 0, 31, -14, disposables, 0, Math.PI / 4, 0);
    for (const px of [-17, 17]) {
      for (const pz of [-27, -2]) {
        addShadowMesh(group, new THREE.CylinderGeometry(1.5, 1.8, 22, 6), woodMat, px, 13, pz, disposables);
      }
    }
    // Twin iron fire braziers
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf97316,
      emissiveIntensity: 1.8,
      roughness: 0.4,
    });
    disposables.push(emberMat);
    for (const bx of [-28, 28]) {
      addShadowMesh(group, new THREE.CylinderGeometry(4.5, 3, 9, 8), ironMat, bx, 6, 14, disposables);
      addShadowMesh(group, new THREE.ConeGeometry(3.5, 7, 6), emberMat, bx, 12.5, 14, disposables);
    }
    glowLight = new THREE.PointLight(0xfb923c, 4.2, 220, 1.5);
    glowLight.position.set(0, 18, 14);
    group.add(glowLight);

    flagX = 0;
    flagY = 58;
    flagZ = 0;
  } else if (cp.type === 'watchtower') {
    // Stone foundation + timber turret + battlements + pyramid roof + stakes
    addShadowMesh(group, new THREE.BoxGeometry(36, 20, 36), stoneMat, 0, 10, 0, disposables);
    addShadowMesh(group, new THREE.BoxGeometry(42, 18, 42), woodMat, 0, 29, 0, disposables);
    addShadowMesh(group, new THREE.ConeGeometry(33, 22, 4), accentMat, 0, 49, 0, disposables, 0, Math.PI / 4, 0);
    // Wooden stakes ring (拒馬)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addShadowMesh(
        group,
        new THREE.CylinderGeometry(1.4, 2.2, 20, 6),
        woodMat,
        Math.cos(a) * 40,
        7,
        Math.sin(a) * 40,
        disposables,
        Math.sin(a) * 0.55,
        0,
        -Math.cos(a) * 0.55
      );
    }
    flagX = 0;
    flagY = 66;
    flagZ = 0;
  } else if (cp.type === 'supply') {
    // Field medical tent + cross + crates & barrels + emerald lantern
    addShadowMesh(group, new THREE.BoxGeometry(38, 18, 28), canvasMat, 0, 9, -6, disposables);
    addShadowMesh(group, new THREE.ConeGeometry(28, 18, 4), accentMat, 0, 27, -6, disposables, 0, Math.PI / 4, 0);
    const crossMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.6 });
    disposables.push(crossMat);
    addShadowMesh(group, new THREE.BoxGeometry(10, 3.5, 2), crossMat, 0, 13, 9, disposables);
    addShadowMesh(group, new THREE.BoxGeometry(3.5, 10, 2), crossMat, 0, 13, 9, disposables);

    // Crates & barrels
    addShadowMesh(group, new THREE.BoxGeometry(11, 10, 11), woodMat, -28, 5, 14, disposables, 0, 0.3, 0);
    addShadowMesh(group, new THREE.BoxGeometry(9, 8, 9), woodMat, -17, 4, 20, disposables, 0, -0.2, 0);
    addShadowMesh(group, new THREE.CylinderGeometry(4.5, 4.5, 11, 10), woodMat, 26, 5.5, 12, disposables);
    addShadowMesh(group, new THREE.CylinderGeometry(4.5, 4.5, 11, 10), woodMat, 18, 5.5, 19, disposables);

    glowLight = new THREE.PointLight(0x4ade80, 3.4, 190, 1.5);
    glowLight.position.set(0, 18, 12);
    group.add(glowLight);

    flagX = 28;
    flagY = 44;
    flagZ = -10;
  } else if (cp.type === 'stronghold') {
    // Hexagonal stone bastion + 4 corner turrets + gatehouse + mounted shields
    addShadowMesh(group, new THREE.BoxGeometry(58, 24, 50), stoneMat, 0, 12, 0, disposables);
    addShadowMesh(group, new THREE.BoxGeometry(20, 16, 8), woodMat, 0, 8, 24, disposables);
    for (const tx of [-28, 28]) {
      for (const tz of [-23, 23]) {
        addShadowMesh(group, new THREE.CylinderGeometry(8.5, 9.5, 34, 8), darkStoneMat, tx, 17, tz, disposables);
        addShadowMesh(group, new THREE.ConeGeometry(11, 13, 8), accentMat, tx, 40, tz, disposables);
      }
    }
    for (const sx of [-16, 16]) {
      addShadowMesh(group, new THREE.CylinderGeometry(5.5, 5.5, 2, 12), accentMat, sx, 16, 26, disposables, Math.PI / 2, 0, 0);
    }
    flagX = 0;
    flagY = 52;
    flagZ = 0;
  } else {
    // 'forge': Stone coal furnace + chimney + glowing hearth + anvil + weapon rack
    addShadowMesh(group, new THREE.BoxGeometry(24, 28, 24), darkStoneMat, -16, 14, -4, disposables);
    addShadowMesh(group, new THREE.BoxGeometry(12, 20, 12), stoneMat, -16, 36, -4, disposables);
    const hearthMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf97316,
      emissiveIntensity: 2.2,
      roughness: 0.3,
    });
    disposables.push(hearthMat);
    addShadowMesh(group, new THREE.BoxGeometry(12, 9, 4), hearthMat, -16, 6, 8, disposables);

    // Timber forge awning + anvil + barrel
    addShadowMesh(group, new THREE.BoxGeometry(28, 3, 24), accentMat, 14, 22, -2, disposables, 0.15, 0, 0);
    for (const px of [3, 25]) {
      addShadowMesh(group, new THREE.CylinderGeometry(1.4, 1.6, 22, 6), woodMat, px, 11, 8, disposables);
      addShadowMesh(group, new THREE.CylinderGeometry(1.4, 1.6, 22, 6), woodMat, px, 11, -12, disposables);
    }
    addShadowMesh(group, new THREE.BoxGeometry(10, 6, 6), ironMat, 12, 4, 12, disposables);
    addShadowMesh(group, new THREE.CylinderGeometry(4.5, 4.5, 11, 10), woodMat, 26, 5.5, 12, disposables);

    glowLight = new THREE.PointLight(0xf97316, 4.8, 240, 1.5);
    glowLight.position.set(-14, 14, 14);
    group.add(glowLight);

    flagX = 28;
    flagY = 46;
    flagZ = -12;
  }

  // Flagpole + Subdivided 3D waving banner cloth
  const poleGeo = new THREE.CylinderGeometry(1.1, 1.4, flagY, 8);
  addShadowMesh(group, poleGeo, canvasMat, flagX, flagY * 0.5, flagZ, disposables);

  const flagGeo = new THREE.PlaneGeometry(24, 13, 8, 2);
  const flagMat = new THREE.MeshStandardMaterial({
    color: pal.hex,
    map: pbr.cloth.map,
    bumpMap: pbr.cloth.bumpMap,
    bumpScale: 0.7,
    emissive: pal.dark,
    emissiveIntensity: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.72,
  });
  accentMats.push(flagMat);
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(flagX + 12, flagY - 7, flagZ);
  flagMesh.castShadow = true;
  group.add(flagMesh);
  disposables.push(flagGeo, flagMat);

  const flagBasePos = new Float32Array(flagGeo.attributes.position.array);

  // Capture perimeter ground ring
  const ringGeo = new THREE.RingGeometry(cp.radius - 3.5, cp.radius, 52);
  const ringMat = new THREE.MeshBasicMaterial({
    color: pal.hex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.65,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 1.4;
  group.add(ringMesh);
  disposables.push(ringGeo, ringMat);

  // Capture progress inner ring
  const progGeo = new THREE.RingGeometry(cp.radius - 10, cp.radius - 5, 52);
  const progressMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const progressMesh = new THREE.Mesh(progGeo, progressMat);
  progressMesh.rotation.x = -Math.PI / 2;
  progressMesh.position.y = 1.8;
  progressMesh.visible = false;
  group.add(progressMesh);
  disposables.push(progGeo, progressMat);

  return {
    group,
    flagMesh,
    flagBasePos,
    glowLight,
    ringMat,
    progressMesh,
    progressMat,
    accentMats,
    owner: cp.owner,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function updateCampVisual3D(vis: CampVisual3D, cp: ControlPointState, elapsedSec: number) {
  if (vis.owner !== cp.owner) {
    vis.owner = cp.owner;
    const pal = OWNER_PALETTE[cp.owner];
    for (const m of vis.accentMats) {
      m.color.setHex(pal.hex);
      if (m.emissive) m.emissive.setHex(pal.dark);
    }
    vis.ringMat.color.setHex(pal.hex);
  }

  // Wind-rippling 3D banner cloth
  const posAttr = vis.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
  const base = vis.flagBasePos;
  for (let i = 0; i < posAttr.count; i++) {
    const bx = base[i * 3];
    const by = base[i * 3 + 1];
    const distNorm = Math.max(0, (bx + 12) / 24);
    const waveZ = Math.sin(elapsedSec * 5.2 - distNorm * 4.5 + cp.x * 0.02) * 3.8 * distNorm;
    const waveY = Math.cos(elapsedSec * 3.8 - distNorm * 3.2) * 1.1 * distNorm;
    posAttr.setZ(i, waveZ);
    posAttr.setY(i, by + waveY);
  }
  posAttr.needsUpdate = true;
  vis.flagMesh.geometry.computeVertexNormals();

  // Flickering fire / lantern light
  if (vis.glowLight) {
    const base = cp.type === 'forge' ? 4.6 : cp.type === 'banner' ? 4.0 : 3.2;
    vis.glowLight.intensity = base + Math.sin(elapsedSec * 10 + cp.y * 0.05) * 0.75;
  }

  // Capture progress ring
  const pct = Math.abs(cp.captureProgress) / 100;
  if (pct > 0.02) {
    vis.progressMesh.visible = true;
    vis.progressMat.color.setHex(cp.captureProgress > 0 ? 0x38bdf8 : 0xf43f5e);
    vis.progressMesh.scale.setScalar(0.35 + 0.65 * pct);
  } else {
    vis.progressMesh.visible = false;
  }
}
