import * as THREE from 'three';
import { BattleUnit } from './BattleTypes';
import { GltfAnimState, GltfModelInstance, ThreeGltfRegistry } from './ThreeGltfRegistry';
import { getPbrTextures } from './ThreePbrTextures';
import { createSculptedUnitGeos } from './ThreeSculptedGeos';
import { createGlacialIceMaterial, createIceCrystalClusterGeo } from './ThreeSpellVfx';

const MAX_SOLDIERS = 1200;
const MAX_LEGS = MAX_SOLDIERS * 2;
const MAX_CAV = 400;
const MAX_HORSE_LEGS = MAX_CAV * 4;
const MAX_FROZEN_ICE = 160;

interface UnitVisualState {
  yaw: number;
  bank: number;
  pitch: number;
  animHold: number;
  lastAnim: GltfAnimState;
}

interface HeroBillboard3D {
  root: THREE.Group;
  billboard: THREE.Group;
  standee: THREE.Mesh;
  standeeMat: THREE.MeshStandardMaterial;
  after1: THREE.Mesh;
  after1Mat: THREE.MeshBasicMaterial;
  after2: THREE.Mesh;
  after2Mat: THREE.MeshBasicMaterial;
  auraRing: THREE.Mesh;
  auraMat: THREE.MeshBasicMaterial;
  telegraphRing: THREE.Mesh | null;
  lastSpriteUrl: string;
  lastKeyframeUrl: string;
  baseColorHex: number;
}

interface KeyframeTexSet {
  ready: boolean;
  frames: [THREE.Texture, THREE.Texture, THREE.Texture, THREE.Texture];
}

function getSoldierPalette(u: BattleUnit): { armor: number; trim: number; cloth: number; crest: number } {
  if (u.team === 'ally') {
    switch (u.soldierType) {
      case 'shield':
        return { armor: 0x7c8ea1, trim: 0xb08b4f, cloth: 0x1e3554, crest: 0x6483ab };
      case 'spear':
        return { armor: 0x8b8578, trim: 0xa67c37, cloth: 0x452d1a, crest: 0xb08446 };
      case 'sword':
        return { armor: 0x94797c, trim: 0xcbd5e1, cloth: 0x4f1724, crest: 0x9c3242 };
      case 'cavalry':
        return { armor: 0xa1a8b5, trim: 0xb8964e, cloth: 0x2c254d, crest: 0x7e6ba6 };
      default:
        return { armor: 0x6b7768, trim: 0x8f6632, cloth: 0x1c2e20, crest: 0x5c7557 };
    }
  }
  switch (u.soldierType) {
    case 'shield':
      return { armor: 0x3b424c, trim: 0x8f332c, cloth: 0x12151c, crest: 0x7f1d1d };
    case 'spear':
      return { armor: 0x4c524b, trim: 0x784824, cloth: 0x23291e, crest: 0x6b5b34 };
    case 'sword':
      return { armor: 0x4a3134, trim: 0x9ca3af, cloth: 0x290d11, crest: 0x881f24 };
    case 'cavalry':
      return { armor: 0x2f3138, trim: 0x783535, cloth: 0x111116, crest: 0x6e2b2b };
    default:
      return { armor: 0x36313d, trim: 0x7a4236, cloth: 0x1b1521, crest: 0x693440 };
  }
}

interface BossWarlord3D {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Mesh;
  swordPivot: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  auraRing: THREE.Mesh;
  auraMat: THREE.MeshBasicMaterial;
  telegraphRing: THREE.Mesh;
  flashMats: THREE.MeshStandardMaterial[];
}

export class ThreeUnitSystem {
  readonly group = new THREE.Group();

  // InstancedMesh pools for PBR 3D soldiers (local +X = forward, +Y = up, +Z = right)
  private torsoPool: THREE.InstancedMesh;
  private headPool: THREE.InstancedMesh;
  private crestPool: THREE.InstancedMesh;
  private legPool: THREE.InstancedMesh;
  private capePool: THREE.InstancedMesh;
  private shieldPool: THREE.InstancedMesh;
  private spearPool: THREE.InstancedMesh;
  private swordPool: THREE.InstancedMesh;
  private bowPool: THREE.InstancedMesh;
  private horseBodyPool: THREE.InstancedMesh;
  private horseHeadPool: THREE.InstancedMesh;
  private horseLegPool: THREE.InstancedMesh;
  private frozenIcePool: THREE.InstancedMesh;
  private frozenIceMat: THREE.ShaderMaterial;

  private heroBillboards = new Map<string, HeroBillboard3D>();
  private bossWarlords = new Map<string, BossWarlord3D>();
  private gltfRegistry = new ThreeGltfRegistry();
  private gltfInstances = new Map<string, GltfModelInstance>();
  private unitVisuals = new Map<string, UnitVisualState>();
  private texLoader = new THREE.TextureLoader();
  private spriteTexCache = new Map<string, { tex: THREE.Texture; ready: boolean }>();
  private keyframeTexCache = new Map<string, KeyframeTexSet>();
  private standeeGeo: THREE.PlaneGeometry;
  private sculptedGeos: ReturnType<typeof createSculptedUnitGeos>;
  private disposables: { dispose: () => void }[] = [];

  private dummy = new THREE.Object3D();
  private partDummy = new THREE.Object3D();
  private tmpMat = new THREE.Matrix4();
  private tmpCol = new THREE.Color();
  private flashHotCol = new THREE.Color(0xfff1c2);
  private flashCol = new THREE.Color(0xff4444);
  private frostCol = new THREE.Color(0x7dd3fc);

  constructor() {
    this.gltfRegistry.init();
    const pbr = getPbrTextures();

    const armorMat = (roughnessScale: number, metalnessScale: number, envMapIntensity: number) =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: pbr.armor.map,
        bumpMap: pbr.armor.bumpMap,
        bumpScale: 1.25,
        roughnessMap: pbr.armor.roughnessMap,
        metalnessMap: pbr.armor.metalnessMap,
        roughness: roughnessScale,
        metalness: metalnessScale,
        envMapIntensity,
      });

    const clothMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: pbr.cloth.map,
        bumpMap: pbr.cloth.bumpMap,
        bumpScale: 1.05,
        roughnessMap: pbr.cloth.roughnessMap,
        roughness: 1.0,
        metalness: 0.06,
        envMapIntensity: 0.55,
      });

    // Multi-part sculpted medieval armor, visored helms, shields, blades & anatomical warhorses
    this.sculptedGeos = createSculptedUnitGeos();
    const {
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
    } = this.sculptedGeos;

    this.standeeGeo = new THREE.PlaneGeometry(1, 1);
    this.standeeGeo.translate(0, 0.46, 0);

    const mTorso = armorMat(0.95, 1.0, 1.55);
    const mHead = armorMat(0.85, 1.0, 1.75);
    const mCrest = clothMat();
    const mLeg = clothMat();
    const mCape = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pbr.cloth.map,
      bumpMap: pbr.cloth.bumpMap,
      bumpScale: 1.05,
      roughnessMap: pbr.cloth.roughnessMap,
      roughness: 1.0,
      metalness: 0.05,
      side: THREE.DoubleSide,
      envMapIntensity: 0.5,
    });
    const mShield = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pbr.shield.map,
      bumpMap: pbr.shield.bumpMap,
      bumpScale: 1.55,
      roughnessMap: pbr.shield.roughnessMap,
      metalnessMap: pbr.shield.metalnessMap,
      roughness: 0.95,
      metalness: 1.0,
      envMapIntensity: 1.65,
    });
    const mSpear = armorMat(0.76, 1.0, 1.9);
    const mSword = armorMat(0.72, 1.0, 1.95);
    const mBow = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pbr.wood.map,
      bumpMap: pbr.wood.bumpMap,
      bumpScale: 1.1,
      roughnessMap: pbr.wood.roughnessMap,
      roughness: 1.0,
      metalness: 0.08,
      envMapIntensity: 0.6,
    });
    const mHorse = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pbr.cloth.map,
      bumpMap: pbr.cloth.bumpMap,
      bumpScale: 0.75,
      roughnessMap: pbr.cloth.roughnessMap,
      roughness: 0.85,
      metalness: 0.24,
      envMapIntensity: 0.95,
    });

    this.disposables.push(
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
      this.standeeGeo,
      mTorso,
      mHead,
      mCrest,
      mLeg,
      mCape,
      mShield,
      mSpear,
      mSword,
      mBow,
      mHorse
    );

    const mkPool = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number) => {
      const im = new THREE.InstancedMesh(geo, mat, count);
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      this.group.add(im);
      return im;
    };

    this.torsoPool = mkPool(torsoGeo, mTorso, MAX_SOLDIERS);
    this.headPool = mkPool(headGeo, mHead, MAX_SOLDIERS);
    this.crestPool = mkPool(crestGeo, mCrest, MAX_SOLDIERS);
    this.legPool = mkPool(legGeo, mLeg, MAX_LEGS);
    this.capePool = mkPool(capeGeo, mCape, MAX_SOLDIERS);
    this.shieldPool = mkPool(shieldGeo, mShield, MAX_SOLDIERS);
    this.spearPool = mkPool(spearGeo, mSpear, MAX_SOLDIERS);
    this.swordPool = mkPool(swordGeo, mSword, MAX_SOLDIERS);
    this.bowPool = mkPool(bowGeo, mBow, MAX_SOLDIERS);
    this.horseBodyPool = mkPool(horseBodyGeo, mHorse, MAX_CAV);
    this.horseHeadPool = mkPool(horseHeadGeo, mHorse, MAX_CAV);
    this.horseLegPool = mkPool(horseLegGeo, mHorse, MAX_HORSE_LEGS);

    const iceGeo = createIceCrystalClusterGeo();
    this.frozenIceMat = createGlacialIceMaterial();
    this.frozenIcePool = new THREE.InstancedMesh(iceGeo, this.frozenIceMat, MAX_FROZEN_ICE);
    this.frozenIcePool.frustumCulled = false;
    this.frozenIcePool.count = 0;
    this.frozenIcePool.setColorAt(0, this.frostCol);
    this.group.add(this.frozenIcePool);
    this.disposables.push(iceGeo, this.frozenIceMat);
  }

  private getSpriteTexture(url: string): THREE.Texture {
    const cached = this.spriteTexCache.get(url);
    if (cached) return cached.tex;

    const entry = { tex: new THREE.Texture(), ready: false };
    this.spriteTexCache.set(url, entry);

    this.texLoader.load(url, (loaded) => {
      entry.tex.image = loaded.image;
      entry.tex.colorSpace = THREE.SRGBColorSpace;
      entry.tex.anisotropy = 8;
      entry.tex.minFilter = THREE.LinearMipmapLinearFilter;
      entry.tex.magFilter = THREE.LinearFilter;
      entry.tex.needsUpdate = true;
      entry.ready = true;
    });
    this.disposables.push(entry.tex);
    return entry.tex;
  }

  private getKeyframeTextures(url: string): KeyframeTexSet {
    const cached = this.keyframeTexCache.get(url);
    if (cached) return cached;

    const makeFrameTex = (offsetX: number) => {
      const t = new THREE.Texture();
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.repeat.set(0.25, 1);
      t.offset.set(offsetX, 0);
      t.anisotropy = 8;
      this.disposables.push(t);
      return t;
    };

    const set: KeyframeTexSet = {
      ready: false,
      frames: [
        makeFrameTex(0),
        makeFrameTex(0.25),
        makeFrameTex(0.5),
        makeFrameTex(0.75),
      ],
    };
    this.keyframeTexCache.set(url, set);

    this.texLoader.load(url, (loaded) => {
      for (const ft of set.frames) {
        ft.image = loaded.image;
        ft.needsUpdate = true;
      }
      set.ready = true;
    });
    return set;
  }

  private createBossWarlord3D(): BossWarlord3D {
    const pbr = getPbrTextures();
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.scale.setScalar(1.92);
    root.add(body);

    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x38282b,
      map: pbr.armor.map,
      bumpMap: pbr.armor.bumpMap,
      bumpScale: 1.4,
      roughnessMap: pbr.armor.roughnessMap,
      metalnessMap: pbr.armor.metalnessMap,
      roughness: 0.88,
      metalness: 1.0,
      envMapIntensity: 1.7,
    });
    const crimsonSteelMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      map: pbr.shield.map,
      bumpMap: pbr.shield.bumpMap,
      bumpScale: 1.3,
      roughnessMap: pbr.shield.roughnessMap,
      metalnessMap: pbr.shield.metalnessMap,
      roughness: 0.85,
      metalness: 0.95,
      envMapIntensity: 1.65,
    });
    const cloakMat = new THREE.MeshStandardMaterial({
      color: 0x5c1118,
      map: pbr.cloth.map,
      bumpMap: pbr.cloth.bumpMap,
      bumpScale: 1.1,
      roughnessMap: pbr.cloth.roughnessMap,
      roughness: 1.0,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      map: pbr.armor.map,
      bumpMap: pbr.armor.bumpMap,
      bumpScale: 1.2,
      roughnessMap: pbr.armor.roughnessMap,
      metalnessMap: pbr.armor.metalnessMap,
      roughness: 0.65,
      metalness: 1.0,
      envMapIntensity: 2.0,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });

    const hipY = 7.0;
    const legL = new THREE.Mesh(this.sculptedGeos.legGeo, plateMat);
    legL.position.set(0, hipY, -1.75);
    const legR = new THREE.Mesh(this.sculptedGeos.legGeo, plateMat);
    legR.position.set(0, hipY, 1.75);
    body.add(legL, legR);

    const torso = new THREE.Mesh(this.sculptedGeos.torsoGeo, plateMat);
    torso.position.set(0, hipY, 0);
    body.add(torso);

    const head = new THREE.Mesh(this.sculptedGeos.headGeo, plateMat);
    head.position.set(0, 10.6, 0);
    const crest = new THREE.Mesh(this.sculptedGeos.crestGeo, crimsonSteelMat);
    crest.scale.setScalar(1.38);
    crest.position.set(0, 13.6, 0);
    const visorGlow = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 1.9), eyeMat);
    visorGlow.position.set(2.3, 10.6, 0);
    const cape = new THREE.Mesh(this.sculptedGeos.capeGeo, cloakMat);
    cape.scale.set(1.25, 1.15, 1.35);
    const shield = new THREE.Mesh(this.sculptedGeos.shieldGeo, crimsonSteelMat);
    shield.position.set(3.9, 5.2, -3.5);
    shield.rotation.y = 0.28;
    const swordPivot = new THREE.Group();
    swordPivot.position.set(2.2, 5.6, 4.1);
    const blade = new THREE.Mesh(this.sculptedGeos.swordGeo, bladeMat);
    blade.scale.set(1.52, 1.48, 1.35);
    swordPivot.add(blade);
    torso.add(head, crest, visorGlow, cape, shield, swordPivot);

    for (const m of [legL, legR, torso, head, crest, cape, shield, blade]) {
      m.castShadow = true;
      m.receiveShadow = true;
    }

    const auraGeo = new THREE.RingGeometry(15, 19.5, 36);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xb91c1c,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
    });
    const auraRing = new THREE.Mesh(auraGeo, auraMat);
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 1.0;
    root.add(auraRing);

    const tGeo = new THREE.RingGeometry(142, 150, 48);
    const tMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.74,
    });
    const telegraphRing = new THREE.Mesh(tGeo, tMat);
    telegraphRing.rotation.x = -Math.PI / 2;
    telegraphRing.position.y = 1.3;
    telegraphRing.visible = false;
    root.add(telegraphRing);

    this.disposables.push(
      plateMat,
      crimsonSteelMat,
      cloakMat,
      bladeMat,
      eyeMat,
      visorGlow.geometry,
      auraGeo,
      auraMat,
      tGeo,
      tMat
    );
    this.group.add(root);

    return {
      root,
      body,
      torso,
      swordPivot,
      legL,
      legR,
      auraRing,
      auraMat,
      telegraphRing,
      flashMats: [plateMat, crimsonSteelMat, cloakMat],
    };
  }

  private createHeroBillboard(u: BattleUnit): HeroBillboard3D {
    const root = new THREE.Group();
    const billboard = new THREE.Group();
    root.add(billboard);

    const baseColorHex = u.isBoss ? 0xef4444 : new THREE.Color(u.color).getHex();
    const initialTex = u.keyframeSheet
      ? this.getKeyframeTextures(u.keyframeSheet).frames[0]
      : this.getSpriteTexture(u.sprite);

    const standeeMat = new THREE.MeshStandardMaterial({
      map: initialTex,
      emissiveMap: initialTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.24,
      alphaTest: 0.42,
      transparent: false,
      side: THREE.DoubleSide,
      shadowSide: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.06,
      envMapIntensity: 0.55,
    });
    const standee = new THREE.Mesh(this.standeeGeo, standeeMat);
    standee.castShadow = true;
    standee.receiveShadow = true;

    const after1Mat = new THREE.MeshBasicMaterial({
      map: initialTex,
      color: baseColorHex,
      alphaTest: 0.2,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const after1 = new THREE.Mesh(this.standeeGeo, after1Mat);
    after1.visible = false;

    const after2Mat = new THREE.MeshBasicMaterial({
      map: initialTex,
      color: baseColorHex,
      alphaTest: 0.2,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const after2 = new THREE.Mesh(this.standeeGeo, after2Mat);
    after2.visible = false;

    billboard.add(after2, after1, standee);

    // Pulsing Ground Hero / Boss Aura Ring
    const auraGeo = new THREE.RingGeometry(13, 17, 36);
    const auraMat = new THREE.MeshBasicMaterial({
      color: baseColorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
    });
    const auraRing = new THREE.Mesh(auraGeo, auraMat);
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 1.0;
    root.add(auraRing);

    let telegraphRing: THREE.Mesh | null = null;
    if (u.isBoss) {
      const tGeo = new THREE.RingGeometry(142, 150, 48);
      const tMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.74,
      });
      telegraphRing = new THREE.Mesh(tGeo, tMat);
      telegraphRing.rotation.x = -Math.PI / 2;
      telegraphRing.position.y = 1.3;
      telegraphRing.visible = false;
      root.add(telegraphRing);
      this.disposables.push(tGeo, tMat);
    }

    this.disposables.push(standeeMat, after1Mat, after2Mat, auraGeo, auraMat);
    this.group.add(root);

    return {
      root,
      billboard,
      standee,
      standeeMat,
      after1,
      after1Mat,
      after2,
      after2Mat,
      auraRing,
      auraMat,
      telegraphRing,
      lastSpriteUrl: u.sprite,
      lastKeyframeUrl: u.keyframeSheet ?? '',
      baseColorHex,
    };
  }

  update(
    units: BattleUnit[],
    elapsedSec: number,
    heightFn: (x: number, z: number) => number,
    largeBattle: boolean,
    cameraPos: THREE.Vector3,
    dt = 0.016
  ) {
    let tIdx = 0;
    let lIdx = 0;
    let sShieldIdx = 0;
    let sSpearIdx = 0;
    let sSwordIdx = 0;
    let sBowIdx = 0;
    let cavIdx = 0;
    let hLegIdx = 0;
    let iceIdx = 0;

    this.frozenIceMat.uniforms.uTime.value = elapsedSec;

    const unitScale = largeBattle ? 0.74 : 0.96;
    const activeHeroIds = new Set<string>();
    const activeBossIds = new Set<string>();
    const activeGltfIds = new Set<string>();

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.hp <= 0 && u.deathTimer <= 0) continue;

      const groundY = heightFn(u.x, u.y);
      const isDying = u.hp <= 0 && u.deathTimer > 0;
      const deathProg = isDying ? Math.min(1, Math.max(0, 1 - u.deathTimer / 0.55)) : 0;
      const isFrozen = !isDying && u.freezeTimer > 0;
      const isChilled = !isDying && !isFrozen && u.frostSlowTimer > 0;
      const freezeLevel: 0 | 1 | 2 = isFrozen ? 2 : isChilled ? 1 : 0;
      const isStunned = isFrozen || u.stunTimer > 0 || u.z > 4;
      const moveSpeedNow = Math.hypot(u.moveVx ?? 0, u.moveVy ?? 0);
      const isWalking = !isDying && !isStunned && u.animState === 'walk' && u.attackAnim <= 0;
      const isAttacking = !isDying && !isFrozen && u.attackAnim > 0;
      const isWindup = isAttacking && u.attackAnim > 0.2;
      const isStrike = isAttacking && u.attackAnim <= 0.2;

      // Smooth visual yaw, momentum lean & lateral turn banking so units feel weighty
      let vis = this.unitVisuals.get(u.uid);
      if (!vis) {
        vis = {
          yaw: -u.facingAngle,
          bank: 0,
          pitch: 0,
          animHold: 0,
          lastAnim: 'idle',
        };
        this.unitVisuals.set(u.uid, vis);
      }
      const targetYaw = -u.facingAngle;
      const yawDiff = Math.atan2(Math.sin(targetYaw - vis.yaw), Math.cos(targetYaw - vis.yaw));
      const yawStep = 1 - Math.exp(-Math.min(18, 13) * Math.max(0.004, dt));
      const yawDelta = yawDiff * yawStep;
      vis.yaw += yawDelta;

      const isCavUnit = u.soldierType === 'cavalry' || u.heroClass === 'cavalry';
      const speedNorm = Math.min(1.25, moveSpeedNow / Math.max(1, u.moveSpeed));
      const targetPitch = isWalking ? -0.075 * speedNorm * (isCavUnit ? 1.25 : 1.0) : 0;
      const angVel = dt > 0.0005 ? yawDelta / dt : 0;
      const targetBank = isWalking ? Math.max(-0.2, Math.min(0.2, angVel * (isCavUnit ? 0.042 : 0.024))) : 0;
      const leanBlend = 1 - Math.exp(-8.5 * Math.max(0.004, dt));
      vis.pitch += (targetPitch - vis.pitch) * leanBlend;
      vis.bank += (targetBank - vis.bank) * leanBlend;

      vis.animHold = Math.max(0, vis.animHold - dt);
      const desiredAnim: GltfAnimState = isDying
        ? 'death'
        : u.skillAnimTimer > 0 && !isFrozen
        ? 'skill'
        : isAttacking
        ? 'attack'
        : isWalking
        ? 'walk'
        : 'idle';
      let chosenAnim = vis.lastAnim;
      if (desiredAnim !== vis.lastAnim) {
        const urgent = desiredAnim === 'death' || desiredAnim === 'attack' || desiredAnim === 'skill' || isFrozen;
        if (urgent || vis.animHold <= 0) {
          chosenAnim = desiredAnim;
          vis.lastAnim = desiredAnim;
          vis.animHold = 0.14;
        }
      }

      const yaw = vis.yaw;

      // Directional hit recoil & impact vibration
      const staggerNorm = Math.min(1, u.hitStagger / 0.16);
      const hitJitter = staggerNorm > 0.05 ? Math.sin(elapsedSec * 95 + i * 1.7) * 1.6 * staggerNorm : 0;
      const recoilDir = u.hitAngle - u.facingAngle;
      const recoilForward = Math.cos(recoilDir) * staggerNorm;
      const recoilSide = Math.sin(recoilDir) * staggerNorm;
      const flashNorm = Math.min(1, u.hitFlash / 0.16);

      // Render 3D faceted glacial ice crystal prison around frozen units
      if (isFrozen && iceIdx < MAX_FROZEN_ICE) {
        const iceFade = Math.min(1, u.freezeTimer / 0.35);
        const iceScale = (u.isBoss ? 17 : u.isHero ? 12.2 : 9.2) * (0.72 + 0.28 * iceFade);
        this.dummy.position.set(u.x, groundY + u.z, u.y);
        this.dummy.rotation.set(0.06, (i * 1.37) % (Math.PI * 2), -0.05);
        this.dummy.scale.set(iceScale, iceScale * (u.isBoss ? 1.2 : 1.02), iceScale);
        this.dummy.updateMatrix();
        this.frozenIcePool.setMatrixAt(iceIdx, this.dummy.matrix);
        this.tmpCol.setHex(i % 2 === 0 ? 0x67e8f9 : 0xe0f2fe);
        this.frozenIcePool.setColorAt(iceIdx++, this.tmpCol);
      }

      // Drop-in .glb skeletal model override when declared in /assets/models/manifest.json
      const slotKey =
        u.isBoss
          ? u.sprite.includes('chibi_frost')
            ? 'hero_frost'
            : 'enemy_boss'
          : u.isHero && u.heroId
          ? `hero_${u.heroId}`
          : !largeBattle && u.soldierType
          ? u.team === 'ally'
            ? `soldier_${u.soldierType}`
            : `enemy_${u.soldierType}`
          : '';
      if (slotKey && this.gltfRegistry.hasModel(slotKey)) {
        activeGltfIds.add(u.uid);
        let inst = this.gltfInstances.get(u.uid);
        if (!inst) {
          inst = this.gltfRegistry.instantiate(slotKey) ?? undefined;
          if (inst) {
            if (u.isHero || u.isBoss) {
              const baseColorHex = u.isBoss ? 0xef4444 : new THREE.Color(u.color).getHex();
              const auraGeo = new THREE.RingGeometry(13, 17, 36);
              const auraMat = new THREE.MeshBasicMaterial({
                color: baseColorHex,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.82,
              });
              const auraRing = new THREE.Mesh(auraGeo, auraMat);
              auraRing.rotation.x = -Math.PI / 2;
              auraRing.position.y = 1.0;
              inst.root.add(auraRing);
              inst.auraRing = auraRing;
              this.disposables.push(auraGeo, auraMat);
              if (u.isBoss) {
                const tGeo = new THREE.RingGeometry(142, 150, 48);
                const tMat = new THREE.MeshBasicMaterial({
                  color: 0xef4444,
                  side: THREE.DoubleSide,
                  transparent: true,
                  opacity: 0.78,
                });
                const telegraphRing = new THREE.Mesh(tGeo, tMat);
                telegraphRing.rotation.x = -Math.PI / 2;
                telegraphRing.position.y = 1.3;
                telegraphRing.visible = false;
                inst.root.add(telegraphRing);
                inst.telegraphRing = telegraphRing;
                this.disposables.push(tGeo, tMat);
              }
            }
            this.group.add(inst.root);
            this.gltfInstances.set(u.uid, inst);
          }
        }
        if (inst) {
          inst.root.visible = true;
          let posX = u.x + hitJitter * Math.cos(u.hitAngle);
          let posZ = u.y + hitJitter * Math.sin(u.hitAngle);
          let jumpY = 0;
          let tiltZ = recoilForward * 0.26 + vis.pitch;
          let tiltX = -recoilSide * 0.18 + vis.bank;
          let spinYaw = 0;
          let popScale = u.isBoss && slotKey === 'hero_frost' ? 1.15 : 1.0;

          if (isDying) {
            if (!inst.hasNativeDeath) {
              tiltZ = -deathProg * 1.35;
            } else if (u.z > 3) {
              tiltZ = Math.min(0.65, u.z * 0.008);
            }
          } else if (u.z > 4) {
            tiltZ = Math.min(0.68, 0.22 + u.z * 0.007);
          } else if (u.skillAnimTimer > 0) {
            const prog = 1 - Math.min(1, u.skillAnimTimer / 0.95);
            popScale *= 1 + Math.sin(prog * Math.PI) * 0.16;
            if (!inst.hasNativeSkill) {
              jumpY = Math.sin(prog * Math.PI) * 16;
              spinYaw = prog * Math.PI * 2;
            }
          } else if (isAttacking && !inst.hasNativeAttack) {
            const lunge = isStrike ? 9 : -3;
            posX += Math.cos(u.facingAngle) * lunge;
            posZ += Math.sin(u.facingAngle) * lunge;
            tiltZ += isStrike ? -0.18 : 0.12;
          }

          if (staggerNorm > 0.05 && !isDying) {
            popScale *= 1 - staggerNorm * 0.06;
          }

          inst.root.position.set(posX, groundY + u.z + jumpY, posZ);
          inst.root.rotation.set(tiltX, yaw + spinYaw, tiltZ);
          inst.root.scale.set(popScale, popScale * (staggerNorm > 0.1 ? 0.94 : 1), popScale);

          if (inst.auraRing) {
            inst.auraRing.visible = !isDying && u.z < 5;
            const skillReady =
              u.team === 'ally' && u.isHero && u.skillCooldown > 0 && u.skillTimer >= u.skillCooldown;
            const pulse = skillReady
              ? 1.12 + Math.sin(elapsedSec * 9.0 + i) * 0.14
              : 1 + Math.sin(elapsedSec * 4.5 + i) * 0.08;
            inst.auraRing.scale.setScalar(pulse);
            const auraMat = inst.auraRing.material as THREE.MeshBasicMaterial;
            auraMat.opacity = skillReady ? 0.96 : 0.82;
          }
          if (inst.telegraphRing) {
            inst.telegraphRing.visible = Boolean(u.bossSkillPending && !isDying);
            if (inst.telegraphRing.visible) {
              const p = 1 - Math.max(0, u.bossTelegraphTimer) / 1.0;
              inst.telegraphRing.scale.setScalar(0.35 + 0.65 * p);
            }
          }

          inst.play(chosenAnim);
          inst.setMoveRate(isWalking ? Math.max(0.5, speedNorm * 1.1) : 1.0);
          const accentHex = u.isBoss ? 0xef4444 : new THREE.Color(u.color).getHex();
          inst.setHitFlash(flashNorm, u.skillAnimTimer > 0 && !isDying, accentHex, freezeLevel);
          inst.update(dt);
          continue;
        }
      }

      if (u.isBoss) {
        activeBossIds.add(u.uid);
        let bw = this.bossWarlords.get(u.uid);
        if (!bw) {
          bw = this.createBossWarlord3D();
          this.bossWarlords.set(u.uid, bw);
        }
        bw.root.visible = true;
        const posX = u.x + hitJitter * Math.cos(u.hitAngle);
        const posZ = u.y + hitJitter * Math.sin(u.hitAngle);
        const bob = isWalking ? Math.abs(Math.sin(u.walkPhase * 1.1)) * 2.2 : 0;
        bw.root.position.set(posX, groundY + u.z + bob, posZ);

        const fallZ = isDying
          ? -deathProg * 1.4
          : u.z > 4
          ? Math.min(0.65, 0.18 + u.z * 0.008)
          : recoilForward * 0.22;
        bw.body.rotation.set(-recoilSide * 0.15, yaw, fallZ);

        const stride = isWalking ? Math.sin(u.walkPhase * 1.1) * 0.52 : 0;
        bw.legL.rotation.z = stride;
        bw.legR.rotation.z = -stride;

        const slamProg = u.skillAnimTimer > 0 ? 1 - Math.min(1, u.skillAnimTimer / 0.95) : 0;
        if (u.skillAnimTimer > 0 && !isDying) {
          bw.torso.rotation.z = -Math.sin(slamProg * Math.PI) * 0.42;
          bw.swordPivot.rotation.z = -1.6 * Math.sin(slamProg * Math.PI);
        } else if (isStrike) {
          const st = Math.sin((u.attackAnim / 0.2) * Math.PI);
          bw.torso.rotation.z = -0.32 * st;
          bw.swordPivot.rotation.z = -1.45 * st;
        } else if (isWindup) {
          bw.torso.rotation.z = 0.22;
          bw.swordPivot.rotation.z = 1.1;
        } else {
          bw.torso.rotation.z = isWalking ? -0.14 : Math.sin(u.animTime * 2.4) * 0.04;
          bw.swordPivot.rotation.z = 0.25;
        }

        const fTier =
          flashNorm > 0.55
            ? 2
            : u.hitFlash > 0
            ? 1
            : isFrozen
            ? 4
            : isChilled
            ? 5
            : u.skillAnimTimer > 0 && !isDying
            ? 3
            : 0;
        const fHex =
          fTier === 2
            ? 0xfff1c2
            : fTier === 1
            ? 0xff3b3b
            : fTier === 4
            ? 0x7dd3fc
            : fTier === 5
            ? 0x38bdf8
            : fTier === 3
            ? 0xef4444
            : 0x000000;
        const fInt =
          fTier === 2 ? 1.1 : fTier === 1 ? 0.65 : fTier === 4 ? 0.78 : fTier === 5 ? 0.3 : fTier === 3 ? 0.48 : 0;
        for (const fm of bw.flashMats) {
          fm.emissive.setHex(fHex);
          fm.emissiveIntensity = fInt;
        }

        bw.auraRing.visible = !isDying && u.z < 5;
        bw.auraRing.scale.setScalar(1 + Math.sin(elapsedSec * 4.5 + i) * 0.09);
        bw.telegraphRing.visible = Boolean(u.bossSkillPending && !isDying);
        if (bw.telegraphRing.visible) {
          const p = 1 - Math.max(0, u.bossTelegraphTimer) / 1.0;
          bw.telegraphRing.scale.setScalar(0.35 + 0.65 * p);
        }
        continue;
      }

      if (u.isHero) {
        activeHeroIds.add(u.uid);
        let hb = this.heroBillboards.get(u.uid);
        if (!hb) {
          hb = this.createHeroBillboard(u);
          this.heroBillboards.set(u.uid, hb);
        }
        hb.root.visible = true;
        hb.root.position.set(u.x, groundY + u.z, u.y);

        // Cylindrical billboard facing camera horizontally with slight backward tilt for even sunlight
        const camYaw = Math.atan2(cameraPos.x - u.x, cameraPos.z - u.y);
        hb.billboard.rotation.set(-0.14, camYaw, 0);

        const isCavalryHero = u.heroClass === 'cavalry';
        const baseSize = largeBattle
          ? u.isBoss
            ? 58
            : isCavalryHero
            ? 56
            : 50
          : u.isBoss
          ? 54
          : isCavalryHero
          ? 50
          : 44;

        const kfSet = u.keyframeSheet ? this.getKeyframeTextures(u.keyframeSheet) : null;
        let activeTex: THREE.Texture = kfSet
          ? kfSet.frames[0]
          : this.getSpriteTexture(u.sprite);

        let sx = baseSize;
        let sy = baseSize;
        let tiltZ = 0;
        let bounceY = 0;
        let lungeX = 0;

        if (isDying) {
          hb.billboard.rotation.x = -0.14 - deathProg * 1.15;
          sy = baseSize * Math.max(0.2, 1 - deathProg * 0.45);
          hb.after1.visible = false;
          hb.after2.visible = false;
        } else if (u.skillAnimTimer > 0 && kfSet) {
          activeTex = kfSet.frames[3];
          const prog = 1 - u.skillAnimTimer / 0.95;
          bounceY = Math.sin(prog * Math.PI) * 14;
          sx = baseSize * 1.12;
          sy = baseSize * 1.08;
          tiltZ = -u.facing * 0.05;

          hb.after1.visible = true;
          hb.after1Mat.map = activeTex;
          hb.after1.position.set(-u.facing * 7, bounceY * 0.7, -2.5);
          hb.after1.scale.set((u.facing >= 0 ? 1 : -1) * sx, sy, 1);

          hb.after2.visible = true;
          hb.after2Mat.map = activeTex;
          hb.after2.position.set(-u.facing * 13, bounceY * 0.4, -5);
          hb.after2.scale.set((u.facing >= 0 ? 1 : -1) * sx, sy, 1);
        } else if (isStrike) {
          if (kfSet) activeTex = kfSet.frames[2];
          const strikeT = Math.sin((u.attackAnim / 0.2) * Math.PI);
          sx = baseSize * (1 + 0.09 * strikeT);
          sy = baseSize * (1 - 0.06 * strikeT);
          tiltZ = -u.facing * 0.11 * strikeT;
          bounceY = 2.5 * strikeT;
          lungeX = u.facing * 5 * strikeT;

          hb.after1.visible = true;
          hb.after1Mat.map = activeTex;
          hb.after1.position.set(-u.facing * 5, 0, -2);
          hb.after1.scale.set((u.facing >= 0 ? 1 : -1) * baseSize, baseSize, 1);
          hb.after2.visible = false;
        } else if (isWindup) {
          sx = baseSize * 0.94;
          sy = baseSize * 1.05;
          tiltZ = u.facing * 0.14;
          lungeX = -u.facing * 2.5;
          hb.after1.visible = false;
          hb.after2.visible = false;
        } else if (isWalking) {
          if (kfSet) activeTex = kfSet.frames[1];
          if (isCavalryHero) {
            const p = u.walkPhase * 1.15;
            const sinP = Math.sin(p);
            bounceY = Math.pow(Math.abs(sinP), 0.72) * (4.5 + u.chargeSpeed * 4.5);
            tiltZ = -u.facing * (Math.sin(p - 0.55) * 0.12 + u.chargeSpeed * 0.08);
            sx = baseSize * (1 + sinP * 0.05);
            sy = baseSize * (1 - sinP * 0.05);
          } else {
            const stride = Math.abs(Math.sin(u.walkPhase * 0.9));
            bounceY = stride * 3.2;
            tiltZ = -u.facing * 0.07;
            sx = baseSize * (1 + stride * 0.03);
            sy = baseSize * (1 - stride * 0.03);
          }
          hb.after1.visible = false;
          hb.after2.visible = false;
        } else {
          const breathe = Math.sin(u.animTime * 3.2) * 0.025;
          sy = baseSize * (1 + breathe);
          hb.after1.visible = false;
          hb.after2.visible = false;
        }

        if (hb.standeeMat.map !== activeTex) {
          hb.standeeMat.map = activeTex;
          hb.standeeMat.emissiveMap = activeTex;
          hb.standeeMat.needsUpdate = true;
        }
        hb.standee.position.set(lungeX, bounceY, 0);
        hb.standee.rotation.z = tiltZ;
        hb.standee.scale.set((u.facing >= 0 ? 1 : -1) * sx, sy, 1);

        if (flashNorm > 0.55) {
          hb.standeeMat.emissive.setHex(0xfff1c2);
          hb.standeeMat.emissiveIntensity = 1.25;
        } else if (u.hitFlash > 0) {
          hb.standeeMat.emissive.setHex(0xff4444);
          hb.standeeMat.emissiveIntensity = 0.85;
        } else {
          hb.standeeMat.emissive.setHex(0xffffff);
          hb.standeeMat.emissiveIntensity = 0.24;
        }

        const skillReady =
          u.team === 'ally' && u.isHero && u.skillCooldown > 0 && u.skillTimer >= u.skillCooldown;
        const auraScale = skillReady
          ? 1.12 + Math.sin(elapsedSec * 9.0 + i) * 0.14
          : 1 + Math.sin(elapsedSec * 4.5 + i) * 0.09;
        hb.auraRing.scale.setScalar(auraScale);
        hb.auraMat.opacity = skillReady ? 0.96 : 0.8;
        hb.auraRing.visible = !isDying && u.z < 5;
        if (hb.telegraphRing) {
          hb.telegraphRing.visible = Boolean(u.bossSkillPending && !isDying);
          if (hb.telegraphRing.visible) {
            const p = 1 - Math.max(0, u.bossTelegraphTimer) / 1.0;
            hb.telegraphRing.scale.setScalar(0.35 + 0.65 * p);
          }
        }
        continue;
      }

      // GPU-Instanced PBR 3D Soldier Assembly
      if (tIdx >= MAX_SOLDIERS) continue;

      const pal = getSoldierPalette(u);
      const isCav = u.soldierType === 'cavalry';
      const s = unitScale;

      let legSwing = 0;
      let torsoLean = 0;
      let bob = 0;
      if (isStrike) {
        const st = Math.sin((u.attackAnim / 0.2) * Math.PI);
        torsoLean = -0.28 * st;
        legSwing = 0.3 * st;
      } else if (isWindup) {
        torsoLean = 0.18;
      } else if (isWalking) {
        const sv = Math.sin(u.walkPhase * 1.15);
        legSwing = sv * 0.55;
        bob = Math.abs(sv) * 1.4 * s;
        torsoLean = -0.14;
      }

      const baseY = groundY + u.z + bob;
      const fallRot = isDying
        ? deathProg * 1.48
        : u.z > 3
        ? Math.min(0.65, 0.16 + u.z * 0.008)
        : recoilForward * 0.32;
      const soldierPosX = u.x + hitJitter * Math.cos(u.hitAngle);
      const soldierPosZ = u.y + hitJitter * Math.sin(u.hitAngle);

      const setPartMatrix = (
        pool: THREE.InstancedMesh,
        idx: number,
        lx: number,
        ly: number,
        lz: number,
        rx: number,
        ry: number,
        rz: number,
        sx: number,
        sy: number,
        sz: number,
        colHex: number
      ) => {
        this.dummy.position.set(soldierPosX, baseY, soldierPosZ);
        this.dummy.rotation.set(-recoilSide * 0.2 + vis.bank, yaw, fallRot + vis.pitch);
        this.dummy.scale.set(
          s * (staggerNorm > 0.1 ? 1.06 : 1),
          s * (staggerNorm > 0.1 ? 0.92 : 1),
          s * (staggerNorm > 0.1 ? 1.06 : 1)
        );
        this.dummy.updateMatrix();

        this.partDummy.position.set(lx, ly, lz);
        this.partDummy.rotation.set(rx, ry, rz);
        this.partDummy.scale.set(sx, sy, sz);
        this.partDummy.updateMatrix();

        this.tmpMat.multiplyMatrices(this.dummy.matrix, this.partDummy.matrix);
        pool.setMatrixAt(idx, this.tmpMat);

        this.tmpCol.setHex(colHex);
        if (flashNorm > 0.55) this.tmpCol.lerp(this.flashHotCol, 0.88);
        else if (u.hitFlash > 0) this.tmpCol.lerp(this.flashCol, 0.72);
        else if (isFrozen) this.tmpCol.lerp(this.frostCol, 0.72);
        else if (isChilled) this.tmpCol.lerp(this.frostCol, 0.38);
        pool.setColorAt(idx, this.tmpCol);
      };

      const hipLocalY = isCav ? 10.5 : 7.0;
      setPartMatrix(this.torsoPool, tIdx, 0, hipLocalY, 0, 0, 0, torsoLean, 1, 1, 1, pal.armor);
      setPartMatrix(
        this.headPool,
        tIdx,
        -Math.sin(torsoLean) * 10.5,
        hipLocalY + 10.5 * Math.cos(torsoLean),
        0,
        0,
        0,
        torsoLean,
        1,
        1,
        1,
        u.team === 'ally' ? 0x94a3b8 : 0x475569
      );
      setPartMatrix(
        this.crestPool,
        tIdx,
        -Math.sin(torsoLean) * 13.5,
        hipLocalY + 13.5 * Math.cos(torsoLean),
        0,
        0,
        0,
        torsoLean,
        1,
        1,
        1,
        pal.crest
      );
      setPartMatrix(
        this.capePool,
        tIdx,
        0,
        hipLocalY,
        0,
        0,
        0,
        torsoLean - (isWalking ? 0.35 : 0.08),
        1,
        1,
        1,
        pal.cloth
      );
      tIdx += 1;

      if (lIdx + 1 < MAX_LEGS) {
        setPartMatrix(this.legPool, lIdx, 0, hipLocalY, -1.65, 0, 0, legSwing, 1, 1, 1, pal.cloth);
        setPartMatrix(this.legPool, lIdx + 1, 0, hipLocalY, 1.65, 0, 0, -legSwing, 1, 1, 1, pal.cloth);
        lIdx += 2;
      }

      if (u.soldierType === 'shield' && sShieldIdx < MAX_SOLDIERS) {
        const recoil = u.blockRecoil > 0 ? -1.8 : 0;
        setPartMatrix(this.shieldPool, sShieldIdx++, 4.2 + recoil, hipLocalY + 5.0, -2.5, 0, 0.15, torsoLean, 1, 1, 1, pal.armor);
        if (sSwordIdx < MAX_SOLDIERS) {
          const swAng = isStrike ? -1.1 : isWindup ? 0.8 : 0.15;
          setPartMatrix(this.swordPool, sSwordIdx++, 2.5, hipLocalY + 4.5, 3.4, 0, 0, swAng, 0.8, 0.8, 0.8, 0xb8c2cc);
        }
      } else if (u.soldierType === 'spear' && sSpearIdx < MAX_SOLDIERS) {
        const thrust = isStrike ? 6.5 : isWindup ? -2.8 : 0;
        setPartMatrix(this.spearPool, sSpearIdx++, 1.5 + thrust, hipLocalY + 5.2, 3.2, 0, 0, torsoLean * 0.5, 1, 1, 1, pal.trim);
      } else if (u.soldierType === 'sword' && sSwordIdx < MAX_SOLDIERS) {
        const swAng = isStrike ? -1.35 : isWindup ? 1.05 : 0.25;
        setPartMatrix(this.swordPool, sSwordIdx++, 2.8, hipLocalY + 5.0, 3.2, 0, 0, swAng, 1.15, 1.15, 1.15, 0xcbd5e1);
      } else if (u.soldierType === 'archer' && sBowIdx < MAX_SOLDIERS) {
        setPartMatrix(this.bowPool, sBowIdx++, 4.6, hipLocalY + 6.0, 0, 0, 0, torsoLean, 1, 1, 1, 0x78350f);
      } else if (isCav && cavIdx < MAX_CAV) {
        const horseCol = u.team === 'ally' ? 0xc2c8d1 : 0x2a272b;
        const p = u.walkPhase * 1.2;
        const tilt = isWalking ? Math.sin(p - 0.4) * 0.1 : 0;
        setPartMatrix(this.horseBodyPool, cavIdx, 0, 7.8, 0, 0, 0, tilt, 1, 1, 1, horseCol);
        setPartMatrix(this.horseHeadPool, cavIdx, 8.2, 12.2, 0, 0, 0, tilt, 1, 1, 1, horseCol);
        if (sSpearIdx < MAX_SOLDIERS) {
          const thrust = isStrike ? 5.5 : 0;
          setPartMatrix(this.spearPool, sSpearIdx++, 2.5 + thrust, hipLocalY + 4.8, 3.2, 0, 0, -0.1, 1, 1, 1, pal.trim);
        }
        cavIdx += 1;

        if (hLegIdx + 3 < MAX_HORSE_LEGS) {
          const g1 = isWalking ? Math.sin(p) * 0.65 : 0;
          const g2 = isWalking ? Math.sin(p + 0.55) * 0.65 : 0;
          setPartMatrix(this.horseLegPool, hLegIdx, 4.5, 7.4, 2.2, 0, 0, g1, 1, 1, 1, horseCol);
          setPartMatrix(this.horseLegPool, hLegIdx + 1, 4.5, 7.4, -2.2, 0, 0, g2, 1, 1, 1, horseCol);
          setPartMatrix(this.horseLegPool, hLegIdx + 2, -4.5, 7.4, 2.2, 0, 0, -g1, 1, 1, 1, horseCol);
          setPartMatrix(this.horseLegPool, hLegIdx + 3, -4.5, 7.4, -2.2, 0, 0, -g2, 1, 1, 1, horseCol);
          hLegIdx += 4;
        }
      }
    }

    const commitPool = (pool: THREE.InstancedMesh, count: number) => {
      pool.count = count;
      if (count > 0) {
        pool.instanceMatrix.needsUpdate = true;
        if (pool.instanceColor) pool.instanceColor.needsUpdate = true;
      }
    };
    commitPool(this.torsoPool, tIdx);
    commitPool(this.headPool, tIdx);
    commitPool(this.crestPool, tIdx);
    commitPool(this.capePool, tIdx);
    commitPool(this.legPool, lIdx);
    commitPool(this.shieldPool, sShieldIdx);
    commitPool(this.spearPool, sSpearIdx);
    commitPool(this.swordPool, sSwordIdx);
    commitPool(this.bowPool, sBowIdx);
    commitPool(this.horseBodyPool, cavIdx);
    commitPool(this.horseHeadPool, cavIdx);
    commitPool(this.horseLegPool, hLegIdx);
    commitPool(this.frozenIcePool, iceIdx);

    for (const [uid, hb] of this.heroBillboards) {
      if (!activeHeroIds.has(uid)) {
        hb.root.visible = false;
      }
    }
    for (const [uid, bw] of this.bossWarlords) {
      if (!activeBossIds.has(uid)) {
        bw.root.visible = false;
      }
    }
    for (const [uid, inst] of this.gltfInstances) {
      if (!activeGltfIds.has(uid)) {
        inst.root.visible = false;
      }
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    for (const inst of this.gltfInstances.values()) inst.dispose();
    this.gltfInstances.clear();
    this.unitVisuals.clear();
    this.bossWarlords.clear();
    this.gltfRegistry.dispose();
    this.heroBillboards.clear();
    this.spriteTexCache.clear();
    this.keyframeTexCache.clear();
  }
}
