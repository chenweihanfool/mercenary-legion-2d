import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type GltfAnimState = 'idle' | 'walk' | 'attack' | 'skill' | 'death';

interface ManifestEntry {
  url: string;
  runUrl?: string;
  height?: number;
  rotationOffsetY?: number;
}

interface ManifestFile {
  models?: Record<string, ManifestEntry>;
}

interface CachedGltfAsset {
  scene: THREE.Object3D;
  clips: Record<GltfAnimState, THREE.AnimationClip | null>;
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
  play: (state: GltfAnimState) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

function matchClip(clips: THREE.AnimationClip[], pattern: RegExp): THREE.AnimationClip | null {
  return clips.find((c) => pattern.test(c.name.toLowerCase())) ?? null;
}

export class ThreeGltfRegistry {
  private loader = new GLTFLoader();
  private assets = new Map<string, CachedGltfAsset>();
  private loadingStarted = false;

  init() {
    if (this.loadingStarted) return;
    this.loadingStarted = true;

    fetch('/assets/models/manifest.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ManifestFile | null) => {
        if (!data?.models) return;
        for (const [slotKey, entry] of Object.entries(data.models)) {
          if (!entry?.url) continue;
          this.loadSlot(slotKey, entry);
        }
      })
      .catch(() => {
        // Manifest optional when no external .glb overrides are installed
      });
  }

  private loadSlot(slotKey: string, entry: ManifestEntry) {
    Promise.all([
      this.loader.loadAsync(entry.url),
      entry.runUrl ? this.loader.loadAsync(entry.runUrl).catch(() => null) : Promise.resolve(null),
    ])
      .then(([gltf, runGltf]) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (m && 'envMapIntensity' in m) {
                const stdMat = m as THREE.MeshStandardMaterial;
                stdMat.envMapIntensity = Math.max(stdMat.envMapIntensity ?? 0.85, 0.85);
              }
            }
          }
        });

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const targetHeight = entry.height ?? 44;
        const scale = size.y > 0.001 ? targetHeight / size.y : 1;
        const yOffset = -box.min.y * scale;

        const clips = gltf.animations || [];
        const rawWalk = matchClip(clips, /walk|run|jog|march|gallop/) ?? clips[0] ?? null;
        const rawIdle = matchClip(clips, /idle|stand|breath/);
        const rawAttack = matchClip(clips, /attack|slash|thrust|shoot|swing|strike/);
        const rawSkill = matchClip(clips, /skill|cast|ult|jump|special/);
        const rawDeath = matchClip(clips, /death|die|fall/);
        const runClip = runGltf?.animations?.[0] ?? null;

        const idle = rawIdle ?? rawWalk;
        const walk = runClip ?? rawWalk ?? rawIdle;
        const attack = rawAttack ?? walk;
        const skill = rawSkill ?? attack;
        const death = rawDeath;

        this.assets.set(slotKey, {
          scene: root,
          clips: { idle, walk, attack, skill, death },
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
    cloned.scale.setScalar(asset.scale);
    cloned.position.y = asset.yOffset;
    cloned.rotation.y = asset.rotationOffsetY;

    const root = new THREE.Group();
    root.add(cloned);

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

    let currentState: GltfAnimState | null = null;
    const play = (next: GltfAnimState) => {
      if (currentState === next) return;
      const prevAct = currentState ? actions[currentState] : undefined;
      const nextAct = actions[next] ?? actions.idle;
      currentState = next;
      if (!nextAct) return;
      if (next === 'idle' && !asset.hasNativeIdle) {
        nextAct.timeScale = 0.22;
      } else if (next === 'attack' && !asset.hasNativeAttack) {
        nextAct.timeScale = 1.45;
      } else if (next === 'skill' && !asset.hasNativeSkill) {
        nextAct.timeScale = 1.65;
      } else {
        nextAct.timeScale = 1.0;
      }
      if (prevAct && prevAct !== nextAct) {
        prevAct.fadeOut(0.14);
      }
      nextAct.reset().fadeIn(0.14).play();
    };

    play('idle');

    return {
      root,
      modelRoot: cloned,
      mixer,
      hasNativeAttack: asset.hasNativeAttack,
      hasNativeSkill: asset.hasNativeSkill,
      hasNativeDeath: asset.hasNativeDeath,
      play,
      update: (dt: number) => mixer.update(dt),
      dispose: () => {
        mixer.stopAllAction();
      },
    };
  }
}
