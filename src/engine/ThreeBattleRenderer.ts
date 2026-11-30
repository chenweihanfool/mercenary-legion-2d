import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SquadOrderStance, WaypointAction } from '../types/game';
import { RenderContextState, getRadarRect } from './BattleRenderer';
import { CampVisual3D, buildCamp3D, updateCampVisual3D } from './ThreeCampBuilder';
import { buildArenaEnvMap } from './ThreePbrTextures';
import { ThreeTerrainResult, buildThreeTerrain, getTerrainHeight } from './ThreeTerrainBuilder';
import { ThreeUnitSystem } from './ThreeUnitSystem';

export type CameraAngleMode = 'tactical' | 'cinematic';
export type VisualMoodMode = 'diablo' | 'classic';
export type RenderBackendType = '暗黑 HD-2D';

const DiabloGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uStrength: { value: 1.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Dark-gothic split-tone: cool slate shadows + warm torchlight highlights
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 coolShadow = vec3(0.06, 0.08, 0.14);
      vec3 warmHigh = vec3(1.06, 0.96, 0.84);
      vec3 graded = mix(col + coolShadow * (1.0 - lum) * 0.42, col * warmHigh, smoothstep(0.35, 0.9, lum));
      graded = (graded - 0.5) * 1.11 + 0.5;

      // Radial gothic vignette
      vec2 uvCentered = vUv - 0.5;
      float dist = length(uvCentered) * 1.414;
      float vig = 1.0 - smoothstep(0.45, 1.08, dist) * 0.48;
      graded *= vig;

      // Subtle filmic grain
      float noise = fract(sin(dot(vUv * (uTime + 13.7), vec2(12.9898, 78.233))) * 43758.5453);
      graded += (noise - 0.5) * 0.016;

      vec3 finalCol = clamp(mix(col, graded, uStrength), 0.0, 1.0);
      gl_FragColor = vec4(finalCol, texel.a);
    }
  `,
};

const STANCE_LABELS: Record<SquadOrderStance, string> = {
  assault: '全速突擊',
  hold: '鐵壁固守',
  flank: '側翼包抄',
  volley: '齊射壓制',
};

const WAYPOINT_COLORS: Record<WaypointAction, string> = {
  assault: '#facc15',
  feint: '#f97316',
  flank: '#c084fc',
  hold: '#38bdf8',
};

const WAYPOINT_SHORT: Record<WaypointAction, string> = {
  assault: '攻',
  feint: '佯',
  flank: '圍',
  hold: '守',
};

const SQUAD_COLORS = ['#38bdf8', '#fbbf24', '#34d399'];

export class ThreeBattleRenderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private hudCanvas: HTMLCanvasElement | null = null;
  private hudCtx: CanvasRenderingContext2D | null = null;
  private destroyed = false;
  private initialized = false;
  private viewWidth = 1080;
  private viewHeight = 600;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private clashLight: THREE.PointLight;
  private fxLight: THREE.PointLight;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;

  private moodMode: VisualMoodMode = 'diablo';
  private lastElapsedSec = 0;

  private terrainKey = '';
  private terrainSeed = 1337;
  private worldWidth = 1800;
  private worldHeight = 1040;
  private theme: 'plains' | 'ruins' | 'volcano' = 'plains';
  private terrainResult: ThreeTerrainResult | null = null;
  private envMap: THREE.Texture | null = null;
  private campGroup = new THREE.Group();
  private campVisuals: CampVisual3D[] = [];

  private unitSystem = new ThreeUnitSystem();

  // Instanced VFX pools
  private arrowPool: THREE.InstancedMesh;
  private orbPool: THREE.InstancedMesh;
  private groundArrowPool: THREE.InstancedMesh;
  private particlePool: THREE.InstancedMesh;
  private decalPool: THREE.InstancedMesh;
  private slashPool: THREE.InstancedMesh;
  private ringPool: THREE.InstancedMesh;
  private meteorPool: THREE.InstancedMesh;
  private planningGroup = new THREE.Group();
  private allyZoneMesh: THREE.Mesh;
  private enemyZoneMesh: THREE.Mesh;
  private planningLines: THREE.Line[] = [];

  private angleMode: CameraAngleMode = 'tactical';
  private currentPitch = (48 * Math.PI) / 180;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private rayHit = new THREE.Vector3();
  private ndcVec = new THREE.Vector2();
  private projVec = new THREE.Vector3();

  private dummy = new THREE.Object3D();
  private tmpCol = new THREE.Color();
  private upAxis = new THREE.Vector3(0, 1, 0);
  private dirVec = new THREE.Vector3();
  private disposables: { dispose: () => void }[] = [];

  constructor() {
    this.camera = new THREE.PerspectiveCamera(38, 1080 / 600, 10, 6800);

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f2e1e, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 60;
    this.sunLight.shadow.camera.far = 2400;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
    this.rimLight.position.set(-400, 300, -500);
    this.scene.add(this.rimLight);

    this.clashLight = new THREE.PointLight(0xfb923c, 0, 260, 1.5);
    this.fxLight = new THREE.PointLight(0xf97316, 0, 320, 1.4);
    this.scene.add(this.clashLight, this.fxLight);

    this.scene.add(this.campGroup, this.unitSystem.group, this.planningGroup);

    // VFX Instanced Pools
    const mkPool = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      cap: number,
      castShadow = false
    ) => {
      const im = new THREE.InstancedMesh(geo, mat, cap);
      im.frustumCulled = false;
      im.count = 0;
      im.castShadow = castShadow;
      this.scene.add(im);
      this.disposables.push(geo, mat);
      return im;
    };

    const arrowGeo = new THREE.CylinderGeometry(0.45, 0.45, 16, 5);
    this.arrowPool = mkPool(
      arrowGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      500
    );

    const orbGeo = new THREE.SphereGeometry(3.8, 8, 8);
    this.orbPool = mkPool(
      orbGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      220
    );

    const gArrowGeo = new THREE.CylinderGeometry(0.4, 0.4, 15, 4);
    gArrowGeo.translate(0, 7.5, 0);
    this.groundArrowPool = mkPool(
      gArrowGeo,
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }),
      380,
      true
    );

    const ptGeo = new THREE.SphereGeometry(2.2, 6, 6);
    this.particlePool = mkPool(
      ptGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
      450
    );

    const decalGeo = new THREE.CylinderGeometry(10, 10, 0.6, 12);
    this.decalPool = mkPool(
      decalGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 }),
      260
    );

    const slashGeo = new THREE.TorusGeometry(24, 2.2, 5, 16, Math.PI * 0.85);
    slashGeo.rotateX(Math.PI / 2);
    this.slashPool = mkPool(
      slashGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
      90
    );

    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringPool = mkPool(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
      60
    );

    const meteorGeo = new THREE.SphereGeometry(12, 10, 10);
    this.meteorPool = mkPool(
      meteorGeo,
      new THREE.MeshBasicMaterial({ color: 0xf97316 }),
      30
    );

    // Planning Zone Planes
    const zoneGeo = new THREE.PlaneGeometry(1, 1);
    zoneGeo.rotateX(-Math.PI / 2);
    const allyZoneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    const enemyZoneMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
    });
    this.allyZoneMesh = new THREE.Mesh(zoneGeo, allyZoneMat);
    this.enemyZoneMesh = new THREE.Mesh(zoneGeo, enemyZoneMat);
    this.planningGroup.add(this.allyZoneMesh, this.enemyZoneMesh);
    this.disposables.push(zoneGeo, allyZoneMat, enemyZoneMat);
  }

  async init(
    hostElement: HTMLElement,
    viewWidth: number,
    viewHeight: number
  ): Promise<RenderBackendType> {
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
    this.camera.aspect = viewWidth / viewHeight;
    this.camera.updateProjectionMatrix();

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(viewWidth, viewHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;

    if (this.destroyed) {
      renderer.dispose();
      return '暗黑 HD-2D';
    }

    this.renderer = renderer;
    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    composer.setSize(viewWidth, viewHeight);
    composer.addPass(new RenderPass(this.scene, this.camera));

    const bloomPass = new UnrealBloomPass(new THREE.Vector2(viewWidth, viewHeight), 0.42, 0.55, 0.8);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    const gradePass = new ShaderPass(DiabloGradeShader);
    composer.addPass(gradePass);

    this.composer = composer;
    this.bloomPass = bloomPass;
    this.gradePass = gradePass;

    const glCanvas = renderer.domElement;
    glCanvas.className = 'battle-canvas';
    glCanvas.style.width = '';
    glCanvas.style.height = '';

    const hudCanvas = document.createElement('canvas');
    hudCanvas.width = viewWidth;
    hudCanvas.height = viewHeight;
    hudCanvas.className = 'battle-canvas';
    hudCanvas.style.position = 'absolute';
    hudCanvas.style.inset = '0';
    hudCanvas.style.pointerEvents = 'none';
    this.hudCanvas = hudCanvas;
    this.hudCtx = hudCanvas.getContext('2d');

    hostElement.insertBefore(hudCanvas, hostElement.firstChild);
    hostElement.insertBefore(glCanvas, hudCanvas);

    this.initialized = true;
    return '暗黑 HD-2D';
  }

  setVisualMoodMode(mode: VisualMoodMode) {
    if (this.moodMode === mode) return;
    this.moodMode = mode;
    this.applyMoodSettings();
  }

  getVisualMoodMode(): VisualMoodMode {
    return this.moodMode;
  }

  private applyMoodSettings() {
    const isDiablo = this.moodMode === 'diablo';

    if (isDiablo) {
      if (this.theme === 'plains') {
        this.scene.background = new THREE.Color(0x090e17);
        this.scene.fog = new THREE.FogExp2(0x0b121c, 0.00044);
        this.hemiLight.color.setHex(0x64748b);
        this.hemiLight.groundColor.setHex(0x18181b);
        this.hemiLight.intensity = 0.38;
        this.sunLight.color.setHex(0xfdba74);
        this.sunLight.intensity = 2.1;
        this.rimLight.color.setHex(0x60a5fa);
        this.rimLight.intensity = 1.05;
      } else if (this.theme === 'ruins') {
        this.scene.background = new THREE.Color(0x050914);
        this.scene.fog = new THREE.FogExp2(0x081020, 0.0005);
        this.hemiLight.color.setHex(0x475569);
        this.hemiLight.groundColor.setHex(0x090d16);
        this.hemiLight.intensity = 0.34;
        this.sunLight.color.setHex(0xbae6fd);
        this.sunLight.intensity = 2.0;
        this.rimLight.color.setHex(0x38bdf8);
        this.rimLight.intensity = 1.15;
      } else {
        this.scene.background = new THREE.Color(0x100504);
        this.scene.fog = new THREE.FogExp2(0x180705, 0.00048);
        this.hemiLight.color.setHex(0x9a3412);
        this.hemiLight.groundColor.setHex(0x140806);
        this.hemiLight.intensity = 0.4;
        this.sunLight.color.setHex(0xfb923c);
        this.sunLight.intensity = 2.25;
        this.rimLight.color.setHex(0xf97316);
        this.rimLight.intensity = 1.1;
      }
      if (this.terrainResult) {
        this.terrainResult.terrainMat.color.setHex(0x88909c);
        this.terrainResult.mistGroup.visible = true;
      }
      if (this.bloomPass) {
        this.bloomPass.strength = 0.44;
        this.bloomPass.threshold = 0.8;
      }
      if (this.gradePass) {
        this.gradePass.uniforms.uStrength.value = 1.0;
      }
    } else {
      if (this.theme === 'plains') {
        this.scene.background = new THREE.Color(0x1b3347);
        this.scene.fog = new THREE.FogExp2(0x1b3347, 0.00024);
        this.hemiLight.color.setHex(0xe0f2fe);
        this.hemiLight.groundColor.setHex(0x3f4f26);
        this.sunLight.color.setHex(0xfffbeb);
      } else if (this.theme === 'ruins') {
        this.scene.background = new THREE.Color(0x0f1a2b);
        this.scene.fog = new THREE.FogExp2(0x132238, 0.00032);
        this.hemiLight.color.setHex(0xbae6fd);
        this.hemiLight.groundColor.setHex(0x1e293b);
        this.sunLight.color.setHex(0xe0f2fe);
      } else {
        this.scene.background = new THREE.Color(0x210d09);
        this.scene.fog = new THREE.FogExp2(0x2a100b, 0.00036);
        this.hemiLight.color.setHex(0xfdba74);
        this.hemiLight.groundColor.setHex(0x29130c);
        this.sunLight.color.setHex(0xfed7aa);
      }
      this.hemiLight.intensity = 0.9;
      this.sunLight.intensity = 1.85;
      this.rimLight.intensity = 0.55;
      if (this.terrainResult) {
        this.terrainResult.terrainMat.color.setHex(0xd4d8de);
        this.terrainResult.mistGroup.visible = false;
      }
      if (this.bloomPass) {
        this.bloomPass.strength = 0.14;
        this.bloomPass.threshold = 0.92;
      }
      if (this.gradePass) {
        this.gradePass.uniforms.uStrength.value = 0.15;
      }
    }

    if (this.renderer) {
      if (this.envMap) this.envMap.dispose();
      this.envMap = buildArenaEnvMap(this.renderer, this.theme, isDiablo);
      this.scene.environment = this.envMap;
      if ('environmentIntensity' in this.scene) {
        (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = isDiablo
          ? 1.05
          : 0.85;
      }
    }
  }

  setCameraAngleMode(mode: CameraAngleMode) {
    this.angleMode = mode;
  }

  getCameraAngleMode(): CameraAngleMode {
    return this.angleMode;
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } | null {
    if (!this.initialized) return null;
    this.ndcVec.set((sx / this.viewWidth) * 2 - 1, -(sy / this.viewHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.rayHit)) {
      return {
        x: Math.max(40, Math.min(this.worldWidth - 40, this.rayHit.x)),
        y: Math.max(40, Math.min(this.worldHeight - 40, this.rayHit.z)),
      };
    }
    return null;
  }

  private sampleHeight = (x: number, z: number): number => {
    return getTerrainHeight(x, z, this.worldWidth, this.worldHeight, this.theme, this.terrainSeed);
  };

  private ensureSceneWorld(state: RenderContextState) {
    const cpKey = state.controlPoints.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`).join(';');
    const key = `${state.quest.id}_${state.worldWidth}_${state.worldHeight}_${state.quest.arenaTheme}_${cpKey}`;
    if (this.terrainKey === key && this.terrainResult) return;

    this.terrainKey = key;
    this.worldWidth = state.worldWidth;
    this.worldHeight = state.worldHeight;
    this.theme = state.quest.arenaTheme;

    let seed = 1337;
    for (let i = 0; i < key.length; i++) {
      seed = (seed * 31 + key.charCodeAt(i)) | 0;
    }
    this.terrainSeed = seed;

    if (this.terrainResult) {
      this.scene.remove(this.terrainResult.group);
      this.terrainResult.dispose();
    }
    for (const cv of this.campVisuals) {
      this.campGroup.remove(cv.group);
      cv.dispose();
    }
    this.campVisuals = [];

    this.terrainResult = buildThreeTerrain(
      state.worldWidth,
      state.worldHeight,
      state.quest.arenaTheme,
      state.controlPoints,
      seed
    );
    this.scene.add(this.terrainResult.group);
    this.applyMoodSettings();

    for (const cp of state.controlPoints) {
      const cy = this.sampleHeight(cp.x, cp.y);
      const vis = buildCamp3D(cp, cy);
      this.campGroup.add(vis.group);
      this.campVisuals.push(vis);
    }
  }

  render(state: RenderContextState) {
    if (!this.initialized || !this.renderer || this.destroyed) return;

    this.ensureSceneWorld(state);

    // 1. Update Camera & Dynamic Sun Shadow Frustum
    const targetPitch = this.angleMode === 'cinematic' ? (27 * Math.PI) / 180 : (48 * Math.PI) / 180;
    this.currentPitch += (targetPitch - this.currentPitch) * 0.14;

    const baseDist = state.worldWidth > 2000 ? 740 : 590;
    const dist = baseDist / Math.max(0.32, state.cameraZoom);
    const tx = state.camCenterX;
    const tz = state.camCenterY;
    const ty = 8;

    this.camera.position.set(
      tx + state.shakeX * 2.2,
      ty + Math.sin(this.currentPitch) * dist + state.shakeY * 1.4,
      tz + Math.cos(this.currentPitch) * dist
    );
    this.camera.lookAt(tx, ty, tz);
    this.camera.updateMatrixWorld();

    // Keep shadow frustum tight around active view (lower raking angle in Diablo mode for long dramatic shadows)
    const isDiablo = this.moodMode === 'diablo';
    const shadowHalf = Math.min(1200, Math.max(420, dist * 0.88));
    this.sunLight.position.set(
      tx + (isDiablo ? 460 : 380),
      isDiablo ? 360 : 620,
      tz + (isDiablo ? 190 : 260)
    );
    this.sunLight.target.position.set(tx, 0, tz);
    this.sunLight.target.updateMatrixWorld();
    const sc = this.sunLight.shadow.camera;
    sc.left = -shadowHalf;
    sc.right = shadowHalf;
    sc.top = shadowHalf * 0.85;
    sc.bottom = -shadowHalf * 0.85;
    sc.updateProjectionMatrix();

    // 2. Water / Lava shimmer & Drifting Valley Mist
    if (this.terrainResult?.waterMesh) {
      const mat = this.terrainResult.waterMesh.material as THREE.MeshStandardMaterial;
      if (this.theme === 'volcano') {
        mat.emissiveIntensity = 1.45 + Math.sin(state.elapsedSec * 3.5) * 0.35;
      } else {
        mat.emissiveIntensity = 0.24 + Math.sin(state.elapsedSec * 2.2) * 0.06;
      }
    }
    if (this.terrainResult?.mistGroup && this.terrainResult.mistGroup.visible) {
      for (const m of this.terrainResult.mistGroup.children) {
        const baseX = m.userData.baseX as number;
        const speed = m.userData.speed as number;
        const phase = m.userData.phase as number;
        m.position.x = ((baseX + state.elapsedSec * speed) % (state.worldWidth + 240)) - 120;
        m.position.y += Math.sin(state.elapsedSec * 1.4 + phase) * 0.04;
      }
    }

    // Dynamic battle clash & magic point lights
    if (state.phase === 'fighting' && isDiablo) {
      this.clashLight.position.set(
        tx + Math.sin(state.elapsedSec * 2.5) * 35,
        24,
        tz + Math.cos(state.elapsedSec * 2.1) * 28
      );
      this.clashLight.intensity = 2.0 + Math.sin(state.elapsedSec * 11) * 0.55;
    } else {
      this.clashLight.intensity = 0;
    }

    const activeMeteor = state.meteors[0];
    const activeOrb = state.projectiles.find(
      (p) => p.kind === 'fireball' || p.kind === 'cannonball' || p.kind === 'shadow_bolt'
    );
    const activeSw = state.shockwaves[state.shockwaves.length - 1];
    if (activeMeteor) {
      this.fxLight.color.setHex(0xf97316);
      this.fxLight.position.set(activeMeteor.x, this.sampleHeight(activeMeteor.x, activeMeteor.y) + activeMeteor.z, activeMeteor.y);
      this.fxLight.intensity = 5.5;
    } else if (activeSw) {
      this.fxLight.color.set(activeSw.color);
      this.fxLight.position.set(activeSw.x, this.sampleHeight(activeSw.x, activeSw.y) + 28, activeSw.y);
      this.fxLight.intensity = 4.5 * (activeSw.life / activeSw.maxLife);
    } else if (activeOrb) {
      this.fxLight.color.set(activeOrb.color);
      this.fxLight.position.set(activeOrb.x, this.sampleHeight(activeOrb.x, activeOrb.y) + activeOrb.z + 8, activeOrb.y);
      this.fxLight.intensity = 3.2;
    } else {
      this.fxLight.intensity = 0;
    }

    // 3. Camps & Units
    for (let i = 0; i < state.controlPoints.length; i++) {
      if (this.campVisuals[i]) {
        updateCampVisual3D(this.campVisuals[i], state.controlPoints[i], state.elapsedSec);
      }
    }

    const dt = Math.min(0.05, Math.max(0.001, state.elapsedSec - this.lastElapsedSec));
    this.lastElapsedSec = state.elapsedSec;
    const largeCount = state.units.length > 200;
    this.unitSystem.update(
      state.units,
      state.elapsedSec,
      this.sampleHeight,
      largeCount,
      this.camera.position,
      dt
    );

    // 4. 3D Planning Zones & Waypoints
    this.updatePlanning3D(state);

    // 5. 3D Projectiles, Persistent Scars & Particles
    this.updateVfx3D(state);

    // 6. Render via Diablo Post-Processing Composer + Projected 2D HUD Overlay
    if (this.gradePass) {
      this.gradePass.uniforms.uTime.value = state.elapsedSec;
    }
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.renderHudOverlay(state);
  }

  private updatePlanning3D(state: RenderContextState) {
    const isPlanning = state.phase === 'planning';
    this.planningGroup.visible = isPlanning;
    if (!isPlanning) return;

    const { worldWidth, worldHeight } = state;
    const allyZoneW = worldWidth > 2000 ? 700 : 385;
    const enemyZoneW = worldWidth > 2000 ? 740 : 405;
    const enemyZoneX = worldWidth - enemyZoneW - 85;
    const zoneH = worldHeight - 210;

    this.allyZoneMesh.scale.set(allyZoneW, 1, zoneH);
    this.allyZoneMesh.position.set(85 + allyZoneW * 0.5, 2.2, 105 + zoneH * 0.5);

    this.enemyZoneMesh.scale.set(enemyZoneW, 1, zoneH);
    this.enemyZoneMesh.position.set(enemyZoneX + enemyZoneW * 0.5, 2.2, 105 + zoneH * 0.5);

    for (const l of this.planningLines) {
      this.planningGroup.remove(l);
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    }
    this.planningLines = [];

    const plans = Object.values(state.plans);
    for (const plan of plans) {
      const isSelected = plan.squadId === state.selectedSquadId;
      const pts: THREE.Vector3[] = [
        new THREE.Vector3(plan.spawnX, this.sampleHeight(plan.spawnX, plan.spawnY) + 4, plan.spawnY),
      ];
      for (const wp of plan.waypoints) {
        pts.push(new THREE.Vector3(wp.x, this.sampleHeight(wp.x, wp.y) + 4, wp.y));
      }
      const tcp = state.controlPoints.find((c) => c.id === plan.targetPointId);
      if (tcp) {
        pts.push(new THREE.Vector3(tcp.x, this.sampleHeight(tcp.x, tcp.y) + 4, tcp.y));
      }
      if (pts.length >= 2) {
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineBasicMaterial({
          color: isSelected ? 0xfde047 : SQUAD_COLORS[plan.squadId % SQUAD_COLORS.length],
          transparent: true,
          opacity: isSelected ? 0.95 : 0.45,
        });
        const line = new THREE.Line(geo, mat);
        this.planningGroup.add(line);
        this.planningLines.push(line);
      }
    }
  }

  private updateVfx3D(state: RenderContextState) {
    // 1. Projectiles
    let aIdx = 0;
    let oIdx = 0;
    for (const p of state.projectiles) {
      const gy = this.sampleHeight(p.x, p.y);
      const py = gy + p.z;
      this.tmpCol.set(p.color);
      if (p.kind === 'fireball' || p.kind === 'shadow_bolt' || p.kind === 'cannonball' || p.kind === 'chakram') {
        if (oIdx < 220) {
          this.dummy.position.set(p.x, py, p.y);
          this.dummy.rotation.set(0, state.elapsedSec * 12, 0);
          const sc = p.kind === 'cannonball' ? 1.5 : p.kind === 'chakram' ? 1.35 : p.kind === 'fireball' ? 1.45 : 1.05;
          this.dummy.scale.set(sc, p.kind === 'chakram' ? 0.35 : sc, sc);
          this.dummy.updateMatrix();
          this.orbPool.setMatrixAt(oIdx, this.dummy.matrix);
          this.orbPool.setColorAt(oIdx, this.tmpCol);
          oIdx += 1;
        }
      } else if (aIdx < 500) {
        this.dummy.position.set(p.x, py, p.y);
        this.dirVec.set(p.vx, p.vz, p.vy).normalize();
        this.dummy.quaternion.setFromUnitVectors(this.upAxis, this.dirVec);
        this.dummy.scale.setScalar(p.kind === 'wind_arrow' ? 1.35 : 1.0);
        this.dummy.updateMatrix();
        this.arrowPool.setMatrixAt(aIdx, this.dummy.matrix);
        this.arrowPool.setColorAt(aIdx, this.tmpCol);
        aIdx += 1;
      }
    }
    this.arrowPool.count = aIdx;
    if (aIdx > 0) {
      this.arrowPool.instanceMatrix.needsUpdate = true;
      if (this.arrowPool.instanceColor) this.arrowPool.instanceColor.needsUpdate = true;
    }
    this.orbPool.count = oIdx;
    if (oIdx > 0) {
      this.orbPool.instanceMatrix.needsUpdate = true;
      if (this.orbPool.instanceColor) this.orbPool.instanceColor.needsUpdate = true;
    }

    // 2. Ground Arrows
    let gaIdx = 0;
    for (const ga of state.groundArrows) {
      if (gaIdx >= 380) break;
      const gy = this.sampleHeight(ga.x, ga.y);
      this.dummy.position.set(ga.x, gy, ga.y);
      this.dummy.rotation.set(0.38, ga.angle, 0.42);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.groundArrowPool.setMatrixAt(gaIdx++, this.dummy.matrix);
    }
    this.groundArrowPool.count = gaIdx;
    if (gaIdx > 0) this.groundArrowPool.instanceMatrix.needsUpdate = true;

    // 3. Battle Decals + Scorch Marks
    let dIdx = 0;
    for (const m of state.scorchMarks) {
      if (dIdx >= 260) break;
      const gy = this.sampleHeight(m.x, m.y);
      this.dummy.position.set(m.x, gy + 0.5, m.y);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(m.radius * 0.09, 1, m.radius * 0.09);
      this.dummy.updateMatrix();
      this.decalPool.setMatrixAt(dIdx, this.dummy.matrix);
      this.tmpCol.setHex(0x1c0d07);
      this.decalPool.setColorAt(dIdx++, this.tmpCol);
    }
    for (const d of state.battleDecals) {
      if (dIdx >= 260) break;
      const gy = this.sampleHeight(d.x, d.y);
      this.dummy.position.set(d.x, gy + 0.45, d.y);
      this.dummy.rotation.set(0, d.angle, 0);
      if (d.kind === 'frost') {
        this.dummy.scale.set(d.scale * 1.9, 1, d.scale * 1.9);
        this.tmpCol.setHex(0x67e8f9);
      } else if (d.kind === 'hoof') {
        this.dummy.scale.set(0.32, 0.8, 0.22);
        this.tmpCol.setHex(0x291509);
      } else if (d.kind === 'weapon' || d.kind === 'shield') {
        this.dummy.scale.set(d.kind === 'shield' ? 0.65 : 0.9, 1.2, d.kind === 'shield' ? 0.5 : 0.18);
        this.tmpCol.setHex(0x94a3b8);
      } else {
        this.dummy.scale.set(d.scale * 0.95, 0.8, d.scale * 0.78);
        this.tmpCol.setHex(0x7f1d1d);
      }
      this.dummy.updateMatrix();
      this.decalPool.setMatrixAt(dIdx, this.dummy.matrix);
      this.decalPool.setColorAt(dIdx++, this.tmpCol);
    }
    this.decalPool.count = dIdx;
    if (dIdx > 0) {
      this.decalPool.instanceMatrix.needsUpdate = true;
      if (this.decalPool.instanceColor) this.decalPool.instanceColor.needsUpdate = true;
    }

    // 4. Slashes
    let slIdx = 0;
    for (const sl of state.slashes) {
      if (slIdx >= 90) break;
      const gy = this.sampleHeight(sl.x, sl.y);
      this.dummy.position.set(sl.x, gy + sl.z * 0.6, sl.y);
      this.dummy.rotation.set(0, -sl.angle + Math.PI * 0.42, 0);
      const sc = sl.radius / 24;
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.slashPool.setMatrixAt(slIdx, this.dummy.matrix);
      this.tmpCol.set(sl.color);
      this.slashPool.setColorAt(slIdx++, this.tmpCol);
    }
    this.slashPool.count = slIdx;
    if (slIdx > 0) {
      this.slashPool.instanceMatrix.needsUpdate = true;
      if (this.slashPool.instanceColor) this.slashPool.instanceColor.needsUpdate = true;
    }

    // 5. Shockwaves + Encircled unit rings
    let rIdx = 0;
    for (const sw of state.shockwaves) {
      if (rIdx >= 60) break;
      const gy = this.sampleHeight(sw.x, sw.y);
      this.dummy.position.set(sw.x, gy + 1.5, sw.y);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(Math.max(4, sw.radius));
      this.dummy.updateMatrix();
      this.ringPool.setMatrixAt(rIdx, this.dummy.matrix);
      this.tmpCol.set(sw.color);
      this.ringPool.setColorAt(rIdx++, this.tmpCol);
    }
    this.ringPool.count = rIdx;
    if (rIdx > 0) {
      this.ringPool.instanceMatrix.needsUpdate = true;
      if (this.ringPool.instanceColor) this.ringPool.instanceColor.needsUpdate = true;
    }

    // 6. Meteors
    let mIdx = 0;
    for (const m of state.meteors) {
      if (mIdx >= 30) break;
      const gy = this.sampleHeight(m.x, m.y);
      this.dummy.position.set(m.x, gy + m.z, m.y);
      this.dummy.rotation.set(0, state.elapsedSec * 5, 0);
      this.dummy.scale.setScalar(1.3);
      this.dummy.updateMatrix();
      this.meteorPool.setMatrixAt(mIdx++, this.dummy.matrix);
    }
    this.meteorPool.count = mIdx;
    if (mIdx > 0) this.meteorPool.instanceMatrix.needsUpdate = true;

    // 7. Particles
    let pIdx = 0;
    for (const pt of state.particles) {
      if (pIdx >= 450) break;
      const gy = this.sampleHeight(pt.x, pt.y);
      this.dummy.position.set(pt.x, gy + pt.z, pt.y);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(Math.max(0.4, pt.size * 0.48));
      this.dummy.updateMatrix();
      this.particlePool.setMatrixAt(pIdx, this.dummy.matrix);
      this.tmpCol.set(pt.color.startsWith('rgba') ? '#e2e8f0' : pt.color);
      this.particlePool.setColorAt(pIdx++, this.tmpCol);
    }
    this.particlePool.count = pIdx;
    if (pIdx > 0) {
      this.particlePool.instanceMatrix.needsUpdate = true;
      if (this.particlePool.instanceColor) this.particlePool.instanceColor.needsUpdate = true;
    }
  }

  private projectPoint(wx: number, wy: number, wz: number): { sx: number; sy: number; visible: boolean } {
    this.projVec.set(wx, wy, wz).project(this.camera);
    if (this.projVec.z > 1 || this.projVec.z < -1) {
      return { sx: 0, sy: 0, visible: false };
    }
    return {
      sx: (this.projVec.x * 0.5 + 0.5) * this.viewWidth,
      sy: (-this.projVec.y * 0.5 + 0.5) * this.viewHeight,
      visible: true,
    };
  }

  private renderHudOverlay(state: RenderContextState) {
    const ctx = this.hudCtx;
    if (!ctx) return;

    const { viewWidth, viewHeight } = state;
    ctx.clearRect(0, 0, viewWidth, viewHeight);

    // 1. Camp Nameplates & Effect Tags
    for (const cp of state.controlPoints) {
      const gy = this.sampleHeight(cp.x, cp.y);
      const top = this.projectPoint(cp.x, gy + 64, cp.y);
      if (!top.visible) continue;
      const ownerColor =
        cp.owner === 'ally' ? '#38bdf8' : cp.owner === 'enemy' ? '#f43f5e' : '#eab308';

      ctx.font = 'bold 13px sans-serif';
      const tw = ctx.measureText(cp.name).width;
      const pw = Math.max(82, tw + 20);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.beginPath();
      ctx.roundRect(top.sx - pw / 2, top.sy - 13, pw, 24, 7);
      ctx.fill();
      ctx.strokeStyle = ownerColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cp.name, top.sx, top.sy - 1);

      const bot = this.projectPoint(cp.x, gy + 2, cp.y + cp.radius * 0.72);
      if (bot.visible) {
        ctx.font = 'bold 11px sans-serif';
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 3;
        ctx.strokeText(cp.effectDesc, bot.sx, bot.sy);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(cp.effectDesc, bot.sx, bot.sy);
      }
    }

    // 2. Unit HP Bars & Hero/Boss Nameplates
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.hp <= 0) continue;
      if (!u.isHero && !u.isBoss && u.hp >= u.maxHp && !u.encircled) continue;

      const gy = this.sampleHeight(u.x, u.y);
      const heightOff = u.isBoss ? 58 : u.isHero ? 50 : 21;
      const p = this.projectPoint(u.x, gy + u.z + heightOff, u.y);
      if (!p.visible || p.sx < -40 || p.sx > viewWidth + 40 || p.sy < -20 || p.sy > viewHeight + 20) {
        continue;
      }

      const barW = u.isBoss ? 52 : u.isHero ? 42 : 22;
      const barH = u.isHero || u.isBoss ? 5 : 3;
      const ratio = Math.max(0, u.hp / u.maxHp);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(p.sx - barW / 2 - 1, p.sy - 1, barW + 2, barH + 2);
      ctx.fillStyle = u.team === 'ally' ? (u.isHero ? '#fbbf24' : '#22c55e') : '#ef4444';
      ctx.fillRect(p.sx - barW / 2, p.sy, barW * ratio, barH);

      if (u.isHero || u.isBoss) {
        const label = u.isBoss ? `☠️ ${u.name}` : `★ ${u.name}`;
        ctx.font = 'bold 11px sans-serif';
        const nw = ctx.measureText(label).width;
        const pillW = Math.max(54, nw + 12);
        const pillY = p.sy - 19;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
        ctx.beginPath();
        ctx.roundRect(p.sx - pillW / 2, pillY, pillW, 16, 5);
        ctx.fill();
        ctx.strokeStyle = u.isBoss ? '#ef4444' : u.color || '#fbbf24';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = u.isBoss ? '#fca5a5' : '#fef08a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, p.sx, pillY + 8);
      }

      if (u.encircled && !u.isHero && !u.isBoss) {
        ctx.font = 'bold 9px sans-serif';
        ctx.fillStyle = '#fb923c';
        ctx.textAlign = 'center';
        ctx.fillText('包圍', p.sx, p.sy - 6);
      }
    }

    // 3. Planning Squad Badges & Waypoint Labels
    if (state.phase === 'planning') {
      const plans = Object.values(state.plans);
      for (const plan of plans) {
        const isSelected = plan.squadId === state.selectedSquadId;
        const col = SQUAD_COLORS[plan.squadId % SQUAD_COLORS.length];
        const gy = this.sampleHeight(plan.spawnX, plan.spawnY);
        const bp = this.projectPoint(plan.spawnX, gy + 36, plan.spawnY);
        if (bp.visible) {
          const text = `第${plan.squadId + 1}隊・${STANCE_LABELS[plan.stance]}`;
          ctx.font = 'bold 12px sans-serif';
          const bw = Math.max(114, ctx.measureText(text).width + 18);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.beginPath();
          ctx.roundRect(bp.sx - bw / 2, bp.sy - 14, bw, 26, 8);
          ctx.fill();
          ctx.strokeStyle = isSelected ? '#fde047' : col;
          ctx.lineWidth = isSelected ? 2.5 : 1.8;
          ctx.stroke();

          ctx.fillStyle = col;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, bp.sx, bp.sy - 1);
        }

        plan.waypoints.forEach((wp, idx) => {
          const wy = this.sampleHeight(wp.x, wp.y);
          const wproj = this.projectPoint(wp.x, wy + 8, wp.y);
          if (!wproj.visible) return;
          const wCol = WAYPOINT_COLORS[wp.action] ?? col;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.beginPath();
          ctx.arc(wproj.sx, wproj.sy, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = wCol;
          ctx.lineWidth = 2.5;
          ctx.stroke();

          ctx.fillStyle = wCol;
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${idx + 1}${WAYPOINT_SHORT[wp.action]}`, wproj.sx, wproj.sy);
        });
      }
    }

    // 4. Floating Damage / Crit / Parry Texts
    for (let i = Math.max(0, state.texts.length - 42); i < state.texts.length; i++) {
      const t = state.texts[i];
      const gy = this.sampleHeight(t.x, t.y);
      const p = this.projectPoint(t.x, gy + t.z * 0.72, t.y);
      if (!p.visible) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
      ctx.font = `900 ${t.big ? 16 : 12}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 3;
      ctx.strokeText(t.text, p.sx, p.sy);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, p.sx, p.sy);
      ctx.restore();
    }

    // 5. Fixed Screen-Space Minimap Radar
    const { x: rx, y: ry, w: rw, h: rh } = getRadarRect(viewWidth);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    for (const cp of state.controlPoints) {
      const cx = rx + (cp.x / state.worldWidth) * rw;
      const cy = ry + (cp.y / state.worldHeight) * rh;
      ctx.fillStyle = cp.owner === 'ally' ? '#38bdf8' : cp.owner === 'enemy' ? '#f43f5e' : '#facc15';
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.hp <= 0) continue;
      const px = rx + (u.x / state.worldWidth) * rw;
      const py = ry + (u.y / state.worldHeight) * rh;
      ctx.fillStyle =
        u.team === 'ally'
          ? u.isHero
            ? '#fbbf24'
            : '#38bdf8'
          : u.isBoss
          ? '#f43f5e'
          : '#fb7185';
      if (u.isHero || u.isBoss) {
        ctx.beginPath();
        ctx.arc(px, py, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(px - 1, py - 1, 2.2, 2.2);
      }
    }

    const halfW = viewWidth / (2 * state.cameraZoom);
    const halfH = viewHeight / (2 * state.cameraZoom);
    const vx = rx + (Math.max(0, state.camCenterX - halfW) / state.worldWidth) * rw;
    const vy = ry + (Math.max(0, state.camCenterY - halfH) / state.worldHeight) * rh;
    const vw = Math.min(rw, ((halfW * 2) / state.worldWidth) * rw);
    const vh = Math.min(rh, ((halfH * 2) / state.worldHeight) * rh);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(vx, vy, vw, vh);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('戰術雷達（點擊跳轉）', rx + 8, ry + rh - 8);

    // 6. Skill Cut-In Banner (2.5D Korean Painterly Portrait)
    if (state.cutIn) {
      const cutIn = state.cutIn;
      ctx.save();
      ctx.globalAlpha = Math.min(1, cutIn.timer * 2.5);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(0, 26, viewWidth * 0.65, 92);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.fillRect(viewWidth * 0.65, 26, viewWidth * 0.14, 92);

      ctx.strokeStyle = cutIn.color || '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 26);
      ctx.lineTo(viewWidth * 0.65, 26);
      ctx.moveTo(0, 118);
      ctx.lineTo(viewWidth * 0.65, 118);
      ctx.stroke();

      const img = state.loadImage(cutIn.portrait);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, 20, 30, 76, 84);
      }

      ctx.fillStyle = cutIn.color || '#fbbf24';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`★ ${cutIn.heroName} 奧義發動 ★`, 114, 52);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 26px sans-serif';
      ctx.fillText(cutIn.skillName, 114, 88);
      ctx.restore();
    }

    // 7. Outro Banner
    if (state.phase === 'outro' && state.outroVictory !== null) {
      const victory = state.outroVictory;
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.outroProgress * 3.2);
      const bw = 520;
      const bh = 86;
      const bx = viewWidth * 0.5 - bw / 2;
      const by = 75;
      ctx.fillStyle = victory ? 'rgba(180, 83, 9, 0.9)' : 'rgba(127, 29, 29, 0.9)';
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 14);
      ctx.fill();
      ctx.strokeStyle = victory ? '#fbbf24' : '#f43f5e';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = victory ? '#fef08a' : '#fda4af';
      ctx.font = '900 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(victory ? '★ 凱旋大勝・敵軍全滅！ ★' : '軍團潰退・整軍再戰', viewWidth * 0.5, by + 36);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(
        victory ? '將士齊聲歡呼・即將展開戰利品結算' : '殘部有序撤離・準備清點戰損',
        viewWidth * 0.5,
        by + 66
      );
      ctx.restore();
    }
  }

  destroy() {
    this.destroyed = true;
    this.initialized = false;
    if (this.terrainResult) {
      this.terrainResult.dispose();
      this.terrainResult = null;
    }
    if (this.envMap) {
      this.envMap.dispose();
      this.envMap = null;
    }
    for (const cv of this.campVisuals) cv.dispose();
    this.campVisuals = [];
    for (const l of this.planningLines) {
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    }
    this.planningLines = [];
    this.unitSystem.dispose();
    for (const d of this.disposables) d.dispose();
    if (this.hudCanvas && this.hudCanvas.parentElement) {
      this.hudCanvas.parentElement.removeChild(this.hudCanvas);
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.renderer) {
      if (this.renderer.domElement.parentElement) {
        this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
      }
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
