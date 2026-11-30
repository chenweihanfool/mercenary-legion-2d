import * as THREE from 'three';
import { BattleUnit } from './BattleTypes';

const MAX_SOLDIERS = 1200;
const MAX_LEGS = MAX_SOLDIERS * 2;
const MAX_CAV = 400;
const MAX_HORSE_LEGS = MAX_CAV * 4;

interface HeroRig3D {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  cape: THREE.Mesh;
  hair: THREE.Object3D | null;
  horse: {
    group: THREE.Group;
    fl: THREE.Group;
    fr: THREE.Group;
    bl: THREE.Group;
    br: THREE.Group;
  } | null;
  auraRing: THREE.Mesh;
  auraMat: THREE.MeshBasicMaterial;
  telegraphRing: THREE.Mesh | null;
  flashMats: { mat: THREE.MeshStandardMaterial; baseEmissive: number; baseIntensity: number }[];
}

function makePart(
  geo: THREE.BufferGeometry,
  color: number,
  opts: { roughness?: number; metalness?: number; emissive?: number; emissiveIntensity?: number } = {}
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.6,
    metalness: opts.metalness ?? 0.25,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function getSoldierPalette(u: BattleUnit): { armor: number; trim: number; cloth: number; crest: number } {
  if (u.team === 'ally') {
    switch (u.soldierType) {
      case 'shield':
        return { armor: 0x3b82f6, trim: 0xfbbf24, cloth: 0x1e3a8a, crest: 0x60a5fa };
      case 'spear':
        return { armor: 0xd97706, trim: 0xfef08a, cloth: 0x78350f, crest: 0xfbbf24 };
      case 'sword':
        return { armor: 0xe11d48, trim: 0xe2e8f0, cloth: 0x881337, crest: 0xfb7185 };
      case 'cavalry':
        return { armor: 0x9333ea, trim: 0xe2e8f0, cloth: 0x581c87, crest: 0xc084fc };
      default: // archer
        return { armor: 0x16a34a, trim: 0xd97706, cloth: 0x14532d, crest: 0x4ade80 };
    }
  }
  switch (u.soldierType) {
    case 'shield':
      return { armor: 0x334155, trim: 0xef4444, cloth: 0x0f172a, crest: 0xdc2626 };
    case 'spear':
      return { armor: 0x65a30d, trim: 0x78350f, cloth: 0x365314, crest: 0x84cc16 };
    case 'sword':
      return { armor: 0x991b1b, trim: 0x94a3b8, cloth: 0x450a0a, crest: 0xf43f5e };
    case 'cavalry':
      return { armor: 0x3f3f46, trim: 0xa855f7, cloth: 0x18181b, crest: 0xd946ef };
    default:
      return { armor: 0x581c87, trim: 0xf472b6, cloth: 0x2e1065, crest: 0xe879f9 };
  }
}

export class ThreeUnitSystem {
  readonly group = new THREE.Group();

  // InstancedMesh pools for soldiers (local +X = forward, +Y = up, +Z = right)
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

  private heroRigs = new Map<string, HeroRig3D>();
  private disposables: { dispose: () => void }[] = [];

  private dummy = new THREE.Object3D();
  private partDummy = new THREE.Object3D();
  private tmpMat = new THREE.Matrix4();
  private tmpCol = new THREE.Color();
  private flashCol = new THREE.Color(0xffcccc);

  constructor() {
    const stdMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.55,
        metalness: 0.25,
      });

    const metalMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.35,
        metalness: 0.65,
      });

    // Articulated geometries pivoted nicely so limbs NEVER separate from sockets
    const torsoGeo = new THREE.CylinderGeometry(3.4, 2.9, 9.5, 8);
    torsoGeo.translate(0, 4.75, 0);

    const headGeo = new THREE.SphereGeometry(2.65, 10, 8);

    const crestGeo = new THREE.ConeGeometry(1.3, 4.2, 6);
    crestGeo.rotateZ(-0.45);

    const legGeo = new THREE.CapsuleGeometry(1.15, 5.2, 4, 6);
    legGeo.translate(0, -3.4, 0); // Hip socket at origin!

    const capeGeo = new THREE.BoxGeometry(0.9, 8.5, 5.2);
    capeGeo.translate(-3.4, 4.2, 0);

    const shieldGeo = new THREE.BoxGeometry(1.1, 7.6, 5.4);

    const spearGeo = new THREE.CylinderGeometry(0.45, 0.55, 22, 6);
    spearGeo.rotateZ(-Math.PI / 2);
    spearGeo.translate(6, 0, 0);

    const swordGeo = new THREE.BoxGeometry(11.5, 1.3, 0.55);
    swordGeo.translate(5.5, 0, 0);

    const bowGeo = new THREE.TorusGeometry(4.6, 0.48, 6, 12, Math.PI * 1.05);
    bowGeo.rotateZ(-Math.PI * 0.52);

    const horseBodyGeo = new THREE.CapsuleGeometry(4.2, 9.5, 5, 8);
    horseBodyGeo.rotateZ(Math.PI / 2);

    const horseHeadGeo = new THREE.BoxGeometry(5.5, 4.2, 3.2);
    horseHeadGeo.rotateZ(0.45);

    const horseLegGeo = new THREE.CylinderGeometry(1.15, 0.85, 8.2, 6);
    horseLegGeo.translate(0, -4.1, 0);

    const mTorso = stdMat();
    const mHead = metalMat();
    const mCrest = stdMat();
    const mLeg = stdMat();
    const mCape = stdMat();
    const mShield = metalMat();
    const mSpear = metalMat();
    const mSword = metalMat();
    const mBow = stdMat();
    const mHorse = stdMat();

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
  }

  private createHeroRig(u: BattleUnit): HeroRig3D {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const flashMats: HeroRig3D['flashMats'] = [];
    const track = (m: THREE.Mesh) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      flashMats.push({
        mat,
        baseEmissive: mat.emissive.getHex(),
        baseIntensity: mat.emissiveIntensity,
      });
      this.disposables.push(m.geometry, mat);
      return m;
    };

    const hc = u.heroClass;
    const isBoss = Boolean(u.isBoss);
    const isAlly = u.team === 'ally';

    // Heroic 5.5-head color styling
    const skinCol = isBoss ? 0x94a3b8 : 0xfde2c8;
    let armorCol = 0xf43f5e;
    let trimCol = 0xfbbf24;
    let hairCol = 0x451a03;
    let capeCol = 0xbe123c;

    if (isBoss) {
      armorCol = 0x1e293b;
      trimCol = 0xef4444;
      hairCol = 0x0f172a;
      capeCol = 0x7f1d1d;
    } else if (hc === 'mage') {
      armorCol = 0xb91c1c;
      trimCol = 0xfbbf24;
      hairCol = 0xe2e8f0;
      capeCol = 0x991b1b;
    } else if (hc === 'ranger') {
      armorCol = 0x15803d;
      trimCol = 0x86efac;
      hairCol = 0xfde047;
      capeCol = 0x166534;
    } else if (hc === 'cavalry') {
      armorCol = 0x0284c7;
      trimCol = 0xe0f2fe;
      hairCol = 0xfef08a;
      capeCol = 0x1d4ed8;
    } else if (hc === 'healer') {
      armorCol = 0xf8fafc;
      trimCol = 0xfbbf24;
      hairCol = 0xfef08a;
      capeCol = 0xeab308;
    } else if (hc === 'assassin') {
      armorCol = 0x3b0764;
      trimCol = 0xc084fc;
      hairCol = 0x1e1b4b;
      capeCol = 0x581c87;
    } else if (hc === 'frost') {
      armorCol = 0x0891b2;
      trimCol = 0xe0f2fe;
      hairCol = 0xbae6fd;
      capeCol = 0x155e75;
    } else if (hc === 'samurai') {
      armorCol = 0x9f1239;
      trimCol = 0xfbbf24;
      hairCol = 0x111827;
      capeCol = 0xe11d48;
    } else if (hc === 'dancer') {
      armorCol = 0xd97706;
      trimCol = 0x10b981;
      hairCol = 0x7c2d12;
      capeCol = 0xef4444;
    } else if (hc === 'gunner') {
      armorCol = 0x1e3a8a;
      trimCol = 0xf59e0b;
      hairCol = 0xe2e8f0;
      capeCol = 0x0f172a;
    }

    const scaleBoost = isBoss ? 1.38 : 1.18;
    body.scale.setScalar(scaleBoost);

    // Optional Royal White Warhorse for Cavalry Hero
    let horse: HeroRig3D['horse'] = null;
    const riderBaseY = hc === 'cavalry' ? 12.5 : 8.5;

    if (hc === 'cavalry') {
      const hg = new THREE.Group();
      const hMatCol = isAlly ? 0xf8fafc : 0x27272a;
      const hBody = track(makePart(new THREE.CapsuleGeometry(4.5, 11, 6, 10), hMatCol, { roughness: 0.45 }));
      hBody.rotation.z = Math.PI / 2;
      hBody.position.set(0, 9.5, 0);
      hg.add(hBody);

      const hNeck = track(makePart(new THREE.CylinderGeometry(2.2, 3.2, 8.5, 8), hMatCol));
      hNeck.position.set(6.8, 13.5, 0);
      hNeck.rotation.z = -0.55;
      hg.add(hNeck);

      const hHead = track(makePart(new THREE.BoxGeometry(5.6, 3.5, 3.0), hMatCol));
      hHead.position.set(10.5, 16.5, 0);
      hHead.rotation.z = -0.35;
      hg.add(hHead);

      const barding = track(makePart(new THREE.BoxGeometry(10, 4.2, 8.8), armorCol, { metalness: 0.5 }));
      barding.position.set(0, 11.2, 0);
      hg.add(barding);

      const mkHLeg = (lx: number, lz: number) => {
        const lg = new THREE.Group();
        lg.position.set(lx, 8.2, lz);
        const mesh = track(makePart(new THREE.CylinderGeometry(1.15, 0.85, 8.4, 7), hMatCol));
        mesh.position.y = -4.2;
        lg.add(mesh);
        hg.add(lg);
        return lg;
      };
      horse = {
        group: hg,
        fl: mkHLeg(5.2, 2.5),
        fr: mkHLeg(5.2, -2.5),
        bl: mkHLeg(-5.2, 2.5),
        br: mkHLeg(-5.2, -2.5),
      };
      body.add(hg);
    }

    // Seamlessly socketed Legs (pivot at hip y = riderBaseY)
    const mkLeg = (zOff: number) => {
      const lg = new THREE.Group();
      lg.position.set(0, riderBaseY, zOff);
      const thigh = track(makePart(new THREE.CapsuleGeometry(1.35, 3.2, 4, 8), skinCol, { roughness: 0.65 }));
      thigh.position.y = -2.2;
      const boot = track(makePart(new THREE.CapsuleGeometry(1.45, 3.5, 4, 8), armorCol, { metalness: 0.45 }));
      boot.position.y = -5.8;
      lg.add(thigh, boot);
      body.add(lg);
      return lg;
    };
    const leftLeg = mkLeg(-2.0);
    const rightLeg = mkLeg(2.0);

    // Torso group pivoted at hip
    const torso = new THREE.Group();
    torso.position.set(0, riderBaseY, 0);
    body.add(torso);

    const waistSkirt = track(makePart(new THREE.CylinderGeometry(3.2, 4.8, 4.8, 10), armorCol, { metalness: 0.35 }));
    waistSkirt.position.y = 1.2;
    const chest = track(makePart(new THREE.CylinderGeometry(3.7, 3.1, 7.6, 10), armorCol, { metalness: 0.45 }));
    chest.position.y = 6.2;
    const trimRing = track(makePart(new THREE.TorusGeometry(3.3, 0.45, 6, 12), trimCol, { metalness: 0.75 }));
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 3.2;
    torso.add(waistSkirt, chest, trimRing);

    // Pauldrons
    for (const sz of [-4.2, 4.2]) {
      const pauldron = track(makePart(new THREE.SphereGeometry(2.1, 8, 8), trimCol, { metalness: 0.7 }));
      pauldron.position.set(0, 9.2, sz);
      torso.add(pauldron);
    }

    // Head + Crown/Hat + Flowing Hair
    const head = track(makePart(new THREE.SphereGeometry(2.9, 12, 10), skinCol, { roughness: 0.55 }));
    head.position.set(0.3, 12.8, 0);
    torso.add(head);

    let hair: THREE.Object3D | null = null;
    if (isBoss) {
      const helm = track(makePart(new THREE.SphereGeometry(3.2, 10, 8), 0x1e293b, { metalness: 0.8 }));
      helm.position.set(0.2, 13.2, 0);
      torso.add(helm);
      for (const hz of [-2.8, 2.8]) {
        const horn = track(makePart(new THREE.ConeGeometry(0.9, 4.5, 6), 0xef4444, { emissive: 0x991b1b, emissiveIntensity: 0.5 }));
        horn.position.set(0.5, 16.2, hz);
        horn.rotation.x = hz > 0 ? 0.5 : -0.5;
        torso.add(horn);
      }
    } else {
      const hairCap = track(makePart(new THREE.SphereGeometry(3.12, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), hairCol, { roughness: 0.45 }));
      hairCap.position.set(0, 13.0, 0);
      torso.add(hairCap);

      const pony = track(makePart(new THREE.ConeGeometry(2.2, 9.5, 8), hairCol, { roughness: 0.45 }));
      pony.position.set(-2.8, 10.5, 0);
      pony.rotation.z = -0.45;
      torso.add(pony);
      hair = pony;

      if (hc === 'gunner') {
        const cap = track(makePart(new THREE.CylinderGeometry(3.3, 2.9, 2.2, 10), 0x0f172a));
        cap.position.set(0.4, 15.6, 0);
        cap.rotation.z = -0.15;
        torso.add(cap);
      } else {
        const crown = track(makePart(new THREE.TorusGeometry(2.2, 0.35, 6, 12), trimCol, { metalness: 0.8 }));
        crown.rotation.x = Math.PI / 2;
        crown.position.set(0.2, 15.6, 0);
        torso.add(crown);
      }
    }

    // Flowing Cape
    const cape = track(makePart(new THREE.BoxGeometry(0.9, 10.5, 6.2), capeCol, { roughness: 0.75 }));
    cape.geometry.translate(0, -5.2, 0);
    cape.position.set(-3.4, 9.5, 0);
    cape.rotation.z = -0.22;
    torso.add(cape);

    // Arms & Signature 3D Weapons
    const leftArm = new THREE.Group();
    leftArm.position.set(0.5, 9.0, -4.0);
    const lArmMesh = track(makePart(new THREE.CapsuleGeometry(1.0, 4.4, 4, 6), armorCol));
    lArmMesh.position.y = -2.4;
    leftArm.add(lArmMesh);
    torso.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.5, 9.0, 4.0);
    const rArmMesh = track(makePart(new THREE.CapsuleGeometry(1.0, 4.4, 4, 6), armorCol));
    rArmMesh.position.y = -2.4;
    rightArm.add(rArmMesh);
    torso.add(rightArm);

    // Equip signature 3D weapon
    if (hc === 'vanguard') {
      const spear = track(makePart(new THREE.CylinderGeometry(0.42, 0.52, 23, 6), trimCol, { metalness: 0.8 }));
      spear.rotation.z = -Math.PI / 2;
      spear.position.set(6, -4.2, 0);
      rightArm.add(spear);

      const shield = track(makePart(new THREE.BoxGeometry(1.4, 9.5, 7.2), armorCol, { metalness: 0.4 }));
      shield.position.set(3.2, -2.5, -1.2);
      leftArm.add(shield);
    } else if (hc === 'mage' || hc === 'healer') {
      const staff = track(makePart(new THREE.CylinderGeometry(0.45, 0.45, 19, 6), trimCol, { metalness: 0.7 }));
      staff.position.set(2.5, -1.0, 0);
      const orbCol = hc === 'mage' ? 0xf97316 : 0xfde047;
      const orb = track(makePart(new THREE.OctahedronGeometry(2.1, 0), orbCol, { emissive: orbCol, emissiveIntensity: 1.5 }));
      orb.position.set(2.5, 8.8, 0);
      rightArm.add(staff, orb);
    } else if (hc === 'ranger') {
      const bow = track(makePart(new THREE.TorusGeometry(6.2, 0.5, 6, 14, Math.PI * 1.1), trimCol));
      bow.rotation.z = -Math.PI * 0.55;
      bow.position.set(4.5, -2.5, 0);
      leftArm.add(bow);
    } else if (hc === 'cavalry') {
      const lance = track(makePart(new THREE.ConeGeometry(1.2, 28, 8), 0x7dd3fc, { emissive: 0x0284c7, emissiveIntensity: 0.45, metalness: 0.75 }));
      lance.rotation.z = -Math.PI / 2;
      lance.position.set(10, -4.0, 0);
      rightArm.add(lance);
    } else if (hc === 'samurai' || hc === 'frost' || isBoss) {
      const len = isBoss ? 22 : hc === 'frost' ? 19 : 16;
      const bladeCol = hc === 'frost' ? 0x67e8f9 : isBoss ? 0xef4444 : 0xf8fafc;
      const blade = track(
        makePart(new THREE.BoxGeometry(len, 1.5, 0.65), bladeCol, {
          metalness: 0.85,
          roughness: 0.2,
          emissive: hc === 'frost' ? 0x06b6d4 : isBoss ? 0x991b1b : 0x000000,
          emissiveIntensity: 0.6,
        })
      );
      blade.position.set(len * 0.45, -4.5, 0);
      rightArm.add(blade);
    } else if (hc === 'assassin') {
      for (const arm of [leftArm, rightArm]) {
        const dagger = track(makePart(new THREE.BoxGeometry(8.5, 1.0, 0.5), 0xc084fc, { emissive: 0xa855f7, emissiveIntensity: 0.85 }));
        dagger.position.set(3.8, -4.5, 0);
        arm.add(dagger);
      }
    } else if (hc === 'dancer') {
      for (const arm of [leftArm, rightArm]) {
        const chakram = track(makePart(new THREE.TorusGeometry(3.4, 0.55, 6, 16), 0xfbbf24, { emissive: 0xf59e0b, emissiveIntensity: 0.5, metalness: 0.85 }));
        chakram.position.set(3.2, -4.8, 0);
        arm.add(chakram);
      }
    } else if (hc === 'gunner') {
      const cannon = track(makePart(new THREE.CylinderGeometry(1.1, 1.5, 18, 8), 0xd97706, { metalness: 0.8 }));
      cannon.rotation.z = -Math.PI / 2;
      cannon.position.set(6.5, -3.8, 0);
      const core = track(makePart(new THREE.BoxGeometry(4.5, 2.2, 2.2), 0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 1.4 }));
      core.position.set(4.5, -3.5, 0);
      rightArm.add(cannon, core);
    }

    // Ground Hero / Boss Aura Ring
    const auraCol = isBoss ? 0xef4444 : new THREE.Color(u.color).getHex();
    const auraGeo = new THREE.RingGeometry(11, 14.5, 32);
    const auraMat = new THREE.MeshBasicMaterial({
      color: auraCol,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    });
    const auraRing = new THREE.Mesh(auraGeo, auraMat);
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.8;
    root.add(auraRing);
    this.disposables.push(auraGeo, auraMat);

    let telegraphRing: THREE.Mesh | null = null;
    if (isBoss) {
      const tGeo = new THREE.RingGeometry(142, 150, 48);
      const tMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      });
      telegraphRing = new THREE.Mesh(tGeo, tMat);
      telegraphRing.rotation.x = -Math.PI / 2;
      telegraphRing.position.y = 1.2;
      telegraphRing.visible = false;
      root.add(telegraphRing);
      this.disposables.push(tGeo, tMat);
    }

    this.group.add(root);
    return {
      root,
      body,
      torso,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      cape,
      hair,
      horse,
      auraRing,
      auraMat,
      telegraphRing,
      flashMats,
    };
  }

  update(
    units: BattleUnit[],
    elapsedSec: number,
    heightFn: (x: number, z: number) => number,
    largeBattle: boolean
  ) {
    let tIdx = 0;
    let lIdx = 0;
    let sShieldIdx = 0;
    let sSpearIdx = 0;
    let sSwordIdx = 0;
    let sBowIdx = 0;
    let cavIdx = 0;
    let hLegIdx = 0;

    const unitScale = largeBattle ? 0.74 : 0.96;
    const activeHeroIds = new Set<string>();

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.hp <= 0 && u.deathTimer <= 0) continue;

      const groundY = heightFn(u.x, u.y);
      const isDying = u.hp <= 0 && u.deathTimer > 0;
      const deathProg = isDying ? 1 - u.deathTimer / 0.5 : 0;
      const isStunned = u.stunTimer > 0 || u.z > 4;
      const isWalking = !isDying && !isStunned && u.animState === 'walk' && u.attackAnim <= 0;
      const isAttacking = !isDying && u.attackAnim > 0;
      const isWindup = isAttacking && u.attackAnim > 0.2;
      const isStrike = isAttacking && u.attackAnim <= 0.2;
      const yaw = -u.facingAngle;

      if (u.isHero || u.isBoss) {
        activeHeroIds.add(u.uid);
        let rig = this.heroRigs.get(u.uid);
        if (!rig) {
          rig = this.createHeroRig(u);
          this.heroRigs.set(u.uid, rig);
        }
        rig.root.visible = true;
        rig.root.position.set(u.x, groundY + u.z, u.y);

        // Face 360° smoothly toward movement/target
        rig.body.rotation.y = yaw;
        rig.body.position.y = 0;

        if (isDying) {
          rig.body.rotation.z = deathProg * 1.48;
          rig.body.position.y = -deathProg * 4;
        } else if (u.z > 3) {
          rig.body.rotation.z = -Math.min(0.65, u.z * 0.008);
        } else {
          rig.body.rotation.z = 0;
        }

        // Articulated limb animation (0 leg detachment!)
        let legSwing = 0;
        let torsoLean = 0;
        let rArmSwing = 0;
        let lArmSwing = 0;
        let bob = 0;

        if (u.skillAnimTimer > 0 && !isDying) {
          const prog = 1 - u.skillAnimTimer / 0.95;
          bob = Math.sin(prog * Math.PI) * 14;
          rig.body.rotation.y = yaw + prog * Math.PI * 2;
          rArmSwing = 1.35;
          lArmSwing = 1.1;
          torsoLean = -0.18;
        } else if (isStrike) {
          const st = Math.sin((u.attackAnim / 0.2) * Math.PI);
          rArmSwing = 1.3 * st;
          lArmSwing = 0.55 * st;
          torsoLean = -0.25 * st;
          legSwing = 0.35 * st;
        } else if (isWindup) {
          rArmSwing = -0.75;
          torsoLean = 0.2;
        } else if (isWalking) {
          const s = Math.sin(u.walkPhase * 1.15);
          legSwing = s * 0.58;
          rArmSwing = -s * 0.45;
          lArmSwing = s * 0.45;
          bob = Math.abs(s) * 1.6;
          torsoLean = -0.14;
        } else if (!isDying) {
          bob = Math.sin(u.animTime * 3.2) * 0.45;
          rArmSwing = 0.15 + Math.sin(u.animTime * 2.5) * 0.06;
        }

        rig.body.position.y += bob;
        rig.torso.rotation.z = torsoLean;
        rig.leftLeg.rotation.z = legSwing;
        rig.rightLeg.rotation.z = -legSwing;
        rig.rightArm.rotation.z = rArmSwing;
        rig.leftArm.rotation.z = lArmSwing;
        rig.cape.rotation.z = -0.22 - (isWalking ? 0.38 : 0.06) + Math.sin(elapsedSec * 6 + u.x) * 0.08;
        if (rig.hair) {
          rig.hair.rotation.z = -0.45 - (isWalking ? 0.32 : 0.05);
        }

        if (rig.horse) {
          const p = u.walkPhase * 1.25;
          const gallop = isWalking ? Math.sin(p) * 0.65 : 0;
          rig.horse.fl.rotation.z = gallop;
          rig.horse.fr.rotation.z = Math.sin(p + 0.5) * (isWalking ? 0.65 : 0);
          rig.horse.bl.rotation.z = -gallop;
          rig.horse.br.rotation.z = -Math.sin(p + 0.5) * (isWalking ? 0.65 : 0);
          rig.horse.group.rotation.z = isWalking ? Math.sin(p - 0.4) * 0.1 : 0;
        }

        // Hit flash emissive highlight
        const flashing = u.hitFlash > 0;
        for (const fm of rig.flashMats) {
          if (flashing) {
            fm.mat.emissive.setHex(0xff5555);
            fm.mat.emissiveIntensity = 0.9;
          } else {
            fm.mat.emissive.setHex(fm.baseEmissive);
            fm.mat.emissiveIntensity = fm.baseIntensity;
          }
        }

        // Hero Aura pulse
        const auraScale = 1 + Math.sin(elapsedSec * 4.5 + i) * 0.09;
        rig.auraRing.scale.setScalar(auraScale);
        rig.auraRing.visible = !isDying && u.z < 5;
        if (rig.telegraphRing) {
          rig.telegraphRing.visible = Boolean(u.bossSkillPending && !isDying);
          if (rig.telegraphRing.visible) {
            const p = 1 - Math.max(0, u.bossTelegraphTimer) / 1.0;
            rig.telegraphRing.scale.setScalar(0.35 + 0.65 * p);
          }
        }
        continue;
      }

      // GPU-Instanced Soldier Assembly
      if (tIdx >= MAX_SOLDIERS) continue;

      const pal = getSoldierPalette(u);
      const isCav = u.soldierType === 'cavalry';
      const s = unitScale;
      const riderY = isCav ? 10.5 * s : 7.0 * s;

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
      const fallRot = isDying ? deathProg * 1.48 : u.z > 3 ? -Math.min(0.6, u.z * 0.008) : 0;

      // Helper to compose local part transform around unit root (u.x, baseY, u.y) facing yaw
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
        this.dummy.position.set(u.x, baseY, u.y);
        this.dummy.rotation.set(0, yaw, fallRot);
        this.dummy.scale.setScalar(s);
        this.dummy.updateMatrix();

        this.partDummy.position.set(lx, ly, lz);
        this.partDummy.rotation.set(rx, ry, rz);
        this.partDummy.scale.set(sx, sy, sz);
        this.partDummy.updateMatrix();

        this.tmpMat.multiplyMatrices(this.dummy.matrix, this.partDummy.matrix);
        pool.setMatrixAt(idx, this.tmpMat);

        this.tmpCol.setHex(colHex);
        if (u.hitFlash > 0) this.tmpCol.lerp(this.flashCol, 0.75);
        pool.setColorAt(idx, this.tmpCol);
      };

      const hipLocalY = isCav ? 10.5 : 7.0;
      // Torso, Head, Helmet Crest, Cape
      setPartMatrix(this.torsoPool, tIdx, 0, hipLocalY, 0, 0, 0, torsoLean, 1, 1, 1, pal.armor);
      setPartMatrix(this.headPool, tIdx, -Math.sin(torsoLean) * 10.5, hipLocalY + 10.5 * Math.cos(torsoLean), 0, 0, 0, torsoLean, 1, 1, 1, 0x94a3b8);
      setPartMatrix(this.crestPool, tIdx, -Math.sin(torsoLean) * 13.5, hipLocalY + 13.5 * Math.cos(torsoLean), 0, 0, 0, torsoLean, 1, 1, 1, pal.crest);
      setPartMatrix(this.capePool, tIdx, 0, hipLocalY, 0, 0, 0, torsoLean - (isWalking ? 0.35 : 0.08), 1, 1, 1, pal.cloth);
      tIdx += 1;

      // 2 Articulated Legs cleanly socketed at hipLocalY
      if (lIdx + 1 < MAX_LEGS) {
        setPartMatrix(this.legPool, lIdx, 0, hipLocalY, -1.65, 0, 0, legSwing, 1, 1, 1, pal.cloth);
        setPartMatrix(this.legPool, lIdx + 1, 0, hipLocalY, 1.65, 0, 0, -legSwing, 1, 1, 1, pal.cloth);
        lIdx += 2;
      }

      // Class Weapons & Shields
      if (u.soldierType === 'shield' && sShieldIdx < MAX_SOLDIERS) {
        const recoil = u.blockRecoil > 0 ? -1.8 : 0;
        setPartMatrix(this.shieldPool, sShieldIdx++, 4.2 + recoil, hipLocalY + 5.0, -2.5, 0, 0.15, torsoLean, 1, 1, 1, pal.armor);
        if (sSwordIdx < MAX_SOLDIERS) {
          const swAng = isStrike ? -1.1 : isWindup ? 0.8 : 0.15;
          setPartMatrix(this.swordPool, sSwordIdx++, 2.5, hipLocalY + 4.5, 3.4, 0, 0, swAng, 0.8, 0.8, 0.8, 0xe2e8f0);
        }
      } else if (u.soldierType === 'spear' && sSpearIdx < MAX_SOLDIERS) {
        const thrust = isStrike ? 6.5 : isWindup ? -2.8 : 0;
        setPartMatrix(this.spearPool, sSpearIdx++, 1.5 + thrust, hipLocalY + 5.2, 3.2, 0, 0, torsoLean * 0.5, 1, 1, 1, pal.trim);
      } else if (u.soldierType === 'sword' && sSwordIdx < MAX_SOLDIERS) {
        const swAng = isStrike ? -1.35 : isWindup ? 1.05 : 0.25;
        setPartMatrix(this.swordPool, sSwordIdx++, 2.8, hipLocalY + 5.0, 3.2, 0, 0, swAng, 1.15, 1.15, 1.15, 0xf8fafc);
      } else if (u.soldierType === 'archer' && sBowIdx < MAX_SOLDIERS) {
        setPartMatrix(this.bowPool, sBowIdx++, 4.6, hipLocalY + 6.0, 0, 0, 0, torsoLean, 1, 1, 1, 0xb45309);
      } else if (isCav && cavIdx < MAX_CAV) {
        const horseCol = u.team === 'ally' ? 0xe2e8f0 : 0x27272a;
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
      void riderY;
    }

    // Commit exact counts & update flags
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

    // Hide dead heroes whose deathTimer finished
    for (const [uid, rig] of this.heroRigs) {
      if (!activeHeroIds.has(uid)) {
        rig.root.visible = false;
      }
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    this.heroRigs.clear();
  }
}
