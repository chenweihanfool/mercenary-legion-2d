import * as THREE from 'three';
import { ControlPointState } from './BattleTypes';
import { buildBattlefieldTerrainCanvas } from './TerrainArtRenderer';
import { buildTerrainRoughnessTexture, getPbrTextures } from './ThreePbrTextures';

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

export function getRiverCenterX(
  z: number,
  worldWidth: number,
  worldHeight: number,
  seed: number
): number {
  const amp = worldWidth > 2000 ? 110 : 68;
  return worldWidth * 0.5 + Math.sin((z / worldHeight) * Math.PI * 2.4 + (seed % 7)) * amp;
}

export function getTerrainHeight(
  x: number,
  z: number,
  worldWidth: number,
  worldHeight: number,
  theme: 'plains' | 'ruins' | 'volcano',
  seed: number
): number {
  // 1. Gentle rolling battlefield relief
  const hillAmp = theme === 'volcano' ? 6.5 : theme === 'ruins' ? 4.5 : 4.0;
  let h =
    Math.sin(x * 0.0045 + (seed % 11)) * Math.cos(z * 0.0055) * hillAmp +
    Math.sin(x * 0.011 - z * 0.009) * 1.6;

  // 2. Sculpted north & south valley embankments
  const edgeMargin = 115;
  if (z < edgeMargin) {
    const t = (edgeMargin - z) / edgeMargin;
    h += t * t * 48;
  } else if (z > worldHeight - edgeMargin) {
    const t = (z - (worldHeight - edgeMargin)) / edgeMargin;
    h += t * t * 48;
  }

  // 3. Carved meandering riverbed / canal / magma fissure
  const rx = getRiverCenterX(z, worldWidth, worldHeight, seed);
  const riverDist = Math.abs(x - rx);
  if (riverDist < 42) {
    const t = 1 - riverDist / 42;
    const smooth = t * t * (3 - 2 * t);
    // Flatten right across the 3 bridge crossings so units walk over the bridge deck cleanly
    let bridgeMask = 0;
    for (const yr of [0.23, 0.5, 0.77]) {
      const bz = worldHeight * yr;
      const dz = Math.abs(z - bz);
      if (dz < 28) {
        bridgeMask = Math.max(bridgeMask, 1 - dz / 28);
      }
    }
    const bridgeRaised = h * (1 - bridgeMask) + 2.2 * bridgeMask;
    h = bridgeRaised - smooth * (1 - bridgeMask) * 16;
  }

  return h;
}

function buildBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(256, 256);
  let s = 918273;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = 110 + ((s >>> 24) & 31);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 10);
  return tex;
}

export interface ThreeTerrainResult {
  group: THREE.Group;
  waterMesh: THREE.Mesh | null;
  terrainMat: THREE.MeshStandardMaterial;
  mistGroup: THREE.Group;
  dispose: () => void;
}

export function buildThreeTerrain(
  worldWidth: number,
  worldHeight: number,
  theme: 'plains' | 'ruins' | 'volcano',
  controlPoints: ControlPointState[],
  seed: number
): ThreeTerrainResult {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // 1. Heightfield Terrain Mesh
  const segX = worldWidth > 2000 ? 140 : 108;
  const segZ = worldWidth > 2000 ? 84 : 64;
  const planeGeo = new THREE.PlaneGeometry(worldWidth, worldHeight, segX, segZ);
  const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < posAttr.count; i++) {
    const lx = posAttr.getX(i);
    const ly = posAttr.getY(i);
    const wx = worldWidth * 0.5 + lx;
    const wz = worldHeight * 0.5 - ly;
    const wy = getTerrainHeight(wx, wz, worldWidth, worldHeight, theme, seed);
    posAttr.setZ(i, wy);
  }
  planeGeo.computeVertexNormals();

  const albedoCanvas = buildBattlefieldTerrainCanvas(
    worldWidth,
    worldHeight,
    theme,
    controlPoints,
    seed
  );
  const albedoTex = new THREE.CanvasTexture(albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.anisotropy = 8;

  const bumpTex = buildBumpTexture();
  const roughnessTex = buildTerrainRoughnessTexture();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xb8bcc4,
    map: albedoTex,
    bumpMap: bumpTex,
    bumpScale: 1.75,
    roughnessMap: roughnessTex,
    roughness: 1.0,
    metalness: 0.14,
  });

  const terrainMesh = new THREE.Mesh(planeGeo, terrainMat);
  terrainMesh.rotation.x = -Math.PI / 2;
  terrainMesh.position.set(worldWidth * 0.5, 0, worldHeight * 0.5);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(planeGeo, albedoTex, bumpTex, roughnessTex, terrainMat);

  // 2. 3D River / Canal / Magma Fissure Ribbon
  const waterGeo = new THREE.PlaneGeometry(76, worldHeight, 6, 48);
  const wPos = waterGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wPos.count; i++) {
    const lx = wPos.getX(i);
    const ly = wPos.getY(i);
    const wz = worldHeight * 0.5 - ly;
    const rx = getRiverCenterX(wz, worldWidth, worldHeight, seed);
    wPos.setX(i, rx - worldWidth * 0.5 + lx);
  }
  waterGeo.computeVertexNormals();

  const waterMat =
    theme === 'volcano'
      ? new THREE.MeshStandardMaterial({
          color: 0xf97316,
          emissive: 0xea580c,
          emissiveIntensity: 1.4,
          roughness: 0.35,
          metalness: 0.1,
        })
      : theme === 'ruins'
      ? new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0c4a6e,
          emissiveIntensity: 0.35,
          roughness: 0.18,
          metalness: 0.35,
          transparent: true,
          opacity: 0.78,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x0ea5e9,
          emissive: 0x0369a1,
          emissiveIntensity: 0.22,
          roughness: 0.14,
          metalness: 0.25,
          transparent: true,
          opacity: 0.76,
        });

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(worldWidth * 0.5, -5.5, worldHeight * 0.5);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // 3. 3D Bridges across the River / Magma Fissure (with PBR wood/stone textures)
  const pbr = getPbrTextures();
  const deckGeo = new THREE.BoxGeometry(82, 4, 48);
  const railGeo = new THREE.BoxGeometry(84, 6, 4);
  const postGeo = new THREE.CylinderGeometry(2.2, 2.6, 14, 8);
  const useStoneBridge = theme !== 'plains';
  const bridgePair = useStoneBridge ? pbr.stone : pbr.wood;
  const bridgeMat = new THREE.MeshStandardMaterial({
    color: theme === 'volcano' ? 0x6b6460 : theme === 'ruins' ? 0x94a3b8 : 0xb87b44,
    map: bridgePair.map,
    bumpMap: bridgePair.bumpMap,
    bumpScale: 1.4,
    roughness: 0.82,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: theme === 'volcano' ? 0x9c948e : theme === 'ruins' ? 0xcbd5e1 : 0xd99b52,
    map: bridgePair.map,
    bumpMap: bridgePair.bumpMap,
    bumpScale: 1.1,
    roughness: 0.76,
  });
  disposables.push(deckGeo, railGeo, postGeo, bridgeMat, railMat);

  for (const yr of [0.23, 0.5, 0.77]) {
    const bz = worldHeight * yr;
    const bx = getRiverCenterX(bz, worldWidth, worldHeight, seed);
    const by = 2.6;

    const deck = new THREE.Mesh(deckGeo, bridgeMat);
    deck.position.set(bx, by, bz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    for (const side of [-22, 22]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(bx, by + 4.5, bz + side);
      rail.castShadow = true;
      group.add(rail);

      for (const px of [-36, 0, 36]) {
        const post = new THREE.Mesh(postGeo, railMat);
        post.position.set(bx + px, by + 1, bz + side);
        post.castShadow = true;
        group.add(post);
      }
    }
  }

  // 4. Instanced 3D Trees / Columns / Volcanic Spires & Boulders
  const rng = mulberry32(seed);
  const sortedCps = [...controlPoints].sort((a, b) => a.y - b.y);
  const allyAnchor = { x: 185, y: worldHeight * 0.5 };
  const enemyAnchor = { x: worldWidth - 185, y: worldHeight * 0.5 };
  const roadSegments: { ax: number; ay: number; bx: number; by: number }[] = [];
  for (const cp of sortedCps) {
    roadSegments.push({ ax: allyAnchor.x, ay: allyAnchor.y, bx: cp.x, by: cp.y });
    roadSegments.push({ ax: cp.x, ay: cp.y, bx: enemyAnchor.x, by: enemyAnchor.y });
  }

  const treeTransforms: { x: number; y: number; z: number; s: number; rot: number }[] = [];
  const rockTransforms: { x: number; y: number; z: number; s: number; rot: number }[] = [];

  const perimeterCount = worldWidth > 2000 ? 78 : 48;
  for (let i = 0; i < perimeterCount; i++) {
    const x = 55 + rng() * (worldWidth - 110);
    const topBand = i % 2 === 0;
    const z = topBand ? 38 + rng() * 68 : worldHeight - 106 + rng() * 68;
    const y = getTerrainHeight(x, z, worldWidth, worldHeight, theme, seed);
    if (rng() < 0.72) {
      treeTransforms.push({ x, y, z, s: 0.9 + rng() * 0.55, rot: rng() * Math.PI * 2 });
    } else {
      rockTransforms.push({ x, y, z, s: 0.8 + rng() * 0.65, rot: rng() * Math.PI * 2 });
    }
  }

  const innerAttempts = worldWidth > 2000 ? 44 : 26;
  for (let i = 0; i < innerAttempts; i++) {
    const x = 180 + rng() * (worldWidth - 360);
    const z = 145 + rng() * (worldHeight - 290);
    if (x < 480 || x > worldWidth - 480) continue;
    if (Math.abs(x - getRiverCenterX(z, worldWidth, worldHeight, seed)) < 58) continue;
    if (sortedCps.some((c) => Math.hypot(c.x - x, c.y - z) < c.radius + 55)) continue;
    if (roadSegments.some((s) => pointToSegmentDist(x, z, s.ax, s.ay, s.bx, s.by) < 52)) continue;

    const y = getTerrainHeight(x, z, worldWidth, worldHeight, theme, seed);
    if (rng() < 0.55) {
      treeTransforms.push({ x, y, z, s: 0.82 + rng() * 0.38, rot: rng() * Math.PI * 2 });
    } else {
      rockTransforms.push({ x, y, z, s: 0.72 + rng() * 0.45, rot: rng() * Math.PI * 2 });
    }
  }

  const dummy = new THREE.Object3D();

  if (treeTransforms.length > 0) {
    if (theme === 'volcano') {
      const spireGeo = new THREE.ConeGeometry(10, 44, 6);
      const spireMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.85, flatShading: true });
      const spireInst = new THREE.InstancedMesh(spireGeo, spireMat, treeTransforms.length);
      spireInst.castShadow = true;
      spireInst.receiveShadow = true;
      treeTransforms.forEach((t, idx) => {
        dummy.position.set(t.x, t.y + 18 * t.s, t.z);
        dummy.rotation.set((rng() - 0.5) * 0.16, t.rot, (rng() - 0.5) * 0.16);
        dummy.scale.set(t.s, t.s * (0.9 + rng() * 0.4), t.s);
        dummy.updateMatrix();
        spireInst.setMatrixAt(idx, dummy.matrix);
      });
      group.add(spireInst);
      disposables.push(spireGeo, spireMat);
    } else if (theme === 'ruins') {
      const colGeo = new THREE.CylinderGeometry(5.5, 6.5, 34, 8);
      const colMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        map: pbr.stone.map,
        bumpMap: pbr.stone.bumpMap,
        bumpScale: 1.2,
        roughness: 0.82,
      });
      const capGeo = new THREE.BoxGeometry(15, 5, 15);
      const colInst = new THREE.InstancedMesh(colGeo, colMat, treeTransforms.length);
      const capInst = new THREE.InstancedMesh(capGeo, colMat, treeTransforms.length);
      colInst.castShadow = true;
      capInst.castShadow = true;
      treeTransforms.forEach((t, idx) => {
        dummy.position.set(t.x, t.y + 16 * t.s, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(t.s, t.s, t.s);
        dummy.updateMatrix();
        colInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(t.x, t.y + 33 * t.s, t.z);
        dummy.updateMatrix();
        capInst.setMatrixAt(idx, dummy.matrix);
      });
      group.add(colInst, capInst);
      disposables.push(colGeo, capGeo, colMat);
    } else {
      const trunkGeo = new THREE.CylinderGeometry(2.6, 4.2, 18, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3317, roughness: 0.9 });
      const crown1Geo = new THREE.ConeGeometry(16, 26, 8);
      const crown2Geo = new THREE.ConeGeometry(12, 22, 8);
      const crownMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85, flatShading: true });

      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTransforms.length);
      const c1Inst = new THREE.InstancedMesh(crown1Geo, crownMat, treeTransforms.length);
      const c2Inst = new THREE.InstancedMesh(crown2Geo, crownMat, treeTransforms.length);
      trunkInst.castShadow = true;
      c1Inst.castShadow = true;
      c2Inst.castShadow = true;
      c1Inst.receiveShadow = true;

      treeTransforms.forEach((t, idx) => {
        dummy.position.set(t.x, t.y + 8 * t.s, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(t.s, t.s, t.s);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(t.x, t.y + 22 * t.s, t.z);
        dummy.updateMatrix();
        c1Inst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(t.x, t.y + 33 * t.s, t.z);
        dummy.updateMatrix();
        c2Inst.setMatrixAt(idx, dummy.matrix);
      });
      group.add(trunkInst, c1Inst, c2Inst);
      disposables.push(trunkGeo, trunkMat, crown1Geo, crown2Geo, crownMat);
    }
  }

  if (rockTransforms.length > 0) {
    const rockGeo = new THREE.DodecahedronGeometry(9, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: theme === 'volcano' ? 0x57504c : theme === 'ruins' ? 0x64748b : 0x9ca3af,
      bumpMap: pbr.stone.bumpMap,
      bumpScale: 1.6,
      roughness: 0.9,
      flatShading: true,
    });
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockTransforms.length);
    rockInst.castShadow = true;
    rockInst.receiveShadow = true;
    rockTransforms.forEach((r, idx) => {
      dummy.position.set(r.x, r.y + 3.5 * r.s, r.z);
      dummy.rotation.set(0.2, r.rot, 0.1);
      dummy.scale.set(r.s * 1.3, r.s * 0.78, r.s);
      dummy.updateMatrix();
      rockInst.setMatrixAt(idx, dummy.matrix);
    });
    group.add(rockInst);
    disposables.push(rockGeo, rockMat);
  }

  // 5. Drifting Low-Lying Valley Mist Layer (Diablo gothic ground fog wisps)
  const mistGroup = new THREE.Group();
  const mistCanvas = document.createElement('canvas');
  mistCanvas.width = 128;
  mistCanvas.height = 128;
  const mctx = mistCanvas.getContext('2d')!;
  const mgrad = mctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  mgrad.addColorStop(0, 'rgba(203, 213, 225, 0.34)');
  mgrad.addColorStop(0.5, 'rgba(148, 163, 184, 0.14)');
  mgrad.addColorStop(1, 'rgba(148, 163, 184, 0)');
  mctx.fillStyle = mgrad;
  mctx.fillRect(0, 0, 128, 128);
  const mistTex = new THREE.CanvasTexture(mistCanvas);
  const mistGeo = new THREE.PlaneGeometry(360, 220);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.MeshBasicMaterial({
    color: theme === 'volcano' ? 0xfb923c : theme === 'ruins' ? 0xbae6fd : 0xcbd5e1,
    map: mistTex,
    transparent: true,
    opacity: theme === 'volcano' ? 0.16 : 0.22,
    depthWrite: false,
  });
  disposables.push(mistTex, mistGeo, mistMat);

  const mistCount = worldWidth > 2000 ? 24 : 16;
  for (let i = 0; i < mistCount; i++) {
    const mx = 140 + rng() * (worldWidth - 280);
    const mz = 110 + rng() * (worldHeight - 220);
    const my = getTerrainHeight(mx, mz, worldWidth, worldHeight, theme, seed) + 10 + rng() * 14;
    const m = new THREE.Mesh(mistGeo, mistMat);
    m.position.set(mx, my, mz);
    m.rotation.y = rng() * Math.PI * 2;
    m.scale.set(0.8 + rng() * 0.7, 1, 0.8 + rng() * 0.7);
    m.userData.baseX = mx;
    m.userData.speed = 12 + rng() * 16;
    m.userData.phase = rng() * Math.PI * 2;
    mistGroup.add(m);
  }
  group.add(mistGroup);

  return {
    group,
    waterMesh,
    terrainMat,
    mistGroup,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
