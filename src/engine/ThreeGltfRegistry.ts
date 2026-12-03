import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type GltfAnimState = 'idle' | 'walk' | 'attack' | 'skill' | 'death';

export interface AttachmentSpec {
  url: string;
  bone: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}

export interface MountSpec {
  url: string;
  saddleBone?: string;
  riderScale?: number;
  seatSink?: number;
  riderOffset?: [number, number, number];
}

interface ManifestEntry {
  url: string;
  runUrl?: string;
  animPack?: string;
  animUrls?: string[];
  attachments?: AttachmentSpec[];
  mount?: MountSpec;
  height?: number;
  rotationOffsetY?: number;
}

interface ManifestFile {
  animPacks?: Record<string, string>;
  models?: Record<string, ManifestEntry>;
}

const toRelativeUrl = (url: string): string => url.replace(/^\/+/, '');

interface ResolvedAttachment {
  spec: AttachmentSpec;
  scene: THREE.Object3D;
}

interface AnimPackSource {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

interface CachedMountData {
  scene: THREE.Object3D;
  clips: Record<GltfAnimState, THREE.AnimationClip | null>;
  saddleBone: string;
  saddleRestWorldQ: THREE.Quaternion;
  saddleRestWorldS: THREE.Vector3;
  riderScaleInMount: number;
  riderLocalPosInSaddle: THREE.Vector3;
}

interface CachedGltfAsset {
  scene: THREE.Object3D;
  clips: Record<GltfAnimState, THREE.AnimationClip | null>;
  attachments: ResolvedAttachment[];
  mount: CachedMountData | null;
  hasNativeIdle: boolean;
  hasNativeAttack: boolean;
  hasNativeSkill: boolean;
  hasNativeDeath: boolean;
  scale: number;
  yOffset: number;
  rotationOffsetY: number;
}

export interface GltfModelInstance {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  hasNativeAttack: boolean;
  hasNativeSkill: boolean;
  hasNativeDeath: boolean;
  auraRing?: THREE.Mesh;
  telegraphRing?: THREE.Mesh;
  play: (state: GltfAnimState) => void;
  setMoveRate: (ratio: number) => void;
  setHitFlash: (
    flashIntensity: number | boolean,
    skillGlow?: boolean,
    accentColorHex?: number,
    freezeLevel?: 0 | 1 | 2
  ) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

function matchClip(clips: THREE.AnimationClip[], pattern: RegExp): THREE.AnimationClip | null {
  return clips.find((c) => pattern.test(c.name.toLowerCase())) ?? null;
}

function tuneAttachmentMaterial(mat: THREE.Material) {
  if ('envMapIntensity' in mat) {
    const stdMat = mat as THREE.MeshStandardMaterial;
    const minEnv = (stdMat.metalness ?? 0) >= 0.5 ? 1.85 : 0.95;
    stdMat.envMapIntensity = Math.max(stdMat.envMapIntensity ?? minEnv, minEnv);
  }
}

function indexNodesBySanitizedName(root: THREE.Object3D): Map<string, THREE.Object3D> {
  const map = new Map<string, THREE.Object3D>();
  root.traverse((obj) => {
    if (obj.name) {
      map.set(THREE.PropertyBinding.sanitizeNodeName(obj.name), obj);
    }
  });
  return map;
}

/**
 * Retarget a shared animPack clip from its source skeleton rest pose onto a target hero skeleton,
 * preserving child bone proportions (drops .scale & non-Hips .position tracks).
 */
function retargetClip(
  clip: THREE.AnimationClip,
  srcRoot: THREE.Object3D,
  dstRoot: THREE.Object3D,
): THREE.AnimationClip {
  srcRoot.updateMatrixWorld(true);
  dstRoot.updateMatrixWorld(true);

  const srcNodes = indexNodesBySanitizedName(srcRoot);
  const dstNodes = indexNodesBySanitizedName(dstRoot);
  const newTracks: THREE.KeyframeTrack[] = [];

  const srcWorldQ = new THREE.Quaternion();
  const srcParentWorldQ = new THREE.Quaternion();
  const dstWorldQ = new THREE.Quaternion();
  const dstParentWorldQ = new THREE.Quaternion();
  const qPre = new THREE.Quaternion();
  const qPost = new THREE.Quaternion();
  const qSrc = new THREE.Quaternion();
  const qDst = new THREE.Quaternion();
  const prevQ = new THREE.Quaternion();

  const srcHipWorldPos = new THREE.Vector3();
  const dstHipWorldPos = new THREE.Vector3();
  const srcParentWorldScale = new THREE.Vector3(1, 1, 1);
  const dstParentWorldScale = new THREE.Vector3(1, 1, 1);
  const invDstParentWorldQ = new THREE.Quaternion();
  const deltaVec = new THREE.Vector3();

  for (const track of clip.tracks) {
    const parsed = THREE.PropertyBinding.parseTrackName(track.name);
    const prop = parsed.propertyName;
    const nodeName = THREE.PropertyBinding.sanitizeNodeName(parsed.nodeName);

    if (prop === 'scale') continue;
    if (prop === 'position' && nodeName !== 'Hips') continue;

    const srcNode = srcNodes.get(nodeName);
    const dstNode = dstNodes.get(nodeName);
    if (!srcNode || !dstNode) {
      newTracks.push(track.clone());
      continue;
    }

    if (prop === 'quaternion' && track instanceof THREE.QuaternionKeyframeTrack) {
      srcNode.getWorldQuaternion(srcWorldQ);
      if (srcNode.parent) srcNode.parent.getWorldQuaternion(srcParentWorldQ);
      else srcParentWorldQ.identity();

      dstNode.getWorldQuaternion(dstWorldQ);
      if (dstNode.parent) dstNode.parent.getWorldQuaternion(dstParentWorldQ);
      else dstParentWorldQ.identity();

      qPre.copy(dstParentWorldQ).invert().multiply(srcParentWorldQ);
      qPost.copy(srcWorldQ).invert().multiply(dstWorldQ);

      const values = track.values;
      const outValues = new Float32Array(values.length);
      for (let i = 0; i < values.length; i += 4) {
        qSrc.set(values[i], values[i + 1], values[i + 2], values[i + 3]);
        qDst.copy(qPre).multiply(qSrc).multiply(qPost).normalize();
        if (i > 0 && qDst.dot(prevQ) < 0) {
          qDst.set(-qDst.x, -qDst.y, -qDst.z, -qDst.w);
        }
        prevQ.copy(qDst);
        outValues[i] = qDst.x;
        outValues[i + 1] = qDst.y;
        outValues[i + 2] = qDst.z;
        outValues[i + 3] = qDst.w;
      }
      newTracks.push(new THREE.QuaternionKeyframeTrack(track.name, track.times.slice(), outValues));
      continue;
    }

    if (prop === 'position' && nodeName === 'Hips' && track instanceof THREE.VectorKeyframeTrack) {
      srcNode.getWorldPosition(srcHipWorldPos);
      dstNode.getWorldPosition(dstHipWorldPos);
      const hipRatio =
        srcHipWorldPos.y > 0.05 && dstHipWorldPos.y > 0.05
          ? dstHipWorldPos.y / srcHipWorldPos.y
          : 1.0;

      if (srcNode.parent) {
        srcNode.parent.getWorldQuaternion(srcParentWorldQ);
        srcNode.parent.getWorldScale(srcParentWorldScale);
      } else {
        srcParentWorldQ.identity();
        srcParentWorldScale.set(1, 1, 1);
      }

      if (dstNode.parent) {
        dstNode.parent.getWorldQuaternion(dstParentWorldQ);
        dstNode.parent.getWorldScale(dstParentWorldScale);
      } else {
        dstParentWorldQ.identity();
        dstParentWorldScale.set(1, 1, 1);
      }
      invDstParentWorldQ.copy(dstParentWorldQ).invert();

      const values = track.values;
      const outValues = new Float32Array(values.length);
      for (let i = 0; i < values.length; i += 3) {
        deltaVec
          .set(
            values[i] - srcNode.position.x,
            values[i + 1] - srcNode.position.y,
            values[i + 2] - srcNode.position.z,
          )
          .multiply(srcParentWorldScale)
          .applyQuaternion(srcParentWorldQ)
          .multiplyScalar(hipRatio)
          .applyQuaternion(invDstParentWorldQ);

        outValues[i] =
          dstNode.position.x + (Math.abs(dstParentWorldScale.x) > 1e-6 ? deltaVec.x / dstParentWorldScale.x : deltaVec.x);
        outValues[i + 1] =
          dstNode.position.y + (Math.abs(dstParentWorldScale.y) > 1e-6 ? deltaVec.y / dstParentWorldScale.y : deltaVec.y);
        outValues[i + 2] =
          dstNode.position.z + (Math.abs(dstParentWorldScale.z) > 1e-6 ? deltaVec.z / dstParentWorldScale.z : deltaVec.z);
      }
      newTracks.push(new THREE.VectorKeyframeTrack(track.name, track.times.slice(), outValues));
      continue;
    }

    newTracks.push(track.clone());
  }

  return new THREE.AnimationClip(clip.name, clip.duration, newTracks, clip.blendMode);
}

export class ThreeGltfRegistry {
  private loader = new GLTFLoader();
  private dracoLoader = new DRACOLoader();
  private assets = new Map<string, CachedGltfAsset>();
  private animPackCache = new Map<string, Promise<AnimPackSource | null>>();
  private attachmentCache = new Map<string, Promise<THREE.Object3D | null>>();
  private loadingStarted = false;

  constructor() {
    this.dracoLoader.setDecoderPath('draco/');
    this.loader.setDRACOLoader(this.dracoLoader);
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  init() {
    if (this.loadingStarted) return;
    this.loadingStarted = true;

    fetch('assets/models/manifest.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ManifestFile | null) => {
        if (!data?.models) return;
        const animPacks = data.animPacks ?? {};
        for (const [slotKey, entry] of Object.entries(data.models)) {
          if (!entry?.url) continue;
          this.loadSlot(slotKey, entry, animPacks);
        }
      })
      .catch(() => {
        // Manifest optional when no external .glb overrides are installed
      });
  }

  private loadAnimPack(url: string): Promise<AnimPackSource | null> {
    const normalizedUrl = toRelativeUrl(url);
    const cached = this.animPackCache.get(normalizedUrl);
    if (cached) return cached;

    const promise = this.loader
      .loadAsync(normalizedUrl)
      .then((gltf) => ({ scene: gltf.scene, clips: gltf.animations || [] }))
      .catch(() => null);
    this.animPackCache.set(normalizedUrl, promise);
    return promise;
  }

  private loadAttachmentScene(url: string): Promise<THREE.Object3D | null> {
    const normalizedUrl = toRelativeUrl(url);
    const cached = this.attachmentCache.get(normalizedUrl);
    if (cached) return cached;

    const promise = this.loader
      .loadAsync(normalizedUrl)
      .then((gltf) => {
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (m) tuneAttachmentMaterial(m);
            }
          }
        });
        return gltf.scene;
      })
      .catch(() => null);
    this.attachmentCache.set(normalizedUrl, promise);
    return promise;
  }

  private loadSlot(slotKey: string, entry: ManifestEntry, animPacks: Record<string, string>) {
    const extraAnimUrls: string[] = [];
    if (entry.animPack && animPacks[entry.animPack]) {
      extraAnimUrls.push(animPacks[entry.animPack]);
    }
    if (entry.animUrls) {
      for (const u of entry.animUrls) {
        if (u && !extraAnimUrls.includes(u)) extraAnimUrls.push(u);
      }
    }

    const attachmentSpecs = entry.attachments ?? [];

    Promise.all([
      this.loader.loadAsync(toRelativeUrl(entry.url)),
      entry.runUrl ? this.loader.loadAsync(toRelativeUrl(entry.runUrl)).catch(() => null) : Promise.resolve(null),
      Promise.all(extraAnimUrls.map((u) => this.loadAnimPack(u))),
      Promise.all(attachmentSpecs.map((spec) => this.loadAttachmentScene(spec.url))),
      entry.mount?.url ? this.loader.loadAsync(toRelativeUrl(entry.mount.url)).catch(() => null) : Promise.resolve(null),
    ])
      .then(([gltf, runGltf, extraPacks, attachmentScenes, mountGltf]) => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (m && 'envMapIntensity' in m) {
                const stdMat = m as THREE.MeshStandardMaterial;
                stdMat.envMapIntensity = Math.max(stdMat.envMapIntensity ?? 0.95, 0.95);
              }
            }
          }
        });

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const targetHeight = entry.height ?? 44;
        let scale = size.y > 0.001 ? targetHeight / size.y : 1;
        let yOffset = -box.min.y * scale;

        // Retarget shared animPack clips from source skeleton rest pose onto target hero skeleton
        const retargetedExtraClips: THREE.AnimationClip[] = [];
        for (const pack of extraPacks) {
          if (!pack) continue;
          for (const clip of pack.clips) {
            retargetedExtraClips.push(retargetClip(clip, pack.scene, root));
          }
        }

        // Prioritize explicit animPack/animUrls clips ahead of base unarmed clips
        const allClips: THREE.AnimationClip[] = [
          ...retargetedExtraClips,
          ...(gltf.animations || []),
          ...(runGltf?.animations || []),
        ];

        const rawIdle = matchClip(allClips, /idle|stand|breath/);
        const rawWalk = matchClip(allClips, /walk|march/);
        const rawRun = matchClip(allClips, /run|sprint|jog|gallop/) ?? runGltf?.animations?.[0] ?? null;
        const rawAttack = matchClip(allClips, /attack|slash|thrust|shoot|swing|strike/);
        const rawSkill = matchClip(allClips, /skill|cast|ult|jump|special/);
        const rawDeath = matchClip(allClips, /death|die|fall/);

        const moveFallback = rawWalk ?? rawRun ?? allClips[0] ?? null;
        const idle = rawIdle ?? rawWalk ?? moveFallback;
        const walk = rawRun ?? rawWalk ?? moveFallback ?? rawIdle;
        const attack = rawAttack ?? walk;
        const skill = rawSkill ?? attack;
        const death = rawDeath;

        // Optional mounted warhorse rig + saddle seating computation
        let mountData: CachedMountData | null = null;
        if (entry.mount && mountGltf) {
          const mountRoot = mountGltf.scene;
          mountRoot.updateMatrixWorld(true);
          mountRoot.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const m of mats) {
                if (m && 'envMapIntensity' in m) {
                  const stdMat = m as THREE.MeshStandardMaterial;
                  const minEnv = (stdMat.metalness ?? 0) >= 0.45 ? 1.65 : 0.95;
                  stdMat.envMapIntensity = Math.max(stdMat.envMapIntensity ?? minEnv, minEnv);
                }
              }
            }
          });

          const mClips = mountGltf.animations || [];
          const mIdle = matchClip(mClips, /idle|stand|breath/) ?? mClips[0] ?? null;
          const mWalk = matchClip(mClips, /run|gallop|walk|march/) ?? mIdle;
          const mAttack = matchClip(mClips, /attack|charge|strike/) ?? mWalk;
          const mSkill = matchClip(mClips, /skill|rear|ult/) ?? mAttack;
          const mDeath = matchClip(mClips, /death|die|fall/);

          const saddleBoneName = entry.mount.saddleBone ?? 'Saddle';
          const saddleObj = mountRoot.getObjectByName(saddleBoneName);
          const saddlePos = new THREE.Vector3(0, 1.29, 0);
          const saddleRestWorldQ = new THREE.Quaternion();
          const saddleRestWorldS = new THREE.Vector3(1, 1, 1);
          if (saddleObj) {
            saddleObj.getWorldPosition(saddlePos);
            saddleObj.getWorldQuaternion(saddleRestWorldQ);
            saddleObj.getWorldScale(saddleRestWorldS);
          }

          // Sample animated rider Hips at Idle t=0 to seat pelvically into saddle
          let seatedHipsY = size.y * 0.4;
          if (idle) {
            const tmpRider = SkeletonUtils.clone(root);
            const tmpMixer = new THREE.AnimationMixer(tmpRider);
            const tmpAct = tmpMixer.clipAction(idle);
            tmpAct.play();
            tmpMixer.update(0.01);
            tmpRider.updateMatrixWorld(true);
            const hipsNode = tmpRider.getObjectByName('Hips');
            if (hipsNode) {
              const hp = new THREE.Vector3();
              hipsNode.getWorldPosition(hp);
              seatedHipsY = hp.y;
            }
            tmpMixer.stopAllAction();
          }

          const riderScaleInMount = entry.mount.riderScale ?? 1.0;
          const seatSink = entry.mount.seatSink ?? 0.04;
          const off = entry.mount.riderOffset ?? [0, 0, 0];
          const riderLocalPosInSaddle = new THREE.Vector3(
            off[0],
            -(seatedHipsY - seatSink) * riderScaleInMount + off[1],
            off[2],
          );

          const mountBox = new THREE.Box3().setFromObject(mountRoot);
          const compositeMaxY = Math.max(
            mountBox.max.y,
            saddlePos.y + off[1] + (box.max.y - seatedHipsY + seatSink) * riderScaleInMount,
          );
          const compositeHeight = Math.max(0.1, compositeMaxY - mountBox.min.y);
          scale = targetHeight / compositeHeight;
          yOffset = -mountBox.min.y * scale;

          mountData = {
            scene: mountRoot,
            clips: { idle: mIdle, walk: mWalk, attack: mAttack, skill: mSkill, death: mDeath },
            saddleBone: saddleBoneName,
            saddleRestWorldQ,
            saddleRestWorldS,
            riderScaleInMount,
            riderLocalPosInSaddle,
          };
        }

        const attachments: ResolvedAttachment[] = [];
        for (let i = 0; i < attachmentSpecs.length; i++) {
          const scene = attachmentScenes[i];
          if (scene) {
            attachments.push({ spec: attachmentSpecs[i], scene });
          }
        }

        this.assets.set(slotKey, {
          scene: root,
          clips: { idle, walk, attack, skill, death },
          attachments,
          mount: mountData,
          hasNativeIdle: rawIdle !== null,
          hasNativeAttack: rawAttack !== null,
          hasNativeSkill: rawSkill !== null,
          hasNativeDeath: rawDeath !== null,
          scale,
          yOffset,
          rotationOffsetY: entry.rotationOffsetY ?? Math.PI * 0.5,
        });
      })
      .catch(() => {
        // Ignore missing/invalid .glb so fallback renderer stays seamless
      });
  }

  hasModel(slotKey: string): boolean {
    return this.assets.has(slotKey);
  }

  getLoadedCount(): number {
    return this.assets.size;
  }

  instantiate(slotKey: string): GltfModelInstance | null {
    const asset = this.assets.get(slotKey);
    if (!asset) return null;

    const cloned = SkeletonUtils.clone(asset.scene);
    const clonedMaterials: THREE.Material[] = [];
    const emissiveMats: THREE.MeshStandardMaterial[] = [];

    const cloneObjMaterials = (targetObj: THREE.Object3D) => {
      targetObj.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (Array.isArray(mesh.material)) {
            const nextMats = mesh.material.map((m) => m.clone());
            mesh.material = nextMats;
            for (const nm of nextMats) {
              clonedMaterials.push(nm);
              if ((nm as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                emissiveMats.push(nm as THREE.MeshStandardMaterial);
              }
            }
          } else if (mesh.material) {
            const nextMat = mesh.material.clone();
            mesh.material = nextMat;
            clonedMaterials.push(nextMat);
            if ((nextMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              emissiveMats.push(nextMat as THREE.MeshStandardMaterial);
            }
          }
        }
      });
    };

    let mountClone: THREE.Object3D | null = null;
    if (asset.mount) {
      mountClone = SkeletonUtils.clone(asset.mount.scene);
      mountClone.scale.setScalar(asset.scale);
      mountClone.position.y = asset.yOffset;
      mountClone.rotation.y = asset.rotationOffsetY;
      cloneObjMaterials(mountClone);

      const saddleBone = mountClone.getObjectByName(asset.mount.saddleBone);
      const saddleSocket = new THREE.Group();
      saddleSocket.quaternion.copy(asset.mount.saddleRestWorldQ).invert();
      const sScale = Math.max(1e-5, asset.mount.saddleRestWorldS.x);
      saddleSocket.scale.setScalar(1 / sScale);

      cloned.scale.setScalar(asset.mount.riderScaleInMount);
      cloned.position.copy(asset.mount.riderLocalPosInSaddle);
      cloned.rotation.set(0, 0, 0);
      saddleSocket.add(cloned);

      if (saddleBone) {
        saddleBone.add(saddleSocket);
      } else {
        mountClone.add(saddleSocket);
      }
      mountClone.updateMatrixWorld(true);
    } else {
      cloned.scale.setScalar(asset.scale);
      cloned.position.y = asset.yOffset;
      cloned.rotation.y = asset.rotationOffsetY;
      cloned.updateMatrixWorld(true);
    }

    // Clone rider materials per instance so hitFlash never leaks across units while keeping textures shared
    cloneObjMaterials(cloned);

    // Attach weapons/shields to target bones with meter-scale compensation
    if (asset.attachments.length > 0) {
      const tmpScale = new THREE.Vector3();
      const riderWorldScale = new THREE.Vector3();
      cloned.getWorldScale(riderWorldScale);
      for (const { spec, scene } of asset.attachments) {
        const bone = cloned.getObjectByName(spec.bone);
        if (!bone) continue;
        bone.getWorldScale(tmpScale);
        const meterScale = tmpScale.x > 1e-5 ? riderWorldScale.x / tmpScale.x : 1;

        const socket = new THREE.Group();
        socket.scale.setScalar(meterScale);

        const weaponClone = scene.clone(true);
        weaponClone.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (Array.isArray(mesh.material)) {
              const nextMats = mesh.material.map((m) => m.clone());
              mesh.material = nextMats;
              for (const nm of nextMats) {
                clonedMaterials.push(nm);
                tuneAttachmentMaterial(nm);
              }
            } else if (mesh.material) {
              const nextMat = mesh.material.clone();
              mesh.material = nextMat;
              clonedMaterials.push(nextMat);
              tuneAttachmentMaterial(nextMat);
            }
          }
        });

        if (spec.position) {
          weaponClone.position.set(spec.position[0], spec.position[1], spec.position[2]);
        }
        if (spec.rotation) {
          weaponClone.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2]);
        }
        if (spec.scale !== undefined) {
          weaponClone.scale.setScalar(spec.scale);
        }

        socket.add(weaponClone);
        bone.add(socket);
      }
    }

    const root = new THREE.Group();
    root.add(mountClone ?? cloned);

    const mixer = new THREE.AnimationMixer(cloned);
    const actions: Partial<Record<GltfAnimState, THREE.AnimationAction>> = {};
    for (const key of ['idle', 'walk', 'attack', 'skill', 'death'] as GltfAnimState[]) {
      const clip = asset.clips[key];
      if (clip) {
        const act = mixer.clipAction(clip);
        if (key === 'death') {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        }
        actions[key] = act;
      }
    }

    const mountMixer = mountClone ? new THREE.AnimationMixer(mountClone) : null;
    const mountActions: Partial<Record<GltfAnimState, THREE.AnimationAction>> = {};
    if (mountMixer && asset.mount) {
      for (const key of ['idle', 'walk', 'attack', 'skill', 'death'] as GltfAnimState[]) {
        const clip = asset.mount.clips[key];
        if (clip) {
          const act = mountMixer.clipAction(clip);
          if (key === 'death') {
            act.setLoop(THREE.LoopOnce, 1);
            act.clampWhenFinished = true;
          }
          mountActions[key] = act;
        }
      }
    }

    let currentState: GltfAnimState | null = null;
    let moveRate = 1.0;
    let freezeSlowFactor = 1.0;

    const applyActionSpeeds = () => {
      if (!currentState) return;
      const act = actions[currentState] ?? actions.idle;
      const mountAct = mountActions[currentState] ?? mountActions.idle;
      if (act) {
        if (currentState === 'idle' && !asset.hasNativeIdle) {
          act.timeScale = 0.22 * freezeSlowFactor;
        } else if (currentState === 'walk') {
          act.timeScale = moveRate * freezeSlowFactor;
        } else if (currentState === 'attack' && !asset.hasNativeAttack) {
          act.timeScale = 1.38 * freezeSlowFactor;
        } else if (currentState === 'skill' && !asset.hasNativeSkill) {
          act.timeScale = 1.55 * freezeSlowFactor;
        } else {
          act.timeScale = 1.0 * freezeSlowFactor;
        }
      }
      if (mountAct) {
        const baseM =
          currentState === 'idle'
            ? 0.72
            : currentState === 'walk'
            ? moveRate
            : currentState === 'attack'
            ? 1.25
            : currentState === 'skill'
            ? 1.3
            : 1.0;
        mountAct.timeScale = baseM * freezeSlowFactor;
      }
    };

    const play = (next: GltfAnimState) => {
      if (currentState === next) return;
      const prevAct = currentState ? actions[currentState] : undefined;
      const nextAct = actions[next] ?? actions.idle;
      const prevMountAct = currentState ? mountActions[currentState] : undefined;
      const nextMountAct = mountActions[next] ?? mountActions.idle;
      currentState = next;
      const fadeSec = next === 'attack' || next === 'skill' || next === 'death' ? 0.08 : 0.16;

      applyActionSpeeds();
      if (nextAct) {
        if (prevAct && prevAct !== nextAct) {
          prevAct.fadeOut(fadeSec);
        }
        nextAct.reset().fadeIn(fadeSec).play();
      }

      if (nextMountAct) {
        if (prevMountAct && prevMountAct !== nextMountAct) {
          prevMountAct.fadeOut(fadeSec);
        }
        nextMountAct.reset().fadeIn(fadeSec).play();
      }
    };

    const setMoveRate = (ratio: number) => {
      const clamped = Math.max(0.45, Math.min(1.65, ratio));
      if (Math.abs(clamped - moveRate) > 0.05) {
        moveRate = clamped;
        if (currentState === 'walk') applyActionSpeeds();
      }
    };

    let lastFlashTier = -1;
    let lastAccentHex = -1;
    const setHitFlash = (
      flashIntensity: number | boolean,
      skillGlow = false,
      accentColorHex = 0xfbbf24,
      freezeLevel: 0 | 1 | 2 = 0
    ) => {
      const val = typeof flashIntensity === 'boolean' ? (flashIntensity ? 1 : 0) : flashIntensity;
      // 0: off, 1: crimson trailing hit flash, 2: white-gold crisp impact flash, 3: skill cast aura,
      // 4: chilled frost glaze, 5: solidly encased in ice
      const tier =
        val > 0.55
          ? 2
          : val > 0.01
          ? 1
          : freezeLevel === 2
          ? 5
          : freezeLevel === 1
          ? 4
          : skillGlow
          ? 3
          : 0;

      const nextFreezeSlow = freezeLevel === 2 ? 0.05 : freezeLevel === 1 ? 0.58 : 1.0;
      if (Math.abs(nextFreezeSlow - freezeSlowFactor) > 0.02) {
        freezeSlowFactor = nextFreezeSlow;
        applyActionSpeeds();
      }

      if (tier === lastFlashTier && (tier !== 3 || accentColorHex === lastAccentHex)) return;
      lastFlashTier = tier;
      lastAccentHex = accentColorHex;

      const hex =
        tier === 2
          ? 0xfff1c2
          : tier === 1
          ? 0xff3b3b
          : tier === 5
          ? 0x7dd3fc
          : tier === 4
          ? 0x38bdf8
          : tier === 3
          ? accentColorHex
          : 0x000000;
      const intensity =
        tier === 2 ? 1.15 : tier === 1 ? 0.62 : tier === 5 ? 0.78 : tier === 4 ? 0.3 : tier === 3 ? 0.48 : 0;

      for (const mat of emissiveMats) {
        mat.emissive.setHex(hex);
        mat.emissiveIntensity = intensity;
      }
    };

    play('idle');

    return {
      root,
      modelRoot: mountClone ?? cloned,
      mixer,
      hasNativeAttack: asset.hasNativeAttack,
      hasNativeSkill: asset.hasNativeSkill,
      hasNativeDeath: asset.hasNativeDeath,
      play,
      setMoveRate,
      setHitFlash,
      update: (dt: number) => {
        if (mountMixer) mountMixer.update(dt);
        mixer.update(dt);
      },
      dispose: () => {
        if (mountMixer) mountMixer.stopAllAction();
        mixer.stopAllAction();
        for (const mat of clonedMaterials) {
          mat.dispose();
        }
      },
    };
  }

  dispose() {
    this.dracoLoader.dispose();
    this.assets.clear();
    this.animPackCache.clear();
    this.attachmentCache.clear();
  }
}
