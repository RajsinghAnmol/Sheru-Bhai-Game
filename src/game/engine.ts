import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SFX } from './audio';
import { NavigationWorld } from './collision';
import {
  CUTSCENE,
  GRID_H,
  GRID_W,
  MAP,
  SHERU_DIALOGUES,
  WARDROBES,
  WardrobeDef,
  gridToWorld,
  worldToGrid,
} from './constants';
import { SheruCharacterEntity, createSheruCharacter } from './sheruCharacter';
import {
  SheruTextureBundle,
  createSheruTextures,
  makeArtPaintingTex,
  makeCarpetMaps,
  makeMarbleMaps,
  makeWallMaps,
  makeWoodMaps,
} from './textures';

export type GameMode =
  | 'disclaimer'
  | 'menu'
  | 'cutscene'
  | 'playing'
  | 'paused'
  | 'jumpscare'
  | 'ended';

export interface HudSnapshot {
  mode: GameMode;
  selectedMission: number;
  elapsed: number;
  stamina: number;
  flashCd: number;
  torchOn: boolean;
  hiding: boolean;
  nearWardrobe: boolean;
  pointerLocked: boolean;
  danger: number;
  objTitle: string;
  objMain: string;
  objSub: string;
  prompt: string;
  subtitle: string;
  won: boolean;
  muted: boolean;
  highGfx: boolean;
  brightness: number;
  showMinimap: boolean;
  showcaseHorror: boolean;
  showcaseZoom: boolean;
  sheruDist: number;
  sheruChasing: boolean;
  exitReady: boolean;
}

interface InteractableItem {
  x: number;
  z: number;
  tx: number;
  tz: number;
  label: string;
  type: 'ledger' | 'chai' | 'stamp' | 'lens' | 'photo' | 'upload' | 'relic' | 'podium' | 'switch';
  mesh: THREE.Group;
  done: boolean;
}

interface WardrobeDoorAnim {
  wb: WardrobeDef;
  hingeL: THREE.Group;
  hingeR: THREE.Group;
  openAmt: number;
}

interface ChandelierNode {
  x: number;
  z: number;
  color: number;
  baseIntensity: number;
  phase: number;
  speed: number;
  halo: THREE.Sprite;
  pool: THREE.Mesh;
}

interface MissionState {
  name: string;
  ledgers: number;
  chai: boolean;
  stamped: boolean;
  hasLens: boolean;
  photos: number;
  uploaded: boolean;
  relics: number;
  placed: boolean;
  switchHit: boolean;
  exitReady: boolean;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  return coarse || (touch && Math.min(window.innerWidth, window.innerHeight) < 900);
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

// Pre-allocated scratch vectors for zero GC in loop
const _tmpVec = new THREE.Vector3();
const _toSheru = new THREE.Vector3();
const _camDir = new THREE.Vector3();

const FOG_DENSITY = 0.056;

export class SheruGameEngine {
  private container: HTMLElement;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private onSnapshot: (snap: HudSnapshot) => void;

  private isSoftwareGl: boolean;
  private isMobile: boolean;
  private currentDpr = 1;
  private frameTimeAvg = 16.6;
  private dprCheckTimer = 0;
  private minimapTimer = 0;
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private envMapTex: THREE.Texture;
  private maxAniso: number;
  private sheruTex: SheruTextureBundle;

  private showcaseScene: THREE.Scene;
  private gameScene: THREE.Scene;
  private nav = new NavigationWorld();

  // Showcase state (exact photorealistic multi-angle Sheru Bhai in haunted corridor!)
  private showcaseSheru!: SheruCharacterEntity;
  private showcaseHorror = false;
  private showcaseZoom = false;
  private showcaseParallaxX = 0;
  private showcaseUserYaw = 0;
  private showcaseDragActive = false;
  private showcaseDragX = 0;
  private showcaseCamTargetPos = new THREE.Vector3(0, 1.54, 4.55);
  private showcaseCamTargetLook = new THREE.Vector3(0, 1.38, 0);
  private showcaseDust!: THREE.Points;
  private showcaseLight!: THREE.PointLight;
  private showcaseRoarAmt = 0;

  // Estate objects
  private ambientLight!: THREE.AmbientLight;
  private torchGroup!: THREE.Group;
  private torchCore!: THREE.SpotLight;
  private torchConeMesh!: THREE.Mesh;
  private camRigGroup!: THREE.Group;
  private camFlashMat!: THREE.MeshStandardMaterial;
  private dustPoints!: THREE.Points;
  private poolWaterMat!: THREE.MeshStandardMaterial;
  private gateLeftMesh!: THREE.Mesh;
  private gateRightMesh!: THREE.Mesh;
  private gateMat!: THREE.MeshStandardMaterial;
  private gateLight!: THREE.PointLight;
  private gateHalo!: THREE.Sprite;
  private chandeliers: ChandelierNode[] = [];
  private pooledLights: THREE.PointLight[] = [];
  private lampScratch: Array<{ node: ChandelierNode; d2: number }> = [];
  private wardrobeDoors: WardrobeDoorAnim[] = [];
  private interactables: InteractableItem[] = [];

  // Game loop & state
  private mode: GameMode = 'disclaimer';
  private selectedMission = 0;
  private highGfx = true;
  private brightness = 100;
  private showMinimap = false;
  private pointerLocked = false;
  private won = false;
  private elapsed = 0;
  private lastFrame = 0;
  private frameId = 0;
  private disposed = false;
  private hudEmitTimer = 0;
  private subTimer = 0;
  private subtitle = '';
  private hbTimer = 0;
  private jumpTimer = 0;
  private danger = 0;
  private prompt = '';
  private nearWardrobe = false;
  private sheruChasing = false;
  private stalkLineTimer = 9;
  private dialogueIdx = 0;

  private missionState: MissionState = {
    name: 'Black Money Audit',
    ledgers: 0,
    chai: false,
    stamped: false,
    hasLens: false,
    photos: 0,
    uploaded: false,
    relics: 0,
    placed: false,
    switchHit: false,
    exitReady: false,
  };

  private player = {
    x: 0,
    y: 1.74,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    aimYaw: 0,
    aimPitch: 0,
    lookVelYaw: 0,
    lookVelPitch: 0,
    stamina: 100,
    torchOn: true,
    flashCd: 0,
    flashAnim: 0,
    hiding: false,
    hideSpot: null as WardrobeDef | null,
    bob: 0,
    bobAmt: 0,
    stepT: 0,
  };

  private sheru = {
    actor: null as unknown as SheruCharacterEntity,
    x: 0,
    z: 0,
    yaw: 0,
    stun: 0,
    path: [] as Array<{ x: number; z: number }>,
    pathT: 0,
    runPhase: 0,
    roarCd: 0,
    roarAmt: 0,
    stepT: 0,
  };

  // Input states
  private keys = new Set<string>();
  private joyDx = 0;
  private joyDy = 0;
  private mobileSprint = false;
  private mouseDragLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Bound listeners
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onPointerLockChangeBound: () => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: () => void;
  private onCanvasClickBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  public onFlashFx?: () => void;

  constructor(container: HTMLElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.isSoftwareGl = detectSoftwareGl();
    this.isMobile = detectMobileDevice();
    // Default to Fast Smooth mode on phones so gameplay stays locked near 60fps; Ultra on desktop
    this.highGfx = !this.isMobile;
    this.currentDpr = this.isSoftwareGl
      ? 1
      : this.isMobile
      ? Math.min(window.devicePixelRatio || 1, 1.2)
      : Math.min(window.devicePixelRatio || 1, 1.75);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobile,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = this.highGfx && !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const hwAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAniso = this.isMobile ? Math.min(4, hwAniso) : Math.min(8, hwAniso);
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMapTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      44,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      85
    );
    this.camera.rotation.order = 'YXZ';

    this.sheruTex = createSheruTextures();

    this.showcaseScene = new THREE.Scene();
    this.gameScene = new THREE.Scene();

    this.buildShowcaseScene();
    this.buildGameScene();

    SFX.onVoiceError = (msg) => {
      if (this.mode === 'playing' || this.mode === 'menu' || this.mode === 'cutscene') {
        this.showSub(msg, 3.8);
        this.emitSnapshot();
      }
    };

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.showcaseScene, this.camera);
    }

    this.onResizeBound = this.handleResize.bind(this);
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onPointerLockChangeBound = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      this.emitSnapshot();
    };
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = () => {
      this.mouseDragLook = false;
      this.showcaseDragActive = false;
    };
    this.onCanvasClickBound = () => {
      if (this.mode === 'playing' && !this.pointerLocked && this.renderer.domElement.requestPointerLock) {
        try {
          const maybePromise = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {});
          }
        } catch {
          // Iframe may deny pointer lock; drag-to-look fallback works seamlessly.
        }
      }
    };
    this.onContextLostBound = (e: Event) => e.preventDefault();
    this.onContextRestoredBound = () => {
      this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    };

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    document.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.addEventListener('click', this.onCanvasClickBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.setCameraForShowcase(false);
    this.emitSnapshot();

    this.lastFrame = performance.now();
    this.scheduleNextFrame();
  }

  public setMinimapCanvas(canvas: HTMLCanvasElement | null) {
    this.minimapCanvas = canvas;
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.mode === 'menu' || this.mode === 'disclaimer' || this.mode === 'cutscene') {
      this.setCameraForShowcase(this.showcaseZoom);
    }
  }

  private handleKeyDown(e: KeyboardEvent) {
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (this.mode === 'paused' && (k === 'escape' || k === 'p')) {
      this.resumeGame();
      return;
    }
    if (this.mode !== 'playing') return;
    if (k === 'e') this.triggerInteract();
    if (k === 'f') this.triggerFlash();
    if (k === 'h') this.triggerHide();
    if (k === 't') this.toggleTorch();
    if (k === 'm') this.toggleMinimap();
    if (k === 'escape' || k === 'p') this.pauseGame();
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.key.toLowerCase());
  }

  private handleMouseDown(e: MouseEvent) {
    SFX.init();
    if (this.mode === 'menu') {
      this.showcaseDragActive = true;
      this.showcaseDragX = e.clientX;
    } else if (this.mode === 'playing') {
      this.mouseDragLook = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  }

  private handleMouseMove(e: MouseEvent) {
    if (this.mode === 'menu') {
      const w = Math.max(1, window.innerWidth);
      this.showcaseParallaxX = (e.clientX / w - 0.5) * 0.7;
      if (this.showcaseDragActive) {
        const dx = e.clientX - this.showcaseDragX;
        this.showcaseDragX = e.clientX;
        this.showcaseUserYaw += dx * 0.011;
      }
      return;
    }
    if (this.mode !== 'playing') return;
    if (this.pointerLocked) {
      this.player.yaw -= e.movementX * 0.0023;
      this.player.pitch = Math.max(-1.22, Math.min(1.22, this.player.pitch - e.movementY * 0.0023));
    } else if (this.mouseDragLook) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.player.yaw -= dx * 0.004;
      this.player.pitch = Math.max(-1.22, Math.min(1.22, this.player.pitch - dy * 0.004));
    }
  }

  public setJoystick(dx: number, dy: number) {
    this.joyDx = dx;
    this.joyDy = dy;
  }

  public addLookDelta(dx: number, dy: number) {
    if (this.mode === 'menu') {
      this.showcaseUserYaw += dx * 0.01;
      return;
    }
    if (this.mode !== 'playing') return;
    // Responsive mobile look with subtle glide inertia
    this.player.lookVelYaw -= dx * 0.0048;
    this.player.lookVelPitch -= dy * 0.004;
  }

  public setMobileSprint(active: boolean) {
    this.mobileSprint = active;
  }

  private buildShowcaseScene() {
    const s = this.showcaseScene;
    s.background = new THREE.Color(0x070506);
    s.fog = new THREE.FogExp2(0x070506, 0.095);
    s.environment = this.envMapTex;

    const marble = makeMarbleMaps(this.maxAniso, this.isMobile);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, this.isMobile ? 32 : 48),
      new THREE.MeshStandardMaterial({
        map: marble.map,
        normalMap: marble.normalMap,
        roughness: 0.24,
        metalness: 0.16,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    s.add(floor);

    const carpet = makeCarpetMaps(this.maxAniso, this.isMobile);
    const runner = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 12),
      new THREE.MeshStandardMaterial({ map: carpet.map, roughness: 0.88 })
    );
    runner.rotation.x = -Math.PI / 2;
    runner.position.y = 0.015;
    s.add(runner);

    // Fluted haunted columns framing Sheru behind him
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x26201a,
      roughness: 0.45,
      metalness: 0.18,
    });
    for (const px of [-2.4, 2.4]) {
      for (const pz of [-2.6, -5.8]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 5.2, 12), pillarMat);
        col.position.set(px, 2.6, pz);
        s.add(col);
      }
    }

    s.add(new THREE.HemisphereLight(0x8892a8, 0x1a0c0a, 0.36));
    this.showcaseLight = new THREE.PointLight(0xffcf78, 3.4, 14);
    this.showcaseLight.position.set(0.4, 3.6, 2.2);
    s.add(this.showcaseLight);

    const backRim = new THREE.PointLight(0xcc1a12, 3.6, 10);
    backRim.position.set(0, 2.5, -2.1);
    s.add(backRim);

    // Floating dust embers in menu corridor
    const emberCount = this.isMobile ? 90 : 180;
    const dPos = new Float32Array(emberCount * 3);
    for (let i = 0; i < emberCount; i++) {
      dPos[i * 3] = (Math.random() - 0.5) * 9;
      dPos[i * 3 + 1] = 0.3 + Math.random() * 4.2;
      dPos[i * 3 + 2] = -5 + Math.random() * 8;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    this.showcaseDust = new THREE.Points(
      dGeo,
      new THREE.PointsMaterial({ color: 0xffcf75, size: 0.055, transparent: true, opacity: 0.52 })
    );
    s.add(this.showcaseDust);

    // Exact photorealistic multi-angle Sheru Bhai (front / boss walk / side / back / horror lunge!)
    this.showcaseSheru = createSheruCharacter(this.sheruTex.contactShadow, this.maxAniso, this.isMobile);
    this.showcaseSheru.group.position.set(0, 0.015, 0);
    s.add(this.showcaseSheru.group);

    // Extra subtle front fill so the white mane strands, gold chain & aviators pop sharply
    const faceFill = new THREE.PointLight(0xffe6ba, 2.3, 10);
    faceFill.position.set(-1.6, 2.35, 3.1);
    s.add(faceFill);
  }

  private setCameraForShowcase(zoom: boolean) {
    const isNarrow = (this.container.clientWidth || window.innerWidth) < 880;
    if (zoom) {
      this.showcaseCamTargetPos.set(isNarrow ? 0 : 0.25, 2.15, isNarrow ? 2.2 : 1.95);
      this.showcaseCamTargetLook.set(isNarrow ? 0 : -0.22, 2.04, 0);
      this.camera.fov = 38;
    } else {
      // Shift Sheru slightly right on desktop so mission card never covers his face!
      this.showcaseCamTargetPos.set(isNarrow ? 0 : -0.95, 1.56, isNarrow ? 5.1 : 4.55);
      this.showcaseCamTargetLook.set(isNarrow ? 0 : -0.95, 1.38, 0);
      this.camera.fov = 44;
    }
    this.camera.updateProjectionMatrix();
  }

  private addFramedPainting(
    wx: number,
    wy: number,
    wz: number,
    rotY: number,
    title: string,
    bg1: string,
    bg2: string,
    motif: 'lion' | 'crown' | 'moon' | 'crest',
    goldMat: THREE.Material
  ) {
    const grp = new THREE.Group();
    grp.position.set(wx, wy, wz);
    grp.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.86, 2.12, 0.12), goldMat);
    grp.add(frame);

    const canvasMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.56, 1.82),
      new THREE.MeshStandardMaterial({
        map: makeArtPaintingTex(title, bg1, bg2, motif, this.maxAniso, this.isMobile),
        roughness: 0.45,
        metalness: 0.04,
      })
    );
    canvasMesh.position.z = 0.068;
    grp.add(canvasMesh);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.075, 0.2), goldMat);
    lamp.position.set(0, 1.18, 0.15);
    grp.add(lamp);

    this.gameScene.add(grp);
  }

  private buildGameScene() {
    this.nav.clear();
    this.chandeliers = [];
    this.pooledLights = [];
    const s = this.gameScene;
    s.background = new THREE.Color(0x040304);
    s.fog = new THREE.FogExp2(0x040304, FOG_DENSITY);
    s.environment = this.envMapTex;

    // Rich dark oppressive horror lighting with clear silhouette readability
    this.ambientLight = new THREE.AmbientLight(0xa4b8d0, 0.16);
    s.add(this.ambientLight);
    s.add(new THREE.HemisphereLight(0x465169, 0x160b09, 0.18));

    // Single high-impact tactical flashlight (wide soft penumbra replaces 2nd SpotLight = 2x faster on mobile!)
    this.torchGroup = new THREE.Group();
    s.add(this.torchGroup);

    this.torchCore = new THREE.SpotLight(0xfff4d6, 7.6, 36, Math.PI / 4.2, 0.62, 1.1);
    this.torchCore.castShadow = this.highGfx && !this.isSoftwareGl;
    this.torchCore.shadow.mapSize.set(1024, 1024);
    this.torchCore.shadow.bias = -0.0004;
    this.torchCore.shadow.normalBias = 0.025;
    this.torchCore.shadow.camera.near = 0.3;
    this.torchCore.shadow.camera.far = 34;
    this.torchCore.position.set(-0.22, -0.17, -0.22);
    this.torchCore.target.position.set(-0.04, -0.12, -12);
    this.torchGroup.add(this.torchCore);
    this.torchGroup.add(this.torchCore.target);

    const beamGeo = new THREE.CylinderGeometry(0.035, 1.55, 8.8, this.isMobile ? 12 : 18, 1, true);
    beamGeo.translate(0, -4.4, 0);
    beamGeo.rotateX(Math.PI / 2);
    this.torchConeMesh = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffefc2,
        transparent: true,
        opacity: 0.06,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    );
    this.torchConeMesh.position.set(-0.22, -0.17, -0.35);
    this.torchGroup.add(this.torchConeMesh);

    const gunMetal = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.28, metalness: 0.88 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf4c447,
      roughness: 0.18,
      metalness: 0.94,
      envMapIntensity: 1.45,
    });

    const flBody = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.24, 16), gunMetal);
    flBody.rotation.x = Math.PI / 2;
    flBody.position.set(-0.25, -0.2, -0.36);
    this.torchGroup.add(flBody);
    const flHead = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.026, 0.075, 16), goldMat);
    flHead.rotation.x = Math.PI / 2;
    flHead.position.set(-0.25, -0.2, -0.49);
    this.torchGroup.add(flHead);
    const flLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.032, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff8de })
    );
    flLens.rotation.y = Math.PI;
    flLens.position.set(-0.25, -0.2, -0.529);
    this.torchGroup.add(flLens);

    // Handheld DSLR Camera Rig (Right Hand)
    this.camRigGroup = new THREE.Group();
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x070709,
      roughness: 0.08,
      metalness: 0.92,
      envMapIntensity: 1.5,
    });
    this.camRigGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.112, 0.105), gunMetal));
    const cLens = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.047, 0.115, 16), lensMat);
    cLens.rotation.x = Math.PI / 2;
    cLens.position.set(0, -0.01, -0.088);
    this.camRigGroup.add(cLens);
    const cRing = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.0055, 6, 18), goldMat);
    cRing.position.set(0, -0.01, -0.142);
    this.camRigGroup.add(cRing);
    this.camFlashMat = new THREE.MeshStandardMaterial({
      color: 0xeef6ff,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.5,
    });
    const flashTop = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.038, 0.032), this.camFlashMat);
    flashTop.position.set(0, 0.075, -0.03);
    this.camRigGroup.add(flashTop);
    this.camRigGroup.position.set(0.32, -0.25, -0.46);
    this.camera.add(this.camRigGroup);
    s.add(this.camera);

    // Calacatta Gold Marble Floor & Dark Coffered Ceiling
    const marble = makeMarbleMaps(this.maxAniso, this.isMobile);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(GRID_W * 4.5, GRID_H * 4.5),
      new THREE.MeshStandardMaterial({
        map: marble.map,
        normalMap: marble.normalMap,
        roughnessMap: marble.roughnessMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.28,
        metalness: 0.18,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);

    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(GRID_W * 4.5, GRID_H * 4.5),
      new THREE.MeshStandardMaterial({ color: 0x0e0a09, roughness: 0.9 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 4.8;
    s.add(ceil);

    // Blood-Crimson Persian Carpet Runners
    const carpetMaps = makeCarpetMaps(this.maxAniso, this.isMobile);
    const carpetMat = new THREE.MeshStandardMaterial({
      map: carpetMaps.map,
      normalMap: carpetMaps.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const addCarpet = (cx: number, cz: number, w: number, len: number, rotY = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), carpetMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rotY;
      m.position.set(cx, 0.022, cz);
      m.receiveShadow = true;
      s.add(m);
    };
    const cMid = gridToWorld(12, 12);
    addCarpet(cMid.x, gridToWorld(12, 17).z, 4.2, 54);
    addCarpet(cMid.x, cMid.z, 4.2, 82, Math.PI / 2);
    addCarpet(gridToWorld(6, 12).x, cMid.z, 3.0, 68);
    addCarpet(gridToWorld(18, 12).x, cMid.z, 3.0, 68);
    addCarpet(gridToWorld(21, 3).x, gridToWorld(21, 3).z, 6.5, 9.0);
    addCarpet(gridToWorld(21, 9).x, gridToWorld(21, 9).z, 6.5, 9.0);

    // Instanced Wainscoting Walls + Gold Baseboard
    const wallMaps = makeWallMaps(this.maxAniso, this.isMobile);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallMaps.map,
      normalMap: wallMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.68,
    });
    let wallCount = 0;
    for (let tz = 0; tz < GRID_H; tz++) {
      for (let tx = 0; tx < GRID_W; tx++) {
        if (MAP[tz][tx] === 1) wallCount++;
      }
    }
    const wallGeo = new THREE.BoxGeometry(4.5, 4.8, 4.5);
    const trimGeo = new THREE.BoxGeometry(4.54, 0.22, 4.54);
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
    const trimInst = new THREE.InstancedMesh(trimGeo, goldMat, wallCount);
    wallInst.castShadow = !this.isSoftwareGl;
    wallInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let wi = 0;
    for (let tz = 0; tz < GRID_H; tz++) {
      for (let tx = 0; tx < GRID_W; tx++) {
        if (MAP[tz][tx] === 1) {
          const w = gridToWorld(tx, tz);
          dummy.position.set(w.x, 2.4, w.z);
          dummy.updateMatrix();
          wallInst.setMatrixAt(wi, dummy.matrix);
          dummy.position.set(w.x, 0.11, w.z);
          dummy.updateMatrix();
          trimInst.setMatrixAt(wi, dummy.matrix);
          wi++;
        }
      }
    }
    wallInst.instanceMatrix.needsUpdate = true;
    trimInst.instanceMatrix.needsUpdate = true;
    wallInst.computeBoundingSphere();
    trimInst.computeBoundingSphere();
    s.add(wallInst, trimInst);

    // 8 Framed Oil Paintings
    const halfT = 4.5 / 2 + 0.065;
    this.addFramedPainting(gridToWorld(12, 0).x, 2.55, gridToWorld(12, 0).z + halfT, 0, 'ALPHA SHERU', '#2c110d', '#0d0605', 'lion', goldMat);
    this.addFramedPainting(gridToWorld(10, 7).x, 2.55, gridToWorld(10, 7).z + halfT, 0, 'ROYAL CROWN', '#141a2b', '#090b12', 'crown', goldMat);
    this.addFramedPainting(gridToWorld(14, 7).x, 2.55, gridToWorld(14, 7).z + halfT, 0, 'BLOOD MOON', '#210a0c', '#090506', 'moon', goldMat);
    this.addFramedPainting(gridToWorld(7, 20).x + halfT, 2.55, gridToWorld(7, 20).z, Math.PI / 2, '₹500 CR EMPIRE', '#0e2418', '#060e09', 'crest', goldMat);
    this.addFramedPainting(gridToWorld(17, 20).x - halfT, 2.55, gridToWorld(17, 20).z, -Math.PI / 2, 'SHERU ANCESTOR', '#281b0e', '#0d0905', 'lion', goldMat);
    this.addFramedPainting(gridToWorld(17, 10).x + halfT, 2.55, gridToWorld(17, 10).z, Math.PI / 2, 'GOLD VAULT', '#1e180a', '#090704', 'crown', goldMat);
    this.addFramedPainting(gridToWorld(19, 8).x - halfT, 2.55, gridToWorld(19, 8).z, -Math.PI / 2, 'ROYAL HILL', '#1c0b0e', '#080405', 'moon', goldMat);
    this.addFramedPainting(gridToWorld(5, 14).x + halfT, 2.55, gridToWorld(5, 14).z, Math.PI / 2, 'THE BOSS', '#23160d', '#0a0704', 'lion', goldMat);

    // Pooled Dynamic Chandelier Lights (3 moving PBR lights instead of 13 permanent = HUGE mobile FPS gain!)
    const poolCount = 3;
    for (let i = 0; i < poolCount; i++) {
      const pl = new THREE.PointLight(0xffb755, 0, 17);
      s.add(pl);
      this.pooledLights.push(pl);
    }

    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffb366,
      transparent: true,
      opacity: 0.042,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const crimsonConeMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.048,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const warmPoolMat = new THREE.MeshBasicMaterial({
      map: this.sheruTex.floorPool,
      color: 0xffb454,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const crimsonPoolMat = new THREE.MeshBasicMaterial({
      map: this.sheruTex.floorPool,
      color: 0xdc2626,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe29e });
    const bloodBulbMat = new THREE.MeshBasicMaterial({ color: 0xff6b6b });
    const torusGeo = new THREE.TorusGeometry(0.7, 0.05, 6, 16);
    const bulbGeo = new THREE.SphereGeometry(0.16, 8, 6);
    const coneGeo = new THREE.ConeGeometry(2.5, 3.85, 12, 1, true);
    const floorPoolGeo = new THREE.PlaneGeometry(7.6, 7.6);

    const lampCoords: Array<[number, number]> = [
      [12, 12], [12, 21], [12, 3], [2.5, 2.5], [21.5, 2.5],
      [2.5, 9], [21.5, 9], [2.5, 15], [21.5, 15], [2.5, 21],
      [21.5, 21], [6, 12], [18, 12],
    ];
    lampCoords.forEach(([cx, cz], idx) => {
      const p = gridToWorld(cx, cz);
      const isBloodRoom = idx === 0 || idx === 3;
      const color = isBloodRoom ? 0xdc2626 : 0xffb755;
      const baseIntensity = isBloodRoom ? 1.85 : 1.05;

      const ch = new THREE.Mesh(torusGeo, goldMat);
      ch.rotation.x = Math.PI / 2;
      ch.position.set(p.x, 4.28, p.z);
      s.add(ch);
      const bulb = new THREE.Mesh(bulbGeo, isBloodRoom ? bloodBulbMat : bulbMat);
      bulb.position.set(p.x, 4.18, p.z);
      s.add(bulb);
      const cone = new THREE.Mesh(coneGeo, isBloodRoom ? crimsonConeMat : coneMat);
      cone.position.set(p.x, 2.22, p.z);
      s.add(cone);

      // Zero-cost bloom halo sprite around every chandelier
      const haloMat = new THREE.SpriteMaterial({
        map: this.sheruTex.glowHalo,
        color,
        transparent: true,
        opacity: isBloodRoom ? 0.52 : 0.44,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(2.5, 2.5, 1);
      halo.position.set(p.x, 4.14, p.z);
      s.add(halo);

      // Baked glowing light pool directly on the marble beneath every chandelier
      const pool = new THREE.Mesh(floorPoolGeo, isBloodRoom ? crimsonPoolMat : warmPoolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(p.x, 0.032, p.z);
      s.add(pool);

      this.chandeliers.push({
        x: p.x,
        z: p.z,
        color,
        baseIntensity,
        phase: idx * 1.73,
        speed: 3.5 + (idx % 4) * 1.9,
        halo,
        pool,
      });
    });

    // Floating Atmospheric Dust Motes
    const dustCount = this.isMobile ? 140 : 340;
    const dPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dPos[i * 3] = (Math.random() - 0.5) * GRID_W * 4.5 * 0.88;
      dPos[i * 3 + 1] = 0.4 + Math.random() * 3.9;
      dPos[i * 3 + 2] = (Math.random() - 0.5) * GRID_H * 4.5 * 0.88;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    this.dustPoints = new THREE.Points(
      dGeo,
      new THREE.PointsMaterial({ color: 0xe6c896, size: 0.06, transparent: true, opacity: 0.4 })
    );
    s.add(this.dustPoints);

    // Fluted Atrium Marble Pillars
    const pillarMat = new THREE.MeshStandardMaterial({
      map: marble.map,
      color: 0xeae2d2,
      roughness: 0.25,
      metalness: 0.08,
    });
    for (const [px, pz] of [[9, 9], [15, 9], [9, 15], [15, 15]]) {
      const w = gridToWorld(px, pz);
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.37, 4.8, 16), pillarMat);
      pil.position.set(w.x, 2.4, w.z);
      pil.castShadow = !this.isSoftwareGl;
      pil.receiveShadow = true;
      s.add(pil);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, 0.95), goldMat);
      plinth.position.set(w.x, 0.16, w.z);
      s.add(plinth);
      this.nav.addCollider(w.x, w.z, 0.5, 0.5);
    }

    // Central Atrium Royal Monument Shrine (framed portrait of Sheru Bhai on marble plinth!)
    const hall = gridToWorld(12, 12);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, 2.5), pillarMat);
    ped.position.set(hall.x, 0.575, hall.z);
    s.add(ped);
    const pedTrim = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.16, 2.68), goldMat);
    pedTrim.position.set(hall.x, 1.2, hall.z);
    s.add(pedTrim);
    const shrineFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.25, 0.16), goldMat);
    shrineFrame.position.set(hall.x, 2.4, hall.z);
    s.add(shrineFrame);
    const shrineTex = makeArtPaintingTex('SHERU MAHAL', '#2a0909', '#080404', 'lion', this.maxAniso, this.isMobile);
    const shrineArtMat = new THREE.MeshStandardMaterial({ map: shrineTex, roughness: 0.4 });
    const shrineFront = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.98), shrineArtMat);
    shrineFront.position.set(hall.x, 2.4, hall.z + 0.09);
    const shrineBack = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.98), shrineArtMat);
    shrineBack.position.set(hall.x, 2.4, hall.z - 0.09);
    shrineBack.rotation.y = Math.PI;
    s.add(shrineFront, shrineBack);
    this.nav.addCollider(hall.x, hall.z, 1.35, 1.35);

    // Royal Banquet Table
    const wood = makeWoodMaps(this.maxAniso, this.isMobile);
    const woodMat = new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normalMap, roughness: 0.5 });
    const banq = gridToWorld(12, 2.5);
    const bTable = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.92, 1.65), woodMat);
    bTable.position.set(banq.x, 0.46, banq.z);
    s.add(bTable);
    this.nav.addCollider(banq.x, banq.z, 3.5, 0.92);

    // Sleek White & Gold Hypercar in Showroom
    const show = gridToWorld(2.3, 9.2);
    const carBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.65, 2.75, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.25, metalness: 0.35 })
    );
    carBase.position.set(show.x, 0.08, show.z);
    s.add(carBase);
    const carPaint = new THREE.MeshStandardMaterial({
      color: 0xf6f2e8,
      roughness: 0.14,
      metalness: 0.32,
      envMapIntensity: 1.4,
    });
    const carBody = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.56, 4.18), carPaint);
    carBody.position.set(show.x, 0.58, show.z);
    s.add(carBody);
    const carCabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.48, 2.02),
      new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.08, metalness: 0.92, envMapIntensity: 1.6 })
    );
    carCabin.position.set(show.x, 1.06, show.z - 0.12);
    s.add(carCabin);
    const carSpoiler = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 0.38), goldMat);
    carSpoiler.position.set(show.x, 1.08, show.z - 1.88);
    s.add(carSpoiler);
    const wheelGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.28, 12);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111114 });
    for (const [wx, wz] of [[-1.06, -1.32], [1.06, -1.32], [-1.06, 1.32], [1.06, 1.32]]) {
      const wh = new THREE.Mesh(wheelGeo, wheelMat);
      wh.rotation.z = Math.PI / 2;
      wh.position.set(show.x + wx, 0.44, show.z + wz);
      s.add(wh);
    }
    this.nav.addCollider(show.x, show.z, 1.55, 2.4);

    // Gold Vault Bullion Pyramid
    const vPos = gridToWorld(2.5, 2.5);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 3 - row; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 1.42), goldMat);
        bar.position.set(vPos.x - 0.8 + i * 0.8 + row * 0.4, 0.18 + row * 0.36, vPos.z);
        s.add(bar);
      }
    }
    this.nav.addCollider(vPos.x, vPos.z, 1.35, 0.95);

    // Executive Office Desk + Glowing Laptop
    const offPos = gridToWorld(21.5, 8.2);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.92, 1.28), woodMat);
    desk.position.set(offPos.x, 0.46, offPos.z);
    s.add(desk);
    const laptopScreen = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.03), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    laptopScreen.position.set(offPos.x, 1.12, offPos.z - 0.1);
    s.add(laptopScreen);
    this.nav.addCollider(offPos.x, offPos.z, 1.52, 0.78);

    // Master Suite King Bed
    const bedPos = gridToWorld(21.5, 1.8);
    const bedBase = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.65, 2.85), woodMat);
    bedBase.position.set(bedPos.x, 0.325, bedPos.z);
    s.add(bedBase);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.34, 2.65), new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.85 }));
    mattress.position.set(bedPos.x, 0.82, bedPos.z);
    s.add(mattress);
    this.nav.addCollider(bedPos.x, bedPos.z, 1.4, 1.55);

    // Kitchen Marble Island
    const kitPos = gridToWorld(21.5, 14.5);
    const island = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.0, 1.35), pillarMat);
    island.position.set(kitPos.x, 0.5, kitPos.z);
    s.add(island);
    this.nav.addCollider(kitPos.x, kitPos.z, 1.42, 0.78);

    // Armory Crates
    const armPos = gridToWorld(2.2, 14.5);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.4, 1.62), woodMat);
    crate.position.set(armPos.x, 0.7, armPos.z);
    s.add(crate);
    this.nav.addCollider(armPos.x, armPos.z, 1.12, 0.92);

    // Shimmering Indoor Pool
    const poolPos = gridToWorld(21.5, 21.5);
    const poolRim = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.14, 5.65), pillarMat);
    poolRim.position.set(poolPos.x, 0.07, poolPos.z);
    s.add(poolRim);
    this.poolWaterMat = new THREE.MeshStandardMaterial({
      color: 0x0c4a6e,
      emissive: 0x0369a1,
      emissiveIntensity: 0.42,
      roughness: 0.08,
      metalness: 0.35,
      envMapIntensity: 1.5,
    });
    const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(5.15, 5.15), this.poolWaterMat);
    poolWater.rotation.x = -Math.PI / 2;
    poolWater.position.set(poolPos.x, 0.16, poolPos.z);
    s.add(poolWater);
    this.nav.addCollider(poolPos.x, poolPos.z, 2.75, 2.75);

    // 8 Animated Double-Door Wardrobes
    this.wardrobeDoors = [];
    for (const wb of WARDROBES) {
      const wp = gridToWorld(wb.tx, wb.tz);
      const wg = new THREE.Group();
      wg.position.set(wp.x, 0, wp.z);
      wg.rotation.y = wb.rot;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.82, 3.1, 0.16), woodMat);
      back.position.set(0, 1.55, -0.55);
      wg.add(back);
      const sL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.1, 1.15), woodMat);
      sL.position.set(-0.84, 1.55, 0);
      wg.add(sL);
      const sR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.1, 1.15), woodMat);
      sR.position.set(0.84, 1.55, 0);
      wg.add(sR);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.2, 1.22), goldMat);
      top.position.set(0, 3.15, 0);
      wg.add(top);

      const hingeL = new THREE.Group();
      hingeL.position.set(-0.78, 1.55, 0.55);
      const dL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.95, 0.08), woodMat);
      dL.position.set(0.38, 0, 0);
      hingeL.add(dL);
      wg.add(hingeL);

      const hingeR = new THREE.Group();
      hingeR.position.set(0.78, 1.55, 0.55);
      const dR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.95, 0.08), woodMat);
      dR.position.set(-0.38, 0, 0);
      hingeR.add(dR);
      wg.add(hingeR);

      this.wardrobeDoors.push({ wb, hingeL, hingeR, openAmt: 0 });
      s.add(wg);
      this.nav.addCollider(wp.x, wp.z, 0.96, 0.68);
    }

    // South Exit Double Gate
    const gPos = gridToWorld(12, 23);
    this.gateMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0x450a0a,
      emissiveIntensity: 0.6,
      metalness: 0.65,
      roughness: 0.3,
    });
    this.gateLeftMesh = new THREE.Mesh(new THREE.BoxGeometry(2.15, 4.2, 0.32), this.gateMat);
    this.gateLeftMesh.position.set(gPos.x - 1.075, 2.1, gPos.z + 1.95);
    s.add(this.gateLeftMesh);
    this.gateRightMesh = new THREE.Mesh(new THREE.BoxGeometry(2.15, 4.2, 0.32), this.gateMat);
    this.gateRightMesh.position.set(gPos.x + 1.075, 2.1, gPos.z + 1.95);
    s.add(this.gateRightMesh);
    this.gateLight = new THREE.PointLight(0xef4444, 2.2, 14);
    this.gateLight.position.set(gPos.x, 3.2, gPos.z + 0.6);
    s.add(this.gateLight);
    this.gateHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sheruTex.glowHalo,
        color: 0xef4444,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.gateHalo.scale.set(4.6, 4.6, 1);
    this.gateHalo.position.set(gPos.x, 2.8, gPos.z + 0.9);
    s.add(this.gateHalo);
    this.nav.addCollider(gPos.x, gPos.z + 1.95, 2.25, 0.28, true);

    this.nav.bakeNavGrid();

    // Exact photorealistic multi-angle Sheru Bhai actor with real boss walk & horror lunge
    this.sheru.actor = createSheruCharacter(this.sheruTex.contactShadow, this.maxAniso, this.isMobile);
    s.add(this.sheru.actor.group);
  }

  private clearInteractables() {
    for (const it of this.interactables) this.gameScene.remove(it.mesh);
    this.interactables = [];
  }

  private addItem(tx: number, tz: number, color: number, label: string, type: InteractableItem['type']) {
    const w = gridToWorld(tx, tz);
    const grp = new THREE.Group();
    grp.position.set(w.x, 1.25, w.z);

    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.4, 0),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.05,
        metalness: 0.82,
        roughness: 0.14,
      })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.04, 6, 20),
      new THREE.MeshBasicMaterial({ color })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.95;

    // Zero-cost bloom halo + luminous floor pool instead of expensive per-item PointLight!
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sheruTex.glowHalo,
        color,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    halo.scale.set(2.15, 2.15, 1);

    const floorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshBasicMaterial({
        map: this.sheruTex.floorPool,
        color,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.y = -1.21;

    grp.add(gem, ring, halo, floorGlow);
    this.gameScene.add(grp);
    this.interactables.push({ x: w.x, z: w.z, tx, tz, label, type, mesh: grp, done: false });
  }

  private setupMission(idx: number) {
    this.clearInteractables();
    const gPos = gridToWorld(12, 23);
    this.gateMat.color.setHex(0x7f1d1d);
    this.gateMat.emissive.setHex(0x450a0a);
    this.gateLight.color.setHex(0xef4444);
    (this.gateHalo.material as THREE.SpriteMaterial).color.setHex(0xef4444);
    this.gateLeftMesh.position.x = gPos.x - 1.075;
    this.gateRightMesh.position.x = gPos.x + 1.075;

    this.missionState = {
      name: idx === 0 ? 'Black Money Audit' : idx === 1 ? 'Viral Reels Shoot' : 'VIP Auction Heist',
      ledgers: 0, chai: false, stamped: false,
      hasLens: false, photos: 0, uploaded: false,
      relics: 0, placed: false, switchHit: false, exitReady: false,
    };

    if (idx === 0) {
      this.addItem(1, 4, 0xf5c542, 'Gold Ledger #1 (Vault)', 'ledger');
      this.addItem(21, 10, 0xf5c542, 'Gold Ledger #2 (Office)', 'ledger');
      this.addItem(20, 19, 0xf5c542, 'Gold Ledger #3 (Pool Deck)', 'ledger');
      this.addItem(22, 16, 0x38bdf8, 'Gold-Leaf Chai (Kitchen)', 'chai');
      this.addItem(9, 21, 0x22c55e, 'Stamp ₹500 Cr Receipt', 'stamp');
    } else if (idx === 1) {
      this.addItem(22, 4, 0x38bdf8, 'Diamond Camera Lens (Suite)', 'lens');
      this.addItem(4, 9, 0xf5c542, 'Snap Photo: Gold Hypercar', 'photo');
      this.addItem(12, 15, 0xf5c542, 'Snap Photo: Atrium Shrine', 'photo');
      this.addItem(1, 4, 0xf5c542, 'Snap Photo: Gold Bullion Vault', 'photo');
      this.addItem(21, 10, 0x22c55e, 'Upload Reels (Office Wi-Fi)', 'upload');
    } else {
      this.addItem(22, 4, 0xf5c542, 'Golden Crown (Master Suite)', 'relic');
      this.addItem(12, 4, 0x38bdf8, 'Diamond Shades (Banquet Hall)', 'relic');
      this.addItem(4, 9, 0xf5c542, 'Hypercar Key (Showroom)', 'relic');
      this.addItem(12, 15, 0xa855f7, 'Place VIP Items on Atrium Podium', 'podium');
      this.addItem(22, 16, 0x22c55e, 'Pull Gate Override (Kitchen)', 'switch');
    }
  }

  private getObjectiveText(): { main: string; sub: string } {
    const ms = this.missionState;
    if (ms.exitReady) {
      return { main: 'Escape through the South Gate!', sub: 'Sprint to the glowing green foyer exit!' };
    }
    if (this.selectedMission === 0) {
      if (ms.ledgers < 3 || !ms.chai) {
        return { main: `Ledgers ${ms.ledgers}/3 · Gold Chai ${ms.chai ? 'Done' : '0/1'}`, sub: 'Search Vault, Office, Pool & Kitchen.' };
      }
      return { main: 'Stamp ₹500 Cr Receipt at Reception', sub: 'Head back to the South Entrance Foyer.' };
    }
    if (this.selectedMission === 1) {
      if (!ms.hasLens) return { main: 'Find Diamond Lens (Master Suite NE)', sub: 'Check the north-east bedroom wing.' };
      if (ms.photos < 3) return { main: `Snap Evidence Photos ${ms.photos}/3`, sub: 'Hypercar, Atrium Shrine & Gold Vault.' };
      return { main: 'Upload Footage at Office Wi-Fi (East)', sub: 'Head to Sheru Bhai’s executive office.' };
    }
    if (ms.relics < 3) return { main: `Collect VIP Items ${ms.relics}/3`, sub: 'Crown (NE), Shades (N), Key (Showroom W).' };
    if (!ms.placed) return { main: 'Place Items on Atrium Podium', sub: 'Return to the central hall.' };
    return { main: 'Pull Gate Override Switch (East Kitchen)', sub: 'Then sprint south to escape.' };
  }

  // Public UI API
  public enterStudioMenu() {
    SFX.init();
    SFX.startAmbience();
    this.mode = 'menu';
    this.showcaseZoom = false;
    this.showcaseHorror = false;
    this.showcaseUserYaw = 0;
    this.setCameraForShowcase(false);
    this.camera.position.copy(this.showcaseCamTargetPos);
    this.camera.lookAt(this.showcaseCamTargetLook);
    this.camRigGroup.visible = false;
    this.torchGroup.visible = false;
    this.emitSnapshot();
  }

  public selectMission(idx: number) {
    this.selectedMission = idx;
    this.emitSnapshot();
  }

  public speakSampleDialogue() {
    const pick = SHERU_DIALOGUES.spotted[this.dialogueIdx % SHERU_DIALOGUES.spotted.length];
    this.dialogueIdx++;
    this.showcaseRoarAmt = 0.85;
    SFX.speakDialogue(pick.spoken, true, true, pick.style);
  }

  public speakCutsceneLine(idx: number) {
    const entry = CUTSCENE[idx];
    if (entry && entry.spoken) {
      SFX.speakDialogue(entry.spoken, Boolean(entry.isSheru), true, entry.style);
      if (entry.isSheru) this.showcaseRoarAmt = 0.9;
    }
  }

  public startCutscene() {
    SFX.init();
    this.mode = 'cutscene';
    this.showcaseHorror = false;
    this.showcaseUserYaw = 0;
    this.speakCutsceneLine(0);
    this.emitSnapshot();
  }

  public toggleShowcaseHorror() {
    this.showcaseHorror = !this.showcaseHorror;
    if (this.showcaseHorror) {
      this.showcaseRoarAmt = 1.0;
      SFX.roar(0.8);
      this.speakSampleDialogue();
    }
    this.emitSnapshot();
  }

  public toggleShowcaseZoom() {
    this.showcaseZoom = !this.showcaseZoom;
    this.setCameraForShowcase(this.showcaseZoom);
    this.emitSnapshot();
  }

  public startGame() {
    SFX.init();
    SFX.startAmbience();
    SFX.stopSpeech();
    this.setupMission(this.selectedMission);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.gameScene, this.camera);
    }

    this.camera.fov = 74;
    this.camera.updateProjectionMatrix();

    const sp = gridToWorld(12, 21);
    this.player.x = sp.x;
    this.player.z = sp.z;
    this.player.vx = 0;
    this.player.vz = 0;
    this.player.y = 1.74;
    this.player.yaw = 0;
    this.player.pitch = 0;
    this.player.roll = 0;
    this.player.aimYaw = 0;
    this.player.aimPitch = 0;
    this.player.lookVelYaw = 0;
    this.player.lookVelPitch = 0;
    this.player.stamina = 100;
    this.player.flashCd = 0;
    this.player.flashAnim = 0;
    this.player.hiding = false;
    this.player.hideSpot = null;
    this.player.bobAmt = 0;
    this.player.torchOn = true;

    this.torchGroup.visible = true;
    this.torchCore.intensity = 7.6;
    this.torchConeMesh.visible = true;
    this.camRigGroup.visible = true;

    const ss = gridToWorld(12, 4);
    this.sheru.x = ss.x;
    this.sheru.z = ss.z;
    this.sheru.yaw = 0;
    this.sheru.stun = 0;
    this.sheru.path = [];
    this.sheru.pathT = 0;
    this.sheru.runPhase = 0;
    this.sheru.roarAmt = 0;
    this.sheru.actor.group.position.set(ss.x, 0, ss.z);
    this.sheru.actor.facingYaw = 0;

    this.elapsed = 0;
    this.danger = 0;
    this.sheruChasing = false;
    this.stalkLineTimer = 8;
    this.won = false;
    this.mode = 'playing';
    this.mobileSprint = false;
    this.joyDx = 0;
    this.joyDy = 0;

    this.showSub('Chintu: "Gate lock ho gaya! Sheru Bhai aa raha hai... mission poora karke bhaago!"', 4);
    this.emitSnapshot();
  }

  public pauseGame() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    SFX.stopSpeech();
    if (document.pointerLockElement) document.exitPointerLock();
    this.emitSnapshot();
  }

  public resumeGame() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.lastFrame = performance.now();
    this.emitSnapshot();
  }

  public returnToMenu() {
    if (document.pointerLockElement) document.exitPointerLock();
    SFX.stopSpeech();
    this.danger = 0;
    this.enterStudioMenu();
  }

  public setBrightness(val: number) {
    this.brightness = val;
    this.ambientLight.intensity = 0.16 * (val / 100);
    this.renderer.toneMappingExposure = 1.18 * (0.85 + 0.15 * (val / 100));
    this.emitSnapshot();
  }

  public toggleGraphics() {
    this.highGfx = !this.highGfx;
    this.renderer.shadowMap.enabled = this.highGfx && !this.isSoftwareGl;
    this.torchCore.castShadow = this.highGfx && !this.isSoftwareGl;
    const targetDpr = this.isSoftwareGl
      ? 1
      : this.highGfx
      ? Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 1.75)
      : Math.min(window.devicePixelRatio || 1, 1.0);
    this.currentDpr = targetDpr;
    this.renderer.setPixelRatio(this.currentDpr);
    this.emitSnapshot();
  }

  public toggleMinimap() {
    this.showMinimap = !this.showMinimap;
    this.emitSnapshot();
  }

  public toggleMute() {
    SFX.init();
    SFX.toggleMute();
    this.emitSnapshot();
  }

  public toggleTorch() {
    SFX.init();
    this.player.torchOn = !this.player.torchOn;
    this.torchConeMesh.visible = this.player.torchOn;
    this.emitSnapshot();
  }

  public triggerFlash() {
    SFX.init();
    if (this.mode !== 'playing' || this.player.flashCd > 0 || this.player.hiding) return;
    this.player.flashCd = 8;
    this.player.flashAnim = 0.25;
    SFX.flash();
    this.onFlashFx?.();
    const d = Math.hypot(this.sheru.x - this.player.x, this.sheru.z - this.player.z);
    if (d < 17 && this.nav.hasLOS(this.player.x, this.player.z, this.sheru.x, this.sheru.z)) {
      this.sheru.stun = 3.8;
      this.sheru.roarAmt = 0.9;
      this.showSub(SHERU_DIALOGUES.stunned.subtitle, 3.2);
      SFX.speakDialogue(SHERU_DIALOGUES.stunned.spoken, true, true, SHERU_DIALOGUES.stunned.style);
    }
    this.emitSnapshot();
  }

  public triggerHide() {
    SFX.init();
    if (this.mode !== 'playing') return;
    if (this.player.hiding) {
      this.player.hiding = false;
      this.player.hideSpot = null;
      SFX.door();
      this.showSub('Stepped out of wardrobe.', 1.4);
      this.emitSnapshot();
      return;
    }
    for (const wb of WARDROBES) {
      const p = gridToWorld(wb.tx, wb.tz);
      if (Math.hypot(p.x - this.player.x, p.z - this.player.z) < 3.4) {
        this.player.hiding = true;
        this.player.hideSpot = wb;
        SFX.door();
        this.showSub(`Hiding inside ${wb.label}. Press H to exit.`, 2.4);
        this.emitSnapshot();
        return;
      }
    }
  }

  public triggerInteract() {
    SFX.init();
    if (this.mode !== 'playing' || this.player.hiding) return;
    if (this.missionState.exitReady) {
      const gPos = gridToWorld(12, 23);
      if (Math.hypot(gPos.x - this.player.x, gPos.z + 1.4 - this.player.z) < 3.8) {
        SFX.pickup();
        this.finishGame(true);
        return;
      }
    }
    for (const it of this.interactables) {
      if (!it.done && Math.hypot(it.x - this.player.x, it.z - this.player.z) < 3.4) {
        this.handleInteract(it);
        return;
      }
    }
  }

  private handleInteract(it: InteractableItem) {
    const ms = this.missionState;
    if (this.selectedMission === 0) {
      if (it.type === 'ledger') { ms.ledgers++; this.doneItem(it); }
      else if (it.type === 'chai') { ms.chai = true; this.player.stamina = 100; this.doneItem(it); this.showSub('Gold-Leaf Chai! Stamina restored to 100%.', 2.2); }
      else if (it.type === 'stamp') {
        if (ms.ledgers < 3 || !ms.chai) { this.showSub('Collect 3 Ledgers & Gold Chai first!', 2.2); return; }
        ms.stamped = true; ms.exitReady = true; this.unlockExitGate(); this.doneItem(it);
        this.showSub('Receipt stamped! South Main Gate is sliding open!', 3.6);
      }
    } else if (this.selectedMission === 1) {
      if (it.type === 'lens') { ms.hasLens = true; this.doneItem(it); this.showSub('Diamond Lens equipped! Snap 3 evidence photos.', 2.2); }
      else if (it.type === 'photo') {
        if (!ms.hasLens) { this.showSub('Find the Diamond Lens in Master Suite (NE) first!', 2.2); return; }
        SFX.flash(); this.onFlashFx?.(); ms.photos++; this.doneItem(it);
      } else if (it.type === 'upload') {
        if (ms.photos < 3) { this.showSub('Snap all 3 evidence photos first!', 2.2); return; }
        ms.uploaded = true; ms.exitReady = true; this.unlockExitGate(); this.doneItem(it);
        this.showSub('Reels uploaded! Sprint to the South Gate!', 3.6);
      }
    } else {
      if (it.type === 'relic') { ms.relics++; this.doneItem(it); }
      else if (it.type === 'podium') {
        if (ms.relics < 3) { this.showSub('Find Crown, Shades & Car Key first!', 2.2); return; }
        ms.placed = true; this.doneItem(it); this.showSub('Placed on Podium! Pull Gate Override Switch in East Kitchen.', 3.2);
      } else if (it.type === 'switch') {
        if (!ms.placed) { this.showSub('Place VIP items on Atrium Podium first!', 2.2); return; }
        ms.switchHit = true; ms.exitReady = true; this.unlockExitGate(); this.doneItem(it);
        this.showSub('Gate unlocked! Sprint south to escape Sheru Mahal!', 3.6);
      }
    }
    this.emitSnapshot();
  }

  private unlockExitGate() {
    SFX.gateUnlock();
    this.gateMat.color.setHex(0x16a34a);
    this.gateMat.emissive.setHex(0x064e3b);
    this.gateLight.color.setHex(0x22c55e);
    (this.gateHalo.material as THREE.SpriteMaterial).color.setHex(0x22c55e);
  }

  private doneItem(it: InteractableItem) {
    it.done = true;
    this.gameScene.remove(it.mesh);
    SFX.pickup();
  }

  private showSub(text: string, sec = 3.2) {
    this.subtitle = text;
    this.subTimer = sec;
  }

  private triggerJumpscare() {
    this.mode = 'jumpscare';
    this.jumpTimer = 1.45;
    this.sheru.roarAmt = 1.0;
    SFX.jumpscareBlast();
    SFX.speakDialogue(SHERU_DIALOGUES.caught.spoken, true, true, SHERU_DIALOGUES.caught.style);
    if (document.pointerLockElement) document.exitPointerLock();
    this.emitSnapshot();
  }

  private finishGame(won: boolean) {
    this.won = won;
    this.mode = 'ended';
    this.danger = 0;
    SFX.setAmbienceDanger(0);
    if (document.pointerLockElement) document.exitPointerLock();
    this.emitSnapshot();
  }

  private computeSheruFlashlightExposure(): number {
    if (!this.player.torchOn) return 0.14;
    _toSheru.set(this.sheru.x - this.player.x, 0, this.sheru.z - this.player.z);
    const dist = _toSheru.length();
    if (dist < 0.01) return 1;
    _toSheru.multiplyScalar(1 / dist);
    this.camera.getWorldDirection(_camDir);
    _camDir.y = 0;
    _camDir.normalize();
    const dot = _camDir.dot(_toSheru);
    const cone = Math.max(0, (dot - 0.55) / 0.45);
    const distFade = Math.max(0, 1 - dist / 28);
    return Math.min(1, 0.18 + cone * distFade * 1.15);
  }

  private updateSheruAI(dt: number) {
    if (this.sheru.roarCd > 0) this.sheru.roarCd -= dt;
    if (this.sheru.roarAmt > 0) this.sheru.roarAmt = Math.max(0, this.sheru.roarAmt - dt * 0.75);
    const actor = this.sheru.actor;

    const dxCam = this.camera.position.x - this.sheru.x;
    const dzCam = this.camera.position.z - this.sheru.z;
    const angleToPlayer = Math.atan2(dxCam, dzCam);

    if (this.sheru.stun > 0) {
      this.sheru.stun -= dt;
      actor.group.position.set(this.sheru.x, 0, this.sheru.z);
      actor.facingYaw = lerpAngle(actor.facingYaw, angleToPlayer, 1 - Math.exp(-8 * dt));
      actor.update(dt, {
        time: this.elapsed,
        speed: 0,
        chasing: false,
        horrorMode: false,
        stunned: true,
        speaking: SFX.isSheruSpeaking(),
        brightness: 1.0,
        danger: 0.25,
        fogDensity: FOG_DENSITY,
        cameraPos: this.camera.position,
      });
      return;
    }

    const dist = Math.hypot(this.player.x - this.sheru.x, this.player.z - this.sheru.z);
    const sees =
      !this.player.hiding &&
      dist < 28 &&
      this.nav.hasLOS(this.sheru.x, this.sheru.z, this.player.x, this.player.z, 0.28);

    this.sheruChasing = sees;

    // Expressive Hindi voice dialogues ("Arban tarban!", "Tadban tadban!")
    if (sees && this.sheru.roarCd <= 0) {
      SFX.roar(0.95);
      this.sheru.roarAmt = 1.0;
      const line = SHERU_DIALOGUES.spotted[this.dialogueIdx % SHERU_DIALOGUES.spotted.length];
      this.dialogueIdx++;
      this.showSub(line.subtitle, 3.6);
      SFX.speakDialogue(line.spoken, true, true, line.style);
      this.sheru.roarCd = 9.5;
      this.stalkLineTimer = 11;
    } else if (!sees && dist < 24) {
      this.stalkLineTimer -= dt;
      if (this.stalkLineTimer <= 0) {
        const line = SHERU_DIALOGUES.stalking[this.dialogueIdx % SHERU_DIALOGUES.stalking.length];
        this.dialogueIdx++;
        this.showSub(line.subtitle, 3.2);
        SFX.speakDialogue(line.spoken, true, false, line.style);
        this.stalkLineTimer = 11 + Math.random() * 6;
      }
    }

    this.sheru.pathT -= dt;
    if (this.sheru.pathT <= 0 || this.sheru.path.length === 0) {
      this.sheru.pathT = sees ? 0.35 : 1.1;
      if (this.player.hiding) {
        let rx = 12; let rz = 12;
        for (let i = 0; i < 12; i++) {
          const tx = 1 + Math.floor(Math.random() * (GRID_W - 2));
          const tz = 1 + Math.floor(Math.random() * (GRID_H - 2));
          if (MAP[tz][tx] === 0) { rx = tx; rz = tz; break; }
        }
        const target = gridToWorld(rx, rz);
        this.sheru.path = this.nav.findPath(this.sheru.x, this.sheru.z, target.x, target.z);
      } else {
        this.sheru.path = this.nav.findPath(this.sheru.x, this.sheru.z, this.player.x, this.player.z);
      }
    }

    const speed = sees ? 6.25 : 3.4;
    let target = this.sheru.path[0];
    if (sees && dist < 8.5 && this.nav.hasLOS(this.sheru.x, this.sheru.z, this.player.x, this.player.z, 0.56)) {
      target = { x: this.player.x, z: this.player.z };
    }

    let moving = false;
    if (target) {
      const dx = target.x - this.sheru.x;
      const dz = target.z - this.sheru.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.55 && this.sheru.path.length) this.sheru.path.shift();
      else if (d > 0.06) {
        this.sheru.x += (dx / d) * speed * dt;
        this.sheru.z += (dz / d) * speed * dt;
        const moveYaw = Math.atan2(dx, dz);
        this.sheru.yaw = lerpAngle(this.sheru.yaw, moveYaw, 1 - Math.exp(-9.5 * dt));
        moving = true;
      }
    }

    this.nav.resolveCollisions(this.sheru, 0.58, false);
    actor.group.position.set(this.sheru.x, 0, this.sheru.z);
    actor.facingYaw = sees
      ? lerpAngle(this.sheru.yaw, angleToPlayer, 0.45)
      : this.sheru.yaw;

    actor.update(dt, {
      time: this.elapsed,
      speed: moving ? speed : 0,
      chasing: sees,
      horrorMode: sees,
      stunned: false,
      speaking: SFX.isSheruSpeaking(),
      brightness: this.computeSheruFlashlightExposure(),
      danger: this.danger,
      fogDensity: FOG_DENSITY,
      cameraPos: this.camera.position,
    });

    if (moving && dist < 21) {
      this.sheru.stepT -= dt;
      if (this.sheru.stepT <= 0) {
        SFX.step(Math.max(0.03, (1 - dist / 21) * 0.22), sees);
        this.sheru.stepT = sees ? 0.28 : 0.56;
      }
    }

    if (!this.player.hiding && dist < 1.65) {
      this.triggerJumpscare();
    }
  }

  private drawMinimap() {
    const c = this.minimapCanvas;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const sz = c.width / GRID_W;
    ctx.clearRect(0, 0, c.width, c.height);

    for (let z = 0; z < GRID_H; z++) {
      for (let x = 0; x < GRID_W; x++) {
        ctx.fillStyle = MAP[z][x] === 1 ? '#3e301e' : '#14110d';
        ctx.fillRect(x * sz, z * sz, sz, sz);
      }
    }
    ctx.fillStyle = 'rgba(203, 213, 225, 0.55)';
    for (const wb of WARDROBES) {
      ctx.fillRect((wb.tx + 0.25) * sz, (wb.tz + 0.25) * sz, sz * 0.5, sz * 0.5);
    }
    for (const it of this.interactables) {
      if (!it.done) {
        ctx.fillStyle = '#f5c542';
        ctx.beginPath();
        ctx.arc((it.tx + 0.5) * sz, (it.tz + 0.5) * sz, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = this.missionState.exitReady ? '#22c55e' : '#ef4444';
    ctx.fillRect(11.6 * sz, 23.4 * sz, sz * 1.8, sz * 0.8);

    const sg = worldToGrid(this.sheru.x, this.sheru.z);
    ctx.fillStyle = '#ff3838';
    ctx.beginPath();
    ctx.arc((sg.tx + 0.5) * sz, (sg.tz + 0.5) * sz, 4, 0, Math.PI * 2);
    ctx.fill();

    const pg = worldToGrid(this.player.x, this.player.z);
    const px = (pg.tx + 0.5) * sz;
    const py = (pg.tz + 0.5) * sz;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-this.player.yaw);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-5, -10);
    ctx.lineTo(5, -10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(px, py, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  private tick() {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
    this.lastFrame = now;

    if (this.mode === 'disclaimer' || this.mode === 'menu' || this.mode === 'cutscene') {
      const t = now * 0.001;
      if (this.showcaseDust) this.showcaseDust.rotation.y += dt * 0.05;
      this.showcaseLight.intensity = 2.8 + Math.sin(t * 7.2) * 0.28 + (Math.random() > 0.96 ? -0.9 : 0);
      if (this.showcaseRoarAmt > 0) this.showcaseRoarAmt = Math.max(0, this.showcaseRoarAmt - dt * 0.65);

      // Subtle eerie breathing & parallax camera shift (user can drag to orbit 360°!)
      const swayX = this.showcaseParallaxX * 0.72;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.showcaseCamTargetPos.x + swayX, 5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.showcaseCamTargetPos.y + Math.sin(t * 1.4) * 0.03, 5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.showcaseCamTargetPos.z, 5, dt);
      this.camera.lookAt(this.showcaseCamTargetLook);

      // Exact 360° rotatable Sheru Bhai showcase: front / boss walk / side / back / horror lunge!
      this.showcaseSheru.facingYaw = THREE.MathUtils.damp(
        this.showcaseSheru.facingYaw,
        this.showcaseUserYaw,
        8,
        dt
      );
      this.showcaseSheru.update(dt, {
        time: t,
        speed: this.showcaseHorror ? 5.6 : this.mode === 'menu' ? 2.6 : 0,
        chasing: this.showcaseHorror,
        horrorMode: this.showcaseHorror,
        stunned: false,
        speaking: SFX.isSheruSpeaking(),
        brightness: 0.96,
        danger: this.showcaseHorror ? 0.65 : 0.08,
        fogDensity: 0.058,
        cameraPos: this.camera.position,
      });

      this.renderer.render(this.showcaseScene, this.camera);
      this.scheduleNextFrame();
      return;
    }

    if (this.mode === 'jumpscare') {
      this.jumpTimer -= dt;
      // Full-screen violently shaking roaring Sheru Bhai horror jumpscare rendered in App.tsx!
      if (this.jumpTimer <= 0) {
        this.finishGame(false);
      }
      this.scheduleNextFrame();
      return;
    }

    if (this.mode === 'playing') {
      this.elapsed += dt;
      if (this.subTimer > 0) {
        this.subTimer -= dt;
        if (this.subTimer <= 0) this.subtitle = '';
      }

      if (this.player.flashCd > 0) this.player.flashCd = Math.max(0, this.player.flashCd - dt);
      if (this.player.flashAnim > 0) this.player.flashAnim = Math.max(0, this.player.flashAnim - dt);
      this.camFlashMat.emissiveIntensity =
        this.player.flashAnim > 0 ? 4.8 : this.player.flashCd === 0 ? 0.55 : 0.05;

      // Adaptive mobile resolution governor — keeps phones smooth even during heavy chases!
      if (!this.isSoftwareGl && this.isMobile) {
        this.frameTimeAvg += (dt * 1000 - this.frameTimeAvg) * 0.08;
        this.dprCheckTimer += dt;
        if (this.dprCheckTimer > 1.5) {
          this.dprCheckTimer = 0;
          if (this.frameTimeAvg > 31 && this.currentDpr > 0.85) {
            this.currentDpr = Math.max(0.8, this.currentDpr - 0.15);
            this.renderer.setPixelRatio(this.currentDpr);
          } else if (this.frameTimeAvg < 18 && this.currentDpr < 1.2) {
            this.currentDpr = Math.min(1.2, this.currentDpr + 0.1);
            this.renderer.setPixelRatio(this.currentDpr);
          }
        }
      }

      // Smart 3-Light Chandelier Pool: pick the 3 nearest chandeliers around the player
      if (this.lampScratch.length !== this.chandeliers.length) {
        this.lampScratch = this.chandeliers.map((node) => ({ node, d2: 0 }));
      }
      for (let i = 0; i < this.lampScratch.length; i++) {
        const n = this.lampScratch[i].node;
        const dx = n.x - this.player.x;
        const dz = n.z - this.player.z;
        this.lampScratch[i].d2 = dx * dx + dz * dz;
      }
      this.lampScratch.sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < this.pooledLights.length; i++) {
        const pl = this.pooledLights[i];
        const entry = this.lampScratch[i];
        if (entry) {
          const fl = entry.node;
          const wave = Math.sin(this.elapsed * fl.speed + fl.phase);
          const sputter = Math.random() > 0.99 ? 0.28 : 1.0;
          pl.color.setHex(fl.color);
          pl.position.set(fl.x, 4.05, fl.z);
          pl.intensity = fl.baseIntensity * (0.82 + wave * 0.18) * sputter;
        }
      }

      // Smooth touch-look glide inertia
      if (Math.abs(this.player.lookVelYaw) > 0.0001 || Math.abs(this.player.lookVelPitch) > 0.0001) {
        this.player.yaw += this.player.lookVelYaw;
        this.player.pitch = Math.max(-1.2, Math.min(1.2, this.player.pitch + this.player.lookVelPitch));
        const dampLook = Math.exp(-18 * dt);
        this.player.lookVelYaw *= dampLook;
        this.player.lookVelPitch *= dampLook;
      }

      let mx = 0; let mz = 0;
      if (!this.player.hiding) {
        if (this.keys.has('w') || this.keys.has('arrowup')) mz -= 1;
        if (this.keys.has('s') || this.keys.has('arrowdown')) mz += 1;
        if (this.keys.has('a') || this.keys.has('arrowleft')) mx -= 1;
        if (this.keys.has('d') || this.keys.has('arrowright')) mx += 1;
        if (Math.abs(this.joyDx) > 0.04 || Math.abs(this.joyDy) > 0.04) {
          mx += this.joyDx;
          mz += this.joyDy;
        }
      }

      const rawMag = Math.hypot(mx, mz);
      const moving = rawMag > 0.06;
      const wantsSprint = this.keys.has('shift') || this.mobileSprint;
      const sprinting = wantsSprint && moving && this.player.stamina > 3;
      this.player.stamina = sprinting
        ? Math.max(0, this.player.stamina - 26 * dt)
        : Math.min(100, this.player.stamina + 18 * dt);

      // Subtle dynamic FOV punch while sprinting
      const targetFov = sprinting ? 81 : 74;
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7.5, dt);
        this.camera.updateProjectionMatrix();
      }

      // Silky exponential velocity momentum (snappy responsive feel with physical weight!)
      let targetVx = 0;
      let targetVz = 0;
      let strafeInput = 0;
      if (moving) {
        const clamped = Math.min(1, rawMag);
        const nx = mx / rawMag;
        const nz = mz / rawMag;
        strafeInput = nx * clamped;
        const spd = (sprinting ? 8.35 : 5.2) * clamped;
        const s = Math.sin(this.player.yaw);
        const c = Math.cos(this.player.yaw);
        targetVx = (nx * c + nz * s) * spd;
        targetVz = (-nx * s + nz * c) * spd;
      }

      const accel = moving ? 16 : 12;
      this.player.vx = THREE.MathUtils.damp(this.player.vx, targetVx, accel, dt);
      this.player.vz = THREE.MathUtils.damp(this.player.vz, targetVz, accel, dt);

      const speedNow = Math.hypot(this.player.vx, this.player.vz);
      if (speedNow > 0.04) {
        this.player.x += this.player.vx * dt;
        this.player.z += this.player.vz * dt;
        this.nav.resolveCollisions(this.player, 0.55, this.missionState.exitReady);
        this.player.bob += dt * (sprinting ? 13.8 : 8.8) * Math.min(1, speedNow / 4.2);
        this.player.bobAmt = THREE.MathUtils.damp(this.player.bobAmt, sprinting ? 1.15 : 0.72, 10, dt);
        this.player.stepT -= dt;
        if (this.player.stepT <= 0) {
          SFX.step(sprinting ? 0.075 : 0.055, false);
          this.player.stepT = sprinting ? 0.28 : 0.45;
        }
      } else {
        this.player.bobAmt = THREE.MathUtils.damp(this.player.bobAmt, 0, 9, dt);
      }

      // Subtle camera strafe roll banking for fluid modern FPS feel
      const targetRoll = -strafeInput * (sprinting ? 0.032 : 0.018);
      this.player.roll = THREE.MathUtils.damp(this.player.roll, targetRoll, 11, dt);

      const bobY = Math.sin(this.player.bob) * 0.058 * this.player.bobAmt;
      const bobX = Math.cos(this.player.bob * 0.5) * 0.022 * this.player.bobAmt;

      this.camera.position.set(
        this.player.x + Math.cos(this.player.yaw) * bobX,
        this.player.hiding ? 1.48 : 1.74 + bobY,
        this.player.z - Math.sin(this.player.yaw) * bobX
      );
      this.camera.rotation.set(this.player.pitch, this.player.yaw, this.player.roll);

      this.player.aimYaw = lerpAngle(this.player.aimYaw, this.player.yaw, Math.min(1, dt * 15));
      this.player.aimPitch = THREE.MathUtils.damp(this.player.aimPitch, this.player.pitch, 15, dt);
      this.torchGroup.position.copy(this.camera.position);
      this.torchGroup.rotation.set(
        this.player.aimPitch + bobY * 0.22,
        this.player.aimYaw + bobX * 0.45,
        0,
        'YXZ'
      );

      const sDist = Math.hypot(this.sheru.x - this.player.x, this.sheru.z - this.player.z);
      this.danger = Math.max(0, Math.min(1, 1 - (sDist - 2.2) / 16));
      SFX.setAmbienceDanger(this.danger);

      const flicker =
        this.player.torchOn && this.danger > 0.4 && Math.random() < this.danger * 0.18 ? 0.18 : 1.0;
      this.torchCore.intensity = this.player.torchOn ? 7.6 * flicker : 0;
      this.torchConeMesh.visible = this.player.torchOn && flicker > 0.5;

      this.camRigGroup.position.set(
        0.32 + Math.cos(this.player.bob * 0.5) * 0.015 * this.player.bobAmt,
        -0.25 + Math.sin(this.player.bob) * 0.018 * this.player.bobAmt + this.player.flashAnim * 0.08,
        -0.46 + this.player.flashAnim * 0.14
      );

      if (this.dustPoints) this.dustPoints.rotation.y += dt * 0.012;

      for (const wd of this.wardrobeDoors) {
        const p = gridToWorld(wd.wb.tx, wd.wb.tz);
        const near = Math.hypot(p.x - this.player.x, p.z - this.player.z) < 3.6;
        const targetOpen = near && !this.player.hiding ? 1.25 : 0;
        wd.openAmt = THREE.MathUtils.damp(wd.openAmt, targetOpen, 7, dt);
        wd.hingeL.rotation.y = -wd.openAmt;
        wd.hingeR.rotation.y = wd.openAmt;
      }

      if (this.missionState.exitReady) {
        const gPos = gridToWorld(12, 23);
        this.gateLeftMesh.position.x = THREE.MathUtils.damp(this.gateLeftMesh.position.x, gPos.x - 2.45, 3, dt);
        this.gateRightMesh.position.x = THREE.MathUtils.damp(this.gateRightMesh.position.x, gPos.x + 2.45, 3, dt);
      }

      this.poolWaterMat.emissiveIntensity = 0.32 + Math.sin(this.elapsed * 2.5) * 0.14;
      for (const it of this.interactables) {
        if (!it.done) {
          it.mesh.rotation.y += dt * 1.9;
          _tmpVec.set(it.x, 1.25 + Math.sin(this.elapsed * 3 + it.x) * 0.14, it.z);
          it.mesh.position.copy(_tmpVec);
        }
      }

      this.updatePrompts();
      this.updateSheruAI(dt);

      if (this.danger > 0.22) {
        this.hbTimer -= dt;
        if (this.hbTimer <= 0) {
          SFX.heartbeat(this.danger);
          this.hbTimer = 0.92 - this.danger * 0.54;
        }
      }

      if (this.showMinimap) {
        this.minimapTimer += dt;
        if (this.minimapTimer >= 0.07) {
          this.minimapTimer = 0;
          this.drawMinimap();
        }
      }

      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.09) {
        this.hudEmitTimer = 0;
        this.emitSnapshot();
      }
    }

    this.renderer.render(this.gameScene, this.camera);
    this.scheduleNextFrame();
  }

  private updatePrompts() {
    let txt = '';
    this.nearWardrobe = false;
    if (this.player.hiding) {
      txt = 'Hiding · Press [H] to step out';
      this.nearWardrobe = true;
    } else {
      for (const wb of WARDROBES) {
        const p = gridToWorld(wb.tx, wb.tz);
        if (Math.hypot(p.x - this.player.x, p.z - this.player.z) < 3.4) {
          this.nearWardrobe = true;
          break;
        }
      }
      if (this.missionState.exitReady) {
        const g = gridToWorld(12, 23);
        if (Math.hypot(g.x - this.player.x, g.z + 1.4 - this.player.z) < 3.8) {
          txt = 'Press [E] to Escape Sheru Mahal!';
        }
      }
      if (!txt) {
        for (const it of this.interactables) {
          if (!it.done && Math.hypot(it.x - this.player.x, it.z - this.player.z) < 3.4) {
            txt = `Press [E] · ${it.label}`;
            break;
          }
        }
      }
      if (!txt && this.nearWardrobe) {
        txt = 'Press [H] · Hide in Wardrobe';
      }
    }
    this.prompt = txt;
  }

  private emitSnapshot() {
    const obj = this.getObjectiveText();
    this.onSnapshot({
      mode: this.mode,
      selectedMission: this.selectedMission,
      elapsed: this.elapsed,
      stamina: this.player.stamina,
      flashCd: this.player.flashCd,
      torchOn: this.player.torchOn,
      hiding: this.player.hiding,
      nearWardrobe: this.nearWardrobe,
      pointerLocked: this.pointerLocked,
      danger: this.danger,
      objTitle: this.missionState.name,
      objMain: obj.main,
      objSub: obj.sub,
      prompt: this.prompt,
      subtitle: this.subtitle,
      won: this.won,
      muted: SFX.muted,
      highGfx: this.highGfx,
      brightness: this.brightness,
      showMinimap: this.showMinimap,
      showcaseHorror: this.showcaseHorror,
      showcaseZoom: this.showcaseZoom,
      sheruDist: Math.round(Math.hypot(this.sheru.x - this.player.x, this.sheru.z - this.player.z)),
      sheruChasing: this.sheruChasing,
      exitReady: this.missionState.exitReady,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    SFX.stopAmbience();
    SFX.stopSpeech();

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    document.removeEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.removeEventListener('click', this.onCanvasClickBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    SFX.disposeVoiceCache();
    this.showcaseSheru.dispose();
    this.sheru.actor.dispose();
    this.envMapTex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
