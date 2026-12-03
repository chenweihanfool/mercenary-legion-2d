import * as THREE from 'three';
import { ControlPointState } from './BattleTypes';
import { getPbrTextures } from './ThreePbrTextures';

// Desaturated medieval heraldic colors (eliminates tabletop plastic look)
const OWNER_PALETTE = {
  neutral: { hex: 0x9b7427, dark: 0x5c4212 },
  ally: { hex: 0x245a8c, dark: 0x133354 },
  enemy: { hex: 0x87232c, dark: 0x4d1016 },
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
  // Monumental architectural scale so 3D heroes/cavalry don't dwarf fortresses & watchtowers
  const archGroup = new THREE.Group();
  archGroup.scale.setScalar(1.32);
  group.add(archGroup);

  const disposables: { dispose: () => void }[] = [];
  const accentMats: THREE.MeshStandardMaterial[] = [];
  const pal = OWNER_PALETTE[cp.owner];

  const pbr = getPbrTextures();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x8a929e,
    map: pbr.stone.map,
    bumpMap: pbr.stone.bumpMap,
    bumpScale: 1.55,
    roughnessMap: pbr.stone.roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x49515d,
    map: pbr.stone.map,
    bumpMap: pbr.stone.bumpMap,
    bumpScale: 1.65,
    roughnessMap: pbr.stone.roughnessMap,
    roughness: 0.95,
    metalness: 0.05,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x8f6239,
    map: pbr.wood.map,
    bumpMap: pbr.wood.bumpMap,
    bumpScale: 1.45,
    roughnessMap: pbr.wood.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b2,
    map: pbr.armor.map,
    bumpMap: pbr.armor.bumpMap,
    bumpScale: 1.25,
    roughnessMap: pbr.armor.roughnessMap,
    metalnessMap: pbr.armor.metalnessMap,
    roughness: 0.82,
    metalness: 0.92,
    envMapIntensity: 1.85,
  });
  const canvasMat = new THREE.MeshStandardMaterial({
    color: 0xcbc4b5,
    map: pbr.canvas.map,
    bumpMap: pbr.canvas.bumpMap,
    bumpScale: 0.95,
    roughnessMap: pbr.canvas.roughnessMap,
    roughness: 0.92,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: pal.hex,
    map: pbr.cloth.map,
    bumpMap: pbr.cloth.bumpMap,
    bumpScale: 0.9,
    roughnessMap: pbr.cloth.roughnessMap,
    roughness: 0.86,
    metalness: 0.04,
  });
  const roofSlateMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    map: pbr.stone.map,
    bumpMap: pbr.stone.bumpMap,
    bumpScale: 1.35,
    roughnessMap: pbr.stone.roughnessMap,
    roughness: 0.84,
    metalness: 0.08,
  });
  accentMats.push(accentMat);
  disposables.push(
    stoneMat,
    darkStoneMat,
    woodMat,
    ironMat,
    canvasMat,
    accentMat,
    roofSlateMat
  );

  let glowLight: THREE.PointLight | null = null;
  let flagX = 0;
  let flagY = 58;
  let flagZ = 0;

  if (cp.type === 'banner') {
    // Stepped octagonal command dais with iron corner trim
    addShadowMesh(archGroup, new THREE.CylinderGeometry(42, 46, 5, 8), darkStoneMat, 0, 2.5, 0, disposables);
    addShadowMesh(archGroup, new THREE.CylinderGeometry(31, 34, 4, 8), stoneMat, 0, 7, 0, disposables);
    addShadowMesh(archGroup, new THREE.CylinderGeometry(32.5, 32.5, 1.4, 8), ironMat, 0, 9.2, 0, disposables);
    // Weathered heraldic carpet runner
    addShadowMesh(archGroup, new THREE.BoxGeometry(14, 0.9, 24), accentMat, 0, 9.4, 16, disposables);
    // Command timber pavilion with weathered slate roof + heraldic trim eaves
    addShadowMesh(archGroup, new THREE.ConeGeometry(28, 17, 4), roofSlateMat, 0, 32, -14, disposables, 0, Math.PI / 4, 0);
    addShadowMesh(archGroup, new THREE.BoxGeometry(36, 2.5, 36), accentMat, 0, 23, -14, disposables);
    for (const px of [-17, 17]) {
      for (const pz of [-27, -2]) {
        addShadowMesh(archGroup, new THREE.CylinderGeometry(1.5, 1.8, 22, 6), woodMat, px, 13, pz, disposables);
      }
    }
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      emissive: 0xd9480f,
      emissiveIntensity: 1.6,
      roughness: 0.5,
    });
    disposables.push(emberMat);
    for (const bx of [-28, 28]) {
      addShadowMesh(archGroup, new THREE.CylinderGeometry(4.5, 3, 9, 8), ironMat, bx, 6, 14, disposables);
      addShadowMesh(archGroup, new THREE.ConeGeometry(3.2, 6.5, 6), emberMat, bx, 12.2, 14, disposables);
    }
    glowLight = new THREE.PointLight(0xfb923c, 3.6, 240, 1.5);
    glowLight.position.set(0, 24, 18);
    group.add(glowLight);

    flagX = 0;
    flagY = 74;
    flagZ = 0;
  } else if (cp.type === 'watchtower') {
    // Stone foundation + timber gallery + battlements + slate roof + sharpened stakes
    addShadowMesh(archGroup, new THREE.BoxGeometry(36, 22, 36), stoneMat, 0, 11, 0, disposables);
    addShadowMesh(archGroup, new THREE.BoxGeometry(40, 2.5, 40), darkStoneMat, 0, 22, 0, disposables);
    addShadowMesh(archGroup, new THREE.BoxGeometry(42, 16, 42), woodMat, 0, 30, 0, disposables);
    // Battlement merlons around gallery parapet
    for (const mx of [-18, 0, 18]) {
      for (const mz of [-20, 20]) {
        addShadowMesh(archGroup, new THREE.BoxGeometry(6, 5, 3), darkStoneMat, mx, 40, mz, disposables);
        addShadowMesh(archGroup, new THREE.BoxGeometry(3, 5, 6), darkStoneMat, mz, 40, mx, disposables);
      }
    }
    addShadowMesh(archGroup, new THREE.ConeGeometry(31, 20, 4), roofSlateMat, 0, 49, 0, disposables, 0, Math.PI / 4, 0);
    // Wooden stakes ring (拒馬) with iron tips
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addShadowMesh(
        archGroup,
        new THREE.CylinderGeometry(1.1, 2.2, 22, 6),
        woodMat,
        Math.cos(a) * 40,
        7,
        Math.sin(a) * 40,
        disposables,
        Math.sin(a) * 0.58,
        0,
        -Math.cos(a) * 0.58
      );
    }
    flagX = 0;
    flagY = 82;
    flagZ = 0;
  } else if (cp.type === 'supply') {
    // Canvas medical tent + timber ridge pole + heraldic pennant + iron-banded barrels & crates
    addShadowMesh(archGroup, new THREE.BoxGeometry(38, 17, 28), canvasMat, 0, 8.5, -6, disposables);
    addShadowMesh(archGroup, new THREE.ConeGeometry(27, 16, 4), accentMat, 0, 25, -6, disposables, 0, Math.PI / 4, 0);
    addShadowMesh(archGroup, new THREE.BoxGeometry(40, 2, 2.5), woodMat, 0, 17, -6, disposables);
    const crossMat = new THREE.MeshStandardMaterial({ color: 0x3b7d53, roughness: 0.78 });
    disposables.push(crossMat);
    addShadowMesh(archGroup, new THREE.BoxGeometry(9, 3, 1.5), crossMat, 0, 12, 8.5, disposables);
    addShadowMesh(archGroup, new THREE.BoxGeometry(3, 9, 1.5), crossMat, 0, 12, 8.5, disposables);

    addShadowMesh(archGroup, new THREE.BoxGeometry(11, 10, 11), woodMat, -28, 5, 14, disposables, 0, 0.3, 0);
    addShadowMesh(archGroup, new THREE.BoxGeometry(9, 8, 9), woodMat, -17, 4, 20, disposables, 0, -0.2, 0);
    addShadowMesh(archGroup, new THREE.CylinderGeometry(4.5, 4.5, 11, 10), woodMat, 26, 5.5, 12, disposables);
    addShadowMesh(archGroup, new THREE.CylinderGeometry(4.7, 4.7, 1.4, 10), ironMat, 26, 8.5, 12, disposables);
    addShadowMesh(archGroup, new THREE.CylinderGeometry(4.5, 4.5, 11, 10), woodMat, 18, 5.5, 19, disposables);

    glowLight = new THREE.PointLight(0x86efac, 2.4, 190, 1.5);
    glowLight.position.set(0, 20, 14);
    group.add(glowLight);

    flagX = 34;
    flagY = 58;
    flagZ = -12;
  } else if (cp.type === 'stronghold') {
    // Fortified stone bastion + crenellated curtain wall + 4 slate-roofed corner turrets + iron portcullis gate
    addShadowMesh(archGroup, new THREE.BoxGeometry(58, 25, 50), stoneMat, 0, 12.5, 0, disposables);
    // Battlement parapet blocks along front/back/side walls
    for (const bx of [-16, -6, 6, 16]) {
      addShadowMesh(archGroup, new THREE.BoxGeometry(5.5, 5, 4), darkStoneMat, bx, 27.5, 23, disposables);
      addShadowMesh(archGroup, new THREE.BoxGeometry(5.5, 5, 4), darkStoneMat, bx, 27.5, -23, disposables);
    }
    // Iron-studded timber gatehouse
    addShadowMesh(archGroup, new THREE.BoxGeometry(20, 17, 7), woodMat, 0, 8.5, 24, disposables);
    addShadowMesh(archGroup, new THREE.BoxGeometry(22, 2.2, 8), ironMat, 0, 17.5, 24, disposables);
    for (const tx of [-28, 28]) {
      for (const tz of [-23, 23]) {
        addShadowMesh(archGroup, new THREE.CylinderGeometry(8.5, 9.8, 36, 8), darkStoneMat, tx, 18, tz, disposables);
        addShadowMesh(archGroup, new THREE.CylinderGeometry(9.6, 9.6, 2.2, 8), ironMat, tx, 36, tz, disposables);
        addShadowMesh(archGroup, new THREE.ConeGeometry(10.8, 14, 8), roofSlateMat, tx, 44, tz, disposables);
        addShadowMesh(archGroup, new THREE.CylinderGeometry(9.2, 9.8, 3.0, 8), accentMat, tx, 37.5, tz, disposables);
      }
    }
    for (const sx of [-16, 16]) {
      addShadowMesh(archGroup, new THREE.CylinderGeometry(5.2, 5.2, 1.6, 12), ironMat, sx, 16, 26, disposables, Math.PI / 2, 0, 0);
    }
    flagX = 0;
    flagY = 68;
    flagZ = 0;
  } else {
    // 'forge': Soot-blackened stone furnace + tall chimney + glowing hearth + iron anvil + timber awning
    addShadowMesh(archGroup, new THREE.BoxGeometry(24, 28, 24), darkStoneMat, -16, 14, -4, disposables);
    addShadowMesh(archGroup, new THREE.BoxGeometry(12, 22, 12), stoneMat, -16, 37, -4, disposables);
    addShadowMesh(archGroup, new THREE.BoxGeometry(14, 2.5, 14), ironMat, -16, 48, -4, disposables);
    const hearthMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      emissive: 0xea580c,
      emissiveIntensity: 2.1,
      roughness: 0.35,
    });
    disposables.push(hearthMat);
    addShadowMesh(archGroup, new THREE.BoxGeometry(12, 9, 4), hearthMat, -16, 6, 8, disposables);

    addShadowMesh(archGroup, new THREE.BoxGeometry(28, 3, 24), woodMat, 14, 22, -2, disposables, 0.15, 0, 0);
    addShadowMesh(archGroup, new THREE.BoxGeometry(28, 1.6, 3), accentMat, 14, 21, 9.5, disposables, 0.15, 0, 0);
    for (const px of [3, 25]) {
      addShadowMesh(archGroup, new THREE.CylinderGeometry(1.4, 1.6, 22, 6), woodMat, px, 11, 8, disposables);
      addShadowMesh(archGroup, new THREE.CylinderGeometry(1.4, 1.6, 22, 6), woodMat, px, 11, -12, disposables);
    }
    addShadowMesh(archGroup, new THREE.BoxGeometry(10, 6, 6), ironMat, 12, 4, 12, disposables);
    addShadowMesh(archGroup, new THREE.CylinderGeometry(4.5, 4.5, 11, 10), woodMat, 26, 5.5, 12, disposables);

    glowLight = new THREE.PointLight(0xf97316, 4.2, 250, 1.5);
    glowLight.position.set(-16, 18, 16);
    group.add(glowLight);

    flagX = 34;
    flagY = 60;
    flagZ = -12;
  }

  // Iron-tipped flagpole + Subdivided 3D waving weathered heraldic banner
  const poleGeo = new THREE.CylinderGeometry(1.1, 1.5, flagY, 8);
  addShadowMesh(group, poleGeo, woodMat, flagX, flagY * 0.5, flagZ, disposables);
  addShadowMesh(group, new THREE.ConeGeometry(2.2, 5.5, 6), ironMat, flagX, flagY + 2.5, flagZ, disposables);

  const flagGeo = new THREE.PlaneGeometry(26, 14, 8, 2);
  const flagMat = new THREE.MeshStandardMaterial({
    color: pal.hex,
    map: pbr.cloth.map,
    bumpMap: pbr.cloth.bumpMap,
    bumpScale: 0.85,
    roughnessMap: pbr.cloth.roughnessMap,
    emissive: pal.dark,
    emissiveIntensity: 0.16,
    side: THREE.DoubleSide,
    roughness: 0.82,
  });
  accentMats.push(flagMat);
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(flagX + 13, flagY - 7.5, flagZ);
  flagMesh.castShadow = true;
  group.add(flagMesh);
  disposables.push(flagGeo, flagMat);

  const flagBasePos = new Float32Array(flagGeo.attributes.position.array);

  // Subtle weathered tactical capture perimeter ring
  const ringGeo = new THREE.RingGeometry(cp.radius - 2.6, cp.radius, 52);
  const ringMat = new THREE.MeshBasicMaterial({
    color: pal.hex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.45,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 1.4;
  group.add(ringMesh);
  disposables.push(ringGeo, ringMat);

  const progGeo = new THREE.RingGeometry(cp.radius - 8, cp.radius - 4, 52);
  const progressMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.72,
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

  const posAttr = vis.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
  const base = vis.flagBasePos;
  for (let i = 0; i < posAttr.count; i++) {
    const bx = base[i * 3];
    const by = base[i * 3 + 1];
    const distNorm = Math.max(0, (bx + 13) / 26);
    const waveZ = Math.sin(elapsedSec * 5.2 - distNorm * 4.5 + cp.x * 0.02) * 3.8 * distNorm;
    const waveY = Math.cos(elapsedSec * 3.8 - distNorm * 3.2) * 1.1 * distNorm;
    posAttr.setZ(i, waveZ);
    posAttr.setY(i, by + waveY);
  }
  posAttr.needsUpdate = true;
  vis.flagMesh.geometry.computeVertexNormals();

  if (vis.glowLight) {
    const base = cp.type === 'forge' ? 4.2 : cp.type === 'banner' ? 3.6 : 2.4;
    vis.glowLight.intensity = base + Math.sin(elapsedSec * 10 + cp.y * 0.05) * 0.65;
  }

  const pct = Math.abs(cp.captureProgress) / 100;
  if (pct > 0.02) {
    vis.progressMesh.visible = true;
    vis.progressMat.color.setHex(cp.captureProgress > 0 ? 0x38bdf8 : 0xf43f5e);
    vis.progressMesh.scale.setScalar(0.35 + 0.65 * pct);
  } else {
    vis.progressMesh.visible = false;
  }
}
