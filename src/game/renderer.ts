import * as THREE from 'three';
import {
  ArenaCollider,
  ArenaDefinition,
  BallSkinId,
  EnemyRole,
  EnemyState,
  GameMode,
  GauntletRing,
  GrapplePreview,
  GrappleScreenProjection,
  PlayerState,
  PowerUpOrb,
  PowerUpType,
  ProjectileState,
  RemotePlayerState,
  ShockwaveEvent,
  Vec3,
} from './types';
import { ARENAS, ILIOS_WELL_PIT_HALF } from './arena';
import { BOSS_SHOCKWAVE_RADIUS, BOSS_SHOCKWAVE_TELEGRAPH } from './ai';

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface EnemyVisual {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  shieldMesh?: THREE.Mesh;
  telegraphLine: THREE.Line;
  shockwaveTelegraphGroup?: THREE.Group;
  hpBg: THREE.Mesh;
  hpFill: THREE.Mesh;
}

interface PowerUpVisual {
  group: THREE.Group;
  core: THREE.Mesh;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
}

interface RemotePlayerVisual {
  group: THREE.Group;
  ballMesh: THREE.Mesh;
  ballMat: THREE.MeshStandardMaterial;
  cyberWireShell: THREE.Mesh;
  fireballShell: THREE.Mesh;
  fireballMat: THREE.MeshBasicMaterial;
  shieldMesh: THREE.Mesh;
  grappleBeam: THREE.Mesh;
  grappleAnchor: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelTex: THREE.CanvasTexture;
  callsign: string;
  skin: BallSkinId;
}

interface SkinStyleConfig {
  metalness: number;
  roughness: number;
  idleEmissive: string;
  idleEmissiveIntensity: number;
  idleLightColor: string;
  trailColor: string;
  wireframeOverlay: boolean;
}

const SKIN_STYLES: Record<BallSkinId, SkinStyleConfig> = {
  titanium: {
    metalness: 0.78,
    roughness: 0.24,
    idleEmissive: '#0ea5e9',
    idleEmissiveIntensity: 0.34,
    idleLightColor: '#22D3EE',
    trailColor: '#22D3EE',
    wireframeOverlay: false,
  },
  carbon: {
    metalness: 0.36,
    roughness: 0.56,
    idleEmissive: '#ea580c',
    idleEmissiveIntensity: 0.45,
    idleLightColor: '#F97316',
    trailColor: '#F97316',
    wireframeOverlay: false,
  },
  'merry-gold': {
    metalness: 0.58,
    roughness: 0.22,
    idleEmissive: '#14b8a6',
    idleEmissiveIntensity: 0.32,
    idleLightColor: '#FACC15',
    trailColor: '#14b8a6',
    wireframeOverlay: false,
  },
  'cyber-neon': {
    metalness: 0.7,
    roughness: 0.2,
    idleEmissive: '#a855f7',
    idleEmissiveIntensity: 0.65,
    idleLightColor: '#a855f7',
    trailColor: '#a855f7',
    wireframeOverlay: true,
  },
};

function createDeckTexture(theme: 'colosseum' | 'ilios' | 'lijiang'): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (theme === 'ilios') {
    // Cyber-Aegean pearl-cobalt marble tiles
    ctx.fillStyle = '#14223b';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.08)';
    for (let x = 0; x < size; x += 128) {
      for (let y = 0; y < size; y += 128) {
        if (((x + y) / 128) % 2 === 0) ctx.fillRect(x, y, 128, 128);
      }
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 2;
  } else if (theme === 'lijiang') {
    // Nocturnal jade-slate courtyard tiles with warm gold/rose seams
    ctx.fillStyle = '#0d161f';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.2)';
    ctx.lineWidth = 2;
  } else {
    ctx.fillStyle = '#0d1322';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.lineWidth = 2;
  }

  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Micro corner crosshairs
  ctx.fillStyle =
    theme === 'ilios'
      ? 'rgba(250, 204, 21, 0.48)'
      : theme === 'lijiang'
        ? 'rgba(251, 113, 133, 0.45)'
        : 'rgba(34, 211, 238, 0.35)';
  for (let x = 0; x < size; x += step * 2) {
    for (let y = 0; y < size; y += step * 2) {
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 4;
  return tex;
}

function createHazardStripTexture(primary: string, dark = '#070b14'): THREE.CanvasTexture {
  const w = 256;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = primary;
  for (let x = -32; x < w + 32; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 14, h);
    ctx.lineTo(x + 26, 0);
    ctx.lineTo(x + 12, 0);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

function createBallSkinTexture(skin: BallSkinId): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (skin === 'titanium') {
    // Titanium Overwatch: brushed titanium armor + crisp cyan energy trim
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.5, '#cbd5e1');
    grad.addColorStop(1, '#475569');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Brushed metallic grain
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    // Tactical armor plates
    ctx.fillStyle = '#334155';
    for (let x = 0; x < w; x += 64) {
      ctx.fillRect(x + 5, 22, 54, 82);
      ctx.fillRect(x + 5, 152, 54, 82);
    }

    // Equatorial Overwatch cyan stripe
    ctx.fillStyle = '#22D3EE';
    ctx.fillRect(0, 117, w, 22);

    // Subtle orange tactical accents
    ctx.fillStyle = '#F97316';
    for (let x = 0; x < w; x += 128) {
      ctx.fillRect(x + 28, 0, 10, h);
    }

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 113, w, 30);
  } else if (skin === 'carbon') {
    // Fireball Carbon: matte woven black carbon fiber + molten orange core vents
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(0, 0, w, h);

    // Carbon weave checker
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = (x / 16 + y / 8) % 2 === 0 ? '#161e2c' : '#0f141e';
        ctx.fillRect(x, y, 8, 8);
      }
    }

    // Molten orange core equatorial fissure
    const fireGrad = ctx.createLinearGradient(0, 110, 0, 146);
    fireGrad.addColorStop(0, '#ea580c');
    fireGrad.addColorStop(0.5, '#facc15');
    fireGrad.addColorStop(1, '#ea580c');
    ctx.fillStyle = fireGrad;
    ctx.fillRect(0, 118, w, 20);

    // Molten meridian heat vents
    ctx.fillStyle = '#F97316';
    for (let x = 0; x < w; x += 128) {
      ctx.fillRect(x + 22, 0, 14, h);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + 26, 0, 6, h);
      ctx.fillStyle = '#F97316';
    }

    ctx.strokeStyle = '#05070d';
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 114, w, 28);
  } else if (skin === 'merry-gold') {
    // Going Merry Gold: pearl white hull + royal gold + ocean teal stripes!
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    // Subtle pearl panel plates
    ctx.fillStyle = '#e2e8f0';
    for (let x = 0; x < w; x += 64) {
      ctx.fillRect(x + 4, 24, 56, 76);
      ctx.fillRect(x + 4, 156, 56, 76);
    }

    // Ocean teal twin racing stripes
    ctx.fillStyle = '#14b8a6';
    ctx.fillRect(0, 102, w, 14);
    ctx.fillRect(0, 140, w, 14);

    // Royal gold equatorial crown band
    const goldGrad = ctx.createLinearGradient(0, 116, 0, 140);
    goldGrad.addColorStop(0, '#d97706');
    goldGrad.addColorStop(0.5, '#fde047');
    goldGrad.addColorStop(1, '#d97706');
    ctx.fillStyle = goldGrad;
    ctx.fillRect(0, 116, w, 24);

    // Gold meridian ribs
    for (let x = 0; x < w; x += 128) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 24, 0, 14, h);
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(x + 28, 0, 6, h);
    }
  } else {
    // Cyber Neon: deep obsidian + electric violet & cyan circuit grid
    ctx.fillStyle = '#070914';
    ctx.fillRect(0, 0, w, h);

    // Circuit grid lines
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 3;
    for (let x = 0; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Electric cyan equatorial pulse band
    ctx.fillStyle = '#22D3EE';
    ctx.fillRect(0, 119, w, 18);

    // Violet energy nodes
    ctx.fillStyle = '#e879f9';
    for (let x = 0; x < w; x += 64) {
      ctx.fillRect(x - 4, 60, 8, 8);
      ctx.fillRect(x - 4, 188, 8, 8);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createRampGeometry(col: Extract<ArenaCollider, { kind: 'box' }>): THREE.BufferGeometry {
  const { min, max, ramp } = col;
  const geom = new THREE.BufferGeometry();
  const r = ramp!;

  // Corner top heights supporting both X-axis and Z-axis ramps:
  // (min.x, min.z)=y00, (max.x, min.z)=y10, (min.x, max.z)=y01, (max.x, max.z)=y11
  const yLow = r.dir === 1 ? r.yLow : r.yHigh;
  const yHigh = r.dir === 1 ? r.yHigh : r.yLow;
  const y00 = r.axis === 'x' ? yLow : yLow;
  const y10 = r.axis === 'x' ? yHigh : yLow;
  const y01 = r.axis === 'x' ? yLow : yHigh;
  const y11 = r.axis === 'x' ? yHigh : yHigh;
  const yBot = min.y;

  const verts = new Float32Array([
    // Top sloped surface
    min.x, y00, min.z,
    max.x, y11, max.z,
    max.x, y10, min.z,

    min.x, y00, min.z,
    min.x, y01, max.z,
    max.x, y11, max.z,

    // North side (z = min.z)
    min.x, yBot, min.z,
    max.x, y10, min.z,
    max.x, yBot, min.z,
    min.x, yBot, min.z,
    min.x, y00, min.z,
    max.x, y10, min.z,

    // South side (z = max.z)
    min.x, yBot, max.z,
    max.x, yBot, max.z,
    max.x, y11, max.z,
    min.x, yBot, max.z,
    max.x, y11, max.z,
    min.x, y01, max.z,

    // East side (x = max.x)
    max.x, yBot, min.z,
    max.x, y10, min.z,
    max.x, y11, max.z,
    max.x, yBot, min.z,
    max.x, y11, max.z,
    max.x, yBot, max.z,

    // West side (x = min.x)
    min.x, yBot, min.z,
    min.x, yBot, max.z,
    min.x, y01, max.z,
    min.x, yBot, min.z,
    min.x, y01, max.z,
    min.x, y00, min.z,
  ]);

  geom.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geom.computeVertexNormals();
  return geom;
}

function createCallsignTexture(callsign: string, accent = '#22D3EE'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Pill background
  ctx.fillStyle = 'rgba(5, 8, 18, 0.84)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  const x = 14;
  const y = 10;
  const w = 228;
  const h = 44;
  const r = 12;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px "Chakra Petch", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(callsign.slice(0, 14).toUpperCase(), canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function disposeObjectResources(obj: THREE.Object3D): void {
  // NEVER call .geometry.dispose() on THREE.Sprite instances — Three.js shares a single
  // module-global BufferGeometry across all Sprite objects! Only dispose per-sprite material.
  if (obj instanceof THREE.Sprite) {
    if (obj.material) {
      obj.material.dispose();
    }
    return;
  }
  const meshLike = obj as THREE.Mesh | THREE.Line | THREE.Points;
  if (meshLike.geometry) {
    meshLike.geometry.dispose();
  }
  if (meshLike.material) {
    if (Array.isArray(meshLike.material)) {
      meshLike.material.forEach((m) => m.dispose());
    } else {
      meshLike.material.dispose();
    }
  }
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    disposeObjectResources(obj);
  });
  group.clear();
}

export class ArenaRenderer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  // Dynamic arena container
  private arenaGroup: THREE.Group;
  private arenaTextures: THREE.Texture[] = [];
  private currentArena: ArenaDefinition;
  private currentSkin: BallSkinId = 'titanium';
  private skinTextures = new Map<BallSkinId, THREE.CanvasTexture>();

  // Player visuals
  private ballGroup: THREE.Group;
  private ballMesh: THREE.Mesh;
  private ballMat: THREE.MeshStandardMaterial;
  private cyberWireShell: THREE.Mesh;
  private fireballShell: THREE.Mesh;
  private fireballShellMat: THREE.MeshBasicMaterial;
  private shieldMesh: THREE.Mesh;
  private shieldMat: THREE.MeshBasicMaterial;
  private ballLight: THREE.PointLight;
  private trailMeshes: THREE.Mesh[] = [];
  private trailHistory: { pos: THREE.Vector3; fireball: boolean }[] = [];

  // Grapple visuals
  private grappleBeam: THREE.Mesh;
  private grappleBeamMat: THREE.MeshBasicMaterial;
  private grappleAnchorRing: THREE.Mesh;
  private grapplePreviewMarker: THREE.Mesh;

  // Trajectory Arc Predictor (Sandbox Trainer)
  private trajectoryBeads: THREE.Mesh[] = [];
  private trajectoryLandingRing: THREE.Mesh;

  // Dynamic pools
  private enemyVisuals = new Map<number, EnemyVisual>();
  private powerUpVisuals = new Map<number, PowerUpVisual>();
  private remoteVisuals = new Map<string, RemotePlayerVisual>();
  private projectileMeshes = new Map<number, THREE.Mesh>();
  private shockwaveMeshes = new Map<number, THREE.Group>();
  private sparks: SparkParticle[] = [];
  private sparkGeom: THREE.OctahedronGeometry;

  // Gauntlet rings & ghost
  private gauntletGroup: THREE.Group;
  private ringVisuals: { torus: THREE.Mesh; mat: THREE.MeshBasicMaterial; inner: THREE.Mesh }[] = [];
  private ghostGroup: THREE.Group;
  private ghostTrailMeshes: THREE.Mesh[] = [];
  private ghostHistory: THREE.Vector3[] = [];

  // Ambient abyss motes
  private motes: THREE.Points;

  // Smooth spring camera state
  private camPos = new THREE.Vector3(0, 7, 30);
  private camLook = new THREE.Vector3(0, 2, 18);
  private currentFov = 72;
  private shakeIntensity = 0;

  // Reusable math objects
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();
  private tmpProj = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    container: HTMLElement,
    initialArena: ArenaDefinition = ARENAS['neo-colosseum'],
    initialSkin: BallSkinId = 'titanium'
  ) {
    this.container = container;
    this.currentArena = initialArena;
    this.currentSkin = initialSkin;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(initialArena.fogColor);
    this.scene.fog = new THREE.FogExp2(initialArena.fogColor, 0.008);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.2, 260);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.sparkGeom = new THREE.OctahedronGeometry(0.14, 0);

    this.setupLighting();

    this.arenaGroup = new THREE.Group();
    this.scene.add(this.arenaGroup);
    this.gauntletGroup = new THREE.Group();
    this.scene.add(this.gauntletGroup);

    this.loadArena(initialArena);
    this.motes = this.buildStarfieldAndMotes();

    // Build Player Wrecking Ball
    this.ballGroup = new THREE.Group();
    const skinTex = this.getOrCreateSkinTexture(initialSkin);
    const style = SKIN_STYLES[initialSkin];
    this.ballMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      metalness: style.metalness,
      roughness: style.roughness,
      emissive: new THREE.Color(style.idleEmissive),
      emissiveIntensity: style.idleEmissiveIntensity,
    });
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(1.05, 28, 22), this.ballMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.receiveShadow = true;
    this.ballGroup.add(this.ballMesh);

    // Cyber Neon wireframe overlay shell
    this.cyberWireShell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.11, 2),
      new THREE.MeshBasicMaterial({
        color: '#a855f7',
        wireframe: true,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.cyberWireShell.visible = style.wireframeOverlay;
    this.ballGroup.add(this.cyberWireShell);

    // Fireball blazing aura shell
    this.fireballShellMat = new THREE.MeshBasicMaterial({
      color: '#F97316',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: false,
    });
    this.fireballShell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.36, 2),
      this.fireballShellMat
    );
    this.ballGroup.add(this.fireballShell);

    // Adaptive Shield hex dome
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: '#34D399',
      transparent: true,
      opacity: 0,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 1), this.shieldMat);
    this.ballGroup.add(this.shieldMesh);

    // Dynamic point light on ball
    this.ballLight = new THREE.PointLight(style.idleLightColor, 3.5, 16);
    this.ballGroup.add(this.ballLight);
    this.scene.add(this.ballGroup);

    // Trail spheres behind ball
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#22D3EE',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), mat);
      m.visible = false;
      this.scene.add(m);
      this.trailMeshes.push(m);
    }

    // Grapple energy tether beam
    this.grappleBeamMat = new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
    });
    this.grappleBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 1, 8),
      this.grappleBeamMat
    );
    this.grappleBeam.visible = false;
    this.scene.add(this.grappleBeam);

    // Glowing anchor ring where grapple latches
    this.grappleAnchorRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.65, 0.1, 8, 20),
      new THREE.MeshBasicMaterial({
        color: '#22D3EE',
        blending: THREE.AdditiveBlending,
      })
    );
    this.grappleAnchorRing.visible = false;
    this.scene.add(this.grappleAnchorRing);

    // Crisp 3D glowing diamond lock-on preview marker on exact surface
    this.grapplePreviewMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.56, 4),
      new THREE.MeshBasicMaterial({
        color: '#22D3EE',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthTest: false,
      })
    );
    this.grapplePreviewMarker.visible = false;
    this.scene.add(this.grapplePreviewMarker);

    // Live Trajectory Arc Predictor beads (Sandbox Trainer)
    const beadGeom = new THREE.SphereGeometry(0.22, 8, 6);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#22D3EE',
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const bead = new THREE.Mesh(beadGeom, mat);
      bead.visible = false;
      this.scene.add(bead);
      this.trajectoryBeads.push(bead);
    }
    this.trajectoryLandingRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.09, 8, 24),
      new THREE.MeshBasicMaterial({
        color: '#34D399',
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.trajectoryLandingRing.rotation.x = Math.PI * 0.5;
    this.trajectoryLandingRing.visible = false;
    this.scene.add(this.trajectoryLandingRing);

    // Ghost replay visual
    this.ghostGroup = new THREE.Group();
    const ghostOuter = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.06, 1),
      new THREE.MeshBasicMaterial({
        color: '#34D399',
        wireframe: true,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
      })
    );
    const ghostCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 14, 12),
      new THREE.MeshBasicMaterial({
        color: '#22D3EE',
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
      })
    );
    this.ghostGroup.add(ghostOuter, ghostCore);
    this.ghostGroup.visible = false;
    this.scene.add(this.ghostGroup);

    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.38, 8, 6),
        new THREE.MeshBasicMaterial({
          color: '#34D399',
          transparent: true,
          opacity: 0.25 * (1 - i / 8),
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.visible = false;
      this.scene.add(m);
      this.ghostTrailMeshes.push(m);
    }

    window.addEventListener('resize', this.handleResize);
  }

  private getOrCreateSkinTexture(skin: BallSkinId): THREE.CanvasTexture {
    let tex = this.skinTextures.get(skin);
    if (!tex) {
      tex = createBallSkinTexture(skin);
      this.skinTextures.set(skin, tex);
    }
    return tex;
  }

  public setBallSkin(skin: BallSkinId): void {
    this.currentSkin = skin;
    const style = SKIN_STYLES[skin];
    this.ballMat.map = this.getOrCreateSkinTexture(skin);
    this.ballMat.metalness = style.metalness;
    this.ballMat.roughness = style.roughness;
    this.ballMat.emissive.set(style.idleEmissive);
    this.ballMat.emissiveIntensity = style.idleEmissiveIntensity;
    this.ballMat.needsUpdate = true;
    this.cyberWireShell.visible = style.wireframeOverlay;
  }

  public loadArena(arena: ArenaDefinition): void {
    this.currentArena = arena;
    this.scene.background = new THREE.Color(arena.fogColor);
    this.scene.fog = new THREE.FogExp2(arena.fogColor, 0.0078);

    for (const tex of this.arenaTextures) {
      tex.dispose();
    }
    this.arenaTextures = [];

    disposeGroup(this.arenaGroup);
    disposeGroup(this.gauntletGroup);
    this.ringVisuals = [];

    this.buildArenaGeometry(arena);
    this.buildGauntletRings(arena.gauntletRings);
  }

  /** Projects a 3D world point to 2D viewport percentages for the dynamic HUD grapple reticle */
  public projectWorldToScreen(point: Vec3): GrappleScreenProjection {
    this.camera.updateMatrixWorld();
    this.tmpProj.set(point.x, point.y, point.z).project(this.camera);
    const inFront = this.tmpProj.z >= -1 && this.tmpProj.z <= 1;
    const x = (this.tmpProj.x * 0.5 + 0.5) * 100;
    const y = (-this.tmpProj.y * 0.5 + 0.5) * 100;
    const onScreen = inFront && x >= 3 && x <= 97 && y >= 4 && y <= 96;
    return { x, y, visible: onScreen };
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#5ce1f6', '#0c1224', 0.95);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight('#f0f9ff', 1.48);
    dir.position.set(24, 42, 22);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 5;
    dir.shadow.camera.far = 115;
    const d = 42;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);

    const cyanCenter = new THREE.PointLight('#22D3EE', 7.5, 44);
    cyanCenter.position.set(0, 12, 0);
    this.scene.add(cyanCenter);

    const eastOrange = new THREE.PointLight('#F97316', 5.5, 38);
    eastOrange.position.set(25, 10, 0);
    this.scene.add(eastOrange);

    const westEmerald = new THREE.PointLight('#34D399', 5.5, 38);
    westEmerald.position.set(-25, 10, 0);
    this.scene.add(westEmerald);

    const abyss = new THREE.PointLight('#0ea5e9', 11, 75);
    abyss.position.set(0, -14, 0);
    this.scene.add(abyss);
  }

  private buildArenaGeometry(arena: ArenaDefinition): void {
    const theme = arena.theme;
    const deckTex = createDeckTexture(theme);
    const hazardTex = createHazardStripTexture(
      theme === 'ilios' ? '#FACC15' : theme === 'lijiang' ? '#FB7185' : '#F97316'
    );
    this.arenaTextures.push(deckTex, hazardTex);

    const deckMat = new THREE.MeshStandardMaterial({
      map: deckTex,
      roughness: theme === 'ilios' ? 0.36 : 0.45,
      metalness: theme === 'ilios' ? 0.35 : 0.45,
    });
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: theme === 'lijiang' ? '#1e1624' : theme === 'ilios' ? '#1d3252' : '#152036',
      roughness: 0.36,
      metalness: 0.55,
      emissive: theme === 'lijiang' ? '#3b0d1b' : '#071a26',
      emissiveIntensity: 0.45,
    });
    const rampMat = new THREE.MeshStandardMaterial({
      color: '#182844',
      roughness: 0.32,
      metalness: 0.5,
      emissive: '#0c293a',
      emissiveIntensity: 0.5,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: theme === 'ilios' ? '#cbd5e1' : theme === 'lijiang' ? '#1f1626' : '#131d30',
      roughness: theme === 'ilios' ? 0.42 : 0.35,
      metalness: theme === 'ilios' ? 0.25 : 0.65,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: theme === 'lijiang' ? '#3a1420' : theme === 'ilios' ? '#1e3a5f' : '#17253d',
      roughness: 0.25,
      metalness: 0.7,
      emissive: arena.accentColor,
      emissiveIntensity: 0.32,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: theme === 'ilios' ? '#e2e8f0' : theme === 'lijiang' ? '#2b1622' : '#152238',
      roughness: theme === 'ilios' ? 0.35 : 0.28,
      metalness: theme === 'ilios' ? 0.28 : 0.72,
    });
    const towerMat = new THREE.MeshStandardMaterial({
      color: theme === 'ilios' ? '#cbd5e1' : theme === 'lijiang' ? '#281320' : '#101b2e',
      roughness: 0.26,
      metalness: theme === 'ilios' ? 0.35 : 0.75,
    });

    const primaryTrimMat = new THREE.MeshBasicMaterial({ color: arena.accentColor });
    const secondaryTrimMat = new THREE.MeshBasicMaterial({ color: arena.secondaryColor });
    const hazardMat = new THREE.MeshBasicMaterial({ map: hazardTex });

    for (const col of arena.colliders) {
      if (col.kind === 'box') {
        if (col.ramp) {
          const geom = createRampGeometry(col);
          const mesh = new THREE.Mesh(geom, rampMat);
          mesh.receiveShadow = true;
          mesh.castShadow = true;
          this.arenaGroup.add(mesh);
          continue;
        }

        const sx = col.max.x - col.min.x;
        const sy = col.max.y - col.min.y;
        const sz = col.max.z - col.min.z;
        const mat =
          col.material === 'deck'
            ? deckMat
            : col.material === 'bridge'
              ? bridgeMat
              : col.material === 'accent'
                ? accentMat
                : wallMat;

        const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
        mesh.position.set(
          (col.min.x + col.max.x) * 0.5,
          (col.min.y + col.max.y) * 0.5,
          (col.min.z + col.max.z) * 0.5
        );
        mesh.castShadow = col.material !== 'deck';
        mesh.receiveShadow = true;
        this.arenaGroup.add(mesh);

        // Glowing neon danger edge trim + striped hazard warning strips around decks & void bridges!
        if (col.material === 'deck' || col.material === 'bridge') {
          const edgeBox = new THREE.BoxGeometry(sx + 0.05, 0.16, sz + 0.05);
          const edges = new THREE.EdgesGeometry(edgeBox);
          edgeBox.dispose();
          const line = new THREE.LineSegments(
            edges,
            new THREE.LineBasicMaterial({
              color: col.material === 'bridge' ? arena.secondaryColor : arena.accentColor,
              transparent: true,
              opacity: 0.85,
            })
          );
          line.position.set(mesh.position.x, col.max.y + 0.04, mesh.position.z);
          this.arenaGroup.add(line);

          // Neon hazard warning strips flush along top exposed edges
          const stripThick = 0.42;
          const stripY = col.max.y + 0.025;
          const northStrip = new THREE.Mesh(
            new THREE.PlaneGeometry(sx, stripThick),
            hazardMat
          );
          northStrip.rotation.x = -Math.PI * 0.5;
          northStrip.position.set(mesh.position.x, stripY, col.min.z + stripThick * 0.5);
          this.arenaGroup.add(northStrip);

          const southStrip = new THREE.Mesh(
            new THREE.PlaneGeometry(sx, stripThick),
            hazardMat
          );
          southStrip.rotation.x = -Math.PI * 0.5;
          southStrip.position.set(mesh.position.x, stripY, col.max.z - stripThick * 0.5);
          this.arenaGroup.add(southStrip);

          if (col.material === 'deck') {
            const eastStrip = new THREE.Mesh(
              new THREE.PlaneGeometry(sz, stripThick),
              hazardMat
            );
            eastStrip.rotation.x = -Math.PI * 0.5;
            eastStrip.rotation.z = Math.PI * 0.5;
            eastStrip.position.set(col.max.x - stripThick * 0.5, stripY, mesh.position.z);
            this.arenaGroup.add(eastStrip);

            const westStrip = new THREE.Mesh(
              new THREE.PlaneGeometry(sz, stripThick),
              hazardMat
            );
            westStrip.rotation.x = -Math.PI * 0.5;
            westStrip.rotation.z = Math.PI * 0.5;
            westStrip.position.set(col.min.x + stripThick * 0.5, stripY, mesh.position.z);
            this.arenaGroup.add(westStrip);
          }
        }

        // Grappleable neon stripe on beams, eaves & beacons
        if (col.grappleable && (col.material === 'wall' || col.material === 'accent')) {
          const stripe = new THREE.Mesh(
            new THREE.BoxGeometry(sx + 0.08, 0.24, sz + 0.08),
            col.material === 'accent' ? secondaryTrimMat : primaryTrimMat
          );
          stripe.position.set(mesh.position.x, col.max.y - 0.5, mesh.position.z);
          this.arenaGroup.add(stripe);
        }
      } else {
        // Cylinder (Central Tower, Crown, Corner Grapple Pillars, Sky Anchor)
        const h = col.yMax - col.yMin;
        const mat =
          col.material === 'tower' ? towerMat : col.material === 'crown' ? accentMat : pillarMat;
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(col.radius, col.radius, h, 28), mat);
        mesh.position.set(col.x, (col.yMin + col.yMax) * 0.5, col.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.arenaGroup.add(mesh);

        // Glowing neon grapple indicator rings on pillars, towers & sky anchors!
        const ringHeights =
          col.material === 'crown'
            ? [col.yMin + 0.6, (col.yMin + col.yMax) * 0.5, col.yMax - 0.4]
            : col.material === 'tower'
              ? [3.5, 7.5, 11.5, Math.min(col.yMax - 0.5, 15.0)]
              : [4.2, 8.6, Math.min(col.yMax - 0.6, 13.0)];
        for (const ry of ringHeights) {
          if (ry < col.yMin || ry > col.yMax) continue;
          const band = new THREE.Mesh(
            new THREE.TorusGeometry(col.radius + 0.07, 0.11, 8, 28),
            col.material === 'crown' || ry > 12 ? secondaryTrimMat : primaryTrimMat
          );
          band.rotation.x = Math.PI * 0.5;
          band.position.set(col.x, ry, col.z);
          this.arenaGroup.add(band);
        }
      }
    }

    // === ARENA-SPECIFIC SIGNATURE LANDMARKS ===
    if (theme === 'ilios') {
      // Iconic glowing Ilios Well descending circular pit rings & warning rim!
      const pitDepths = [-0.08, -2.4, -5.4, -9.0, -13.0];
      pitDepths.forEach((py, idx) => {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(ILIOS_WELL_PIT_HALF - 0.15, idx === 0 ? 0.24 : 0.16, 10, 48),
          new THREE.MeshBasicMaterial({
            color: idx === 0 ? '#FACC15' : '#38BDF8',
            transparent: true,
            opacity: idx === 0 ? 0.92 : Math.max(0.2, 0.72 - idx * 0.12),
            blending: THREE.AdditiveBlending,
          })
        );
        ring.rotation.x = Math.PI * 0.5;
        ring.position.set(0, py, 0);
        this.arenaGroup.add(ring);
      });

      // Vertical holographic sky-beam down the center of the well pit
      const wellBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 2.2, 26, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#38BDF8',
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      wellBeam.position.set(0, -1, 0);
      this.arenaGroup.add(wellBeam);
    } else if (theme === 'lijiang') {
      // Glowing jade/crimson courtyard circle around pagoda
      const pagodaRing = new THREE.Mesh(
        new THREE.RingGeometry(6.6, 7.05, 48),
        new THREE.MeshBasicMaterial({
          color: '#FB7185',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
        })
      );
      pagodaRing.rotation.x = -Math.PI * 0.5;
      pagodaRing.position.set(0, 0.03, 0);
      this.arenaGroup.add(pagodaRing);

      // Decorative upturned pagoda spire tip
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(1.1, 4.5, 8),
        new THREE.MeshStandardMaterial({
          color: '#FB7185',
          emissive: '#FB7185',
          emissiveIntensity: 0.55,
          metalness: 0.6,
          roughness: 0.3,
        })
      );
      spire.position.set(0, 19.8, 0);
      this.arenaGroup.add(spire);
    } else {
      // Neo-Colosseum center point floor ring hologram
      const pointRing = new THREE.Mesh(
        new THREE.RingGeometry(7.2, 7.55, 48),
        new THREE.MeshBasicMaterial({
          color: '#22D3EE',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.45,
        })
      );
      pointRing.rotation.x = -Math.PI * 0.5;
      pointRing.position.set(0, 0.03, 0);
      this.arenaGroup.add(pointRing);
    }

    // Distant floating skyline silhouettes around the void for depth & sense of speed
    const skyMat = new THREE.MeshStandardMaterial({
      color: theme === 'ilios' ? '#0e1d36' : theme === 'lijiang' ? '#130e1c' : '#0a1020',
      roughness: 0.8,
      metalness: 0.3,
    });
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const dist = 68 + (i % 3) * 18;
      const h = 28 + (i % 5) * 14;
      const w = 4 + (i % 4) * 2.2;
      const spire = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), skyMat);
      spire.position.set(Math.cos(ang) * dist, -18 + h * 0.35, Math.sin(ang) * dist);
      this.arenaGroup.add(spire);

      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.2, 0.35, w + 0.2),
        i % 2 === 0 ? primaryTrimMat : secondaryTrimMat
      );
      beacon.position.set(spire.position.x, spire.position.y + h * 0.45, spire.position.z);
      this.arenaGroup.add(beacon);
    }
  }

  private buildStarfieldAndMotes(): THREE.Points {
    const count = 420;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const cCyan = new THREE.Color('#22D3EE');
    const cOrange = new THREE.Color('#F97316');
    const cEmerald = new THREE.Color('#34D399');

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 130;
      positions[i * 3 + 1] = Math.random() * 65 - 24;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 130;
      const pick = i % 5 === 0 ? cOrange : i % 3 === 0 ? cEmerald : cCyan;
      colors[i * 3] = pick.r;
      colors[i * 3 + 1] = pick.g;
      colors[i * 3 + 2] = pick.b;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.42,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pts = new THREE.Points(geom, mat);
    this.scene.add(pts);
    return pts;
  }

  private buildGauntletRings(rings: GauntletRing[]): void {
    for (const r of rings) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#22D3EE',
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      });
      const torus = new THREE.Mesh(new THREE.TorusGeometry(r.radius, 0.22, 12, 36), mat);
      torus.position.set(r.position.x, r.position.y, r.position.z);

      const n = new THREE.Vector3(r.normal.x, r.normal.y, r.normal.z).normalize();
      torus.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);

      const inner = new THREE.Mesh(
        new THREE.RingGeometry(r.radius - 0.35, r.radius - 0.1, 32),
        new THREE.MeshBasicMaterial({
          color: '#F97316',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.25,
          blending: THREE.AdditiveBlending,
        })
      );
      torus.add(inner);
      this.gauntletGroup.add(torus);
      this.ringVisuals.push({ torus, mat, inner });
    }
    this.gauntletGroup.visible = false;
  }

  private createEnemyVisual(enemy: EnemyState): EnemyVisual {
    const group = new THREE.Group();
    const roleColor =
      enemy.role === 'boss'
        ? '#F43F5E'
        : enemy.role === 'sniper'
          ? '#e879f9'
          : enemy.role === 'tank'
            ? '#f59e0b'
            : '#34D399';
    const bodyMat = new THREE.MeshStandardMaterial({
      color: enemy.role === 'boss' ? '#1c1221' : '#1b263b',
      emissive: roleColor,
      emissiveIntensity: enemy.role === 'boss' ? 0.65 : 0.42,
      metalness: enemy.role === 'boss' ? 0.78 : 0.6,
      roughness: 0.28,
    });

    let shieldMesh: THREE.Mesh | undefined;
    let shockwaveTelegraphGroup: THREE.Group | undefined;

    if (enemy.role === 'boss') {
      // GIANT ARMORED TITAN MECH BOSS!
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.6, 2.7), bodyMat);
      chassis.position.y = 0.65;
      chassis.castShadow = true;
      group.add(chassis);

      // Shoulder armor pauldrons & twin plasma cannons
      const pauldronMat = new THREE.MeshStandardMaterial({
        color: '#2e1020',
        emissive: '#FACC15',
        emissiveIntensity: 0.35,
        metalness: 0.82,
        roughness: 0.22,
      });
      for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.45, 1.85), pauldronMat);
        pauldron.position.set(side * 2.05, 1.8, 0);
        pauldron.castShadow = true;
        group.add(pauldron);

        const cannon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.34, 1.8, 12),
          new THREE.MeshBasicMaterial({ color: '#FACC15' })
        );
        cannon.rotation.x = Math.PI * 0.5;
        cannon.position.set(side * 2.05, 1.75, -1.25);
        group.add(cannon);
      }

      // Glowing Titan reactor core & horned visor crown
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.88, 1),
        new THREE.MeshBasicMaterial({ color: '#FACC15' })
      );
      core.position.set(0, 1.15, -1.25);
      group.add(core);

      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.42, 0.5),
        new THREE.MeshBasicMaterial({ color: '#F43F5E' })
      );
      visor.position.set(0, 2.2, -1.32);
      group.add(visor);

      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(1.45, 0.14, 10, 24),
        new THREE.MeshBasicMaterial({
          color: '#FACC15',
          blending: THREE.AdditiveBlending,
        })
      );
      crown.rotation.x = Math.PI * 0.5;
      crown.position.y = 2.85;
      group.add(crown);

      // Curved Titan Riot Shield
      shieldMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(2.75, 2.75, 3.3, 20, 1, true, Math.PI * 0.7, Math.PI * 0.6),
        new THREE.MeshBasicMaterial({
          color: '#F43F5E',
          transparent: true,
          opacity: 0.44,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      shieldMesh.position.y = 0.85;
      group.add(shieldMesh);

      // Ground Shockwave Telegraph Danger Ring (world-space)
      shockwaveTelegraphGroup = new THREE.Group();
      const outerDanger = new THREE.Mesh(
        new THREE.TorusGeometry(enemy.shockwaveRadius ?? BOSS_SHOCKWAVE_RADIUS, 0.24, 10, 48),
        new THREE.MeshBasicMaterial({
          color: '#F43F5E',
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      outerDanger.rotation.x = Math.PI * 0.5;

      const chargeDisc = new THREE.Mesh(
        new THREE.RingGeometry(0.4, enemy.shockwaveRadius ?? BOSS_SHOCKWAVE_RADIUS, 44),
        new THREE.MeshBasicMaterial({
          color: '#F97316',
          transparent: true,
          opacity: 0.26,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      chargeDisc.rotation.x = -Math.PI * 0.5;
      shockwaveTelegraphGroup.add(outerDanger, chargeDisc);
      shockwaveTelegraphGroup.visible = false;
      this.scene.add(shockwaveTelegraphGroup);
    } else if (enemy.role === 'sniper') {
      const torso = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.0, 6), bodyMat);
      torso.position.y = 0.25;
      torso.castShadow = true;
      group.add(torso);
      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.24, 0.45),
        new THREE.MeshBasicMaterial({ color: '#f472b6' })
      );
      visor.position.set(0, 0.85, -0.35);
      group.add(visor);
    } else if (enemy.role === 'tank') {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 1.3), bodyMat);
      torso.position.y = 0.2;
      torso.castShadow = true;
      group.add(torso);
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 12, 10),
        new THREE.MeshBasicMaterial({ color: '#fbbf24' })
      );
      core.position.set(0, 0.45, -0.58);
      group.add(core);
    } else {
      const pod = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 1), bodyMat);
      pod.position.y = 0.35;
      pod.castShadow = true;
      group.add(pod);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.08, 8, 24),
        new THREE.MeshBasicMaterial({ color: '#34D399' })
      );
      halo.rotation.x = Math.PI * 0.5;
      halo.position.y = 0.8;
      group.add(halo);
    }

    if (enemy.role === 'tank') {
      shieldMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(1.45, 1.45, 1.85, 16, 1, true, Math.PI * 0.72, Math.PI * 0.56),
        new THREE.MeshBasicMaterial({
          color: '#38bdf8',
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      shieldMesh.position.y = 0.25;
      group.add(shieldMesh);
    }

    const barWidth = enemy.role === 'boss' ? 3.4 : 1.5;
    const barHeight = enemy.role === 'boss' ? 0.32 : 0.18;
    const barY = enemy.role === 'boss' ? enemy.height * 0.88 : enemy.height * 0.85;
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(barWidth, barHeight),
      new THREE.MeshBasicMaterial({ color: '#090d16', side: THREE.DoubleSide })
    );
    hpBg.position.y = barY;
    group.add(hpBg);

    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(barWidth - 0.08, barHeight - 0.06),
      new THREE.MeshBasicMaterial({ color: roleColor, side: THREE.DoubleSide })
    );
    hpFill.position.set(0, barY, 0.01);
    group.add(hpFill);

    const lineGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, -1),
    ]);
    const telegraphLine = new THREE.Line(
      lineGeom,
      new THREE.LineBasicMaterial({
        color: enemy.role === 'sniper' || enemy.role === 'boss' ? '#f43f5e' : roleColor,
        transparent: true,
        opacity: 0.85,
      })
    );
    telegraphLine.visible = false;
    this.scene.add(telegraphLine);
    this.scene.add(group);

    return { group, bodyMat, shieldMesh, telegraphLine, shockwaveTelegraphGroup, hpBg, hpFill };
  }

  private createPowerUpVisual(type: PowerUpType): PowerUpVisual {
    const color =
      type === 'mega-shield' ? '#34D399' : type === 'overdrive' ? '#FACC15' : '#22D3EE';
    const secondary =
      type === 'mega-shield' ? '#10b981' : type === 'overdrive' ? '#F97316' : '#38bdf8';

    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.62, 0),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.1,
        metalness: 0.4,
        roughness: 0.2,
      })
    );
    const ringA = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.08, 8, 28),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      })
    );
    const ringB = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.055, 8, 28),
      new THREE.MeshBasicMaterial({
        color: secondary,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      })
    );
    ringB.rotation.x = Math.PI * 0.5;

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.55, 3.2, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    beacon.position.y = 0.6;

    group.add(core, ringA, ringB, beacon);
    this.scene.add(group);
    return { group, core, ringA, ringB };
  }

  private createRemotePlayerVisual(peer: RemotePlayerState): RemotePlayerVisual {
    const group = new THREE.Group();
    const style = SKIN_STYLES[peer.skin] ?? SKIN_STYLES.titanium;
    const ballMat = new THREE.MeshStandardMaterial({
      map: this.getOrCreateSkinTexture(peer.skin),
      metalness: style.metalness,
      roughness: style.roughness,
      emissive: new THREE.Color(style.idleEmissive),
      emissiveIntensity: style.idleEmissiveIntensity,
    });
    const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(1.05, 22, 16), ballMat);
    ballMesh.castShadow = true;
    ballMesh.quaternion
      .set(peer.rollQuat[0], peer.rollQuat[1], peer.rollQuat[2], peer.rollQuat[3])
      .normalize();
    group.add(ballMesh);

    const cyberWireShell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.11, 2),
      new THREE.MeshBasicMaterial({
        color: '#a855f7',
        wireframe: true,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    cyberWireShell.visible = style.wireframeOverlay;
    cyberWireShell.quaternion.copy(ballMesh.quaternion);
    group.add(cyberWireShell);

    const fireballMat = new THREE.MeshBasicMaterial({
      color: '#F97316',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fireballShell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.34, 1), fireballMat);
    group.add(fireballShell);

    const shieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.5, 1),
      new THREE.MeshBasicMaterial({
        color: '#34D399',
        transparent: true,
        opacity: 0.45,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shieldMesh.visible = false;
    group.add(shieldMesh);

    const labelTex = createCallsignTexture(peer.callsign, style.idleLightColor);
    const labelSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: labelTex,
        transparent: true,
        depthTest: false,
      })
    );
    labelSprite.scale.set(3.4, 0.85, 1);
    labelSprite.position.set(0, 2.25, 0);
    group.add(labelSprite);

    const grappleBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1, 8),
      new THREE.MeshBasicMaterial({
        color: '#22D3EE',
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
      })
    );
    grappleBeam.visible = false;
    this.scene.add(grappleBeam);

    const grappleAnchor = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.09, 8, 18),
      new THREE.MeshBasicMaterial({
        color: '#22D3EE',
        blending: THREE.AdditiveBlending,
      })
    );
    grappleAnchor.visible = false;
    this.scene.add(grappleAnchor);

    this.scene.add(group);
    return {
      group,
      ballMesh,
      ballMat,
      cyberWireShell,
      fireballShell,
      fireballMat,
      shieldMesh,
      grappleBeam,
      grappleAnchor,
      labelSprite,
      labelTex,
      callsign: peer.callsign,
      skin: peer.skin,
    };
  }

  private disposeEnemyVisual(vis: EnemyVisual): void {
    this.scene.remove(vis.group);
    this.scene.remove(vis.telegraphLine);
    disposeGroup(vis.group);
    disposeObjectResources(vis.telegraphLine);
    if (vis.shockwaveTelegraphGroup) {
      this.scene.remove(vis.shockwaveTelegraphGroup);
      disposeGroup(vis.shockwaveTelegraphGroup);
    }
  }

  private disposeRemoteVisual(vis: RemotePlayerVisual): void {
    this.scene.remove(vis.group);
    this.scene.remove(vis.grappleBeam);
    this.scene.remove(vis.grappleAnchor);
    vis.labelTex.dispose();
    disposeGroup(vis.group);
    disposeObjectResources(vis.grappleBeam);
    disposeObjectResources(vis.grappleAnchor);
  }

  public addScreenShake(amount: number): void {
    this.shakeIntensity = Math.min(1.1, this.shakeIntensity + amount);
  }

  public spawnBurstSparks(pos: Vec3, colorHex: string, count = 14, speed = 14): void {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length > 140) break;
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeom, mat);
      mesh.position.set(pos.x, pos.y, pos.z);
      this.scene.add(mesh);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.8;
      const spd = speed * (0.4 + Math.random() * 0.9);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(theta) * Math.sin(phi) * spd,
          Math.abs(Math.cos(phi)) * spd + 2.5,
          Math.sin(theta) * Math.sin(phi) * spd
        ),
        life: 0,
        maxLife: 0.35 + Math.random() * 0.35,
      });
    }
  }

  public getCameraOrigin(): Vec3 {
    return { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
  }

  public resetCameraToPlayer(player: PlayerState): void {
    const backX = Math.sin(player.yaw) * 8.2;
    const backZ = Math.cos(player.yaw) * 8.2;
    this.camPos.set(player.pos.x + backX, player.pos.y + 3.4, player.pos.z + backZ);
    this.camLook.set(player.pos.x, player.pos.y + 0.8, player.pos.z);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.trailHistory = [];
    this.ghostHistory = [];
  }

  public renderFrame(params: {
    player: PlayerState;
    enemies: EnemyState[];
    powerUps?: PowerUpOrb[];
    remotePlayers?: RemotePlayerState[];
    projectiles: ProjectileState[];
    shockwaves: ShockwaveEvent[];
    grapplePreview: GrapplePreview;
    trajectoryArc?: { points: Vec3[]; landingPoint: Vec3 | null } | null;
    mode: GameMode;
    isMenuOrbit: boolean;
    gauntletRingIndex: number;
    ghostSample: { x: number; y: number; z: number; fireball: boolean } | null;
    slowMoPunch?: number;
    time: number;
    dt: number;
    /** Unscaled real-time dt for camera tracking, FOV zoom punch & screen-shake during slow-mo */
    cameraDt?: number;
  }): void {
    const {
      player,
      enemies,
      powerUps = [],
      remotePlayers = [],
      projectiles,
      shockwaves,
      grapplePreview,
      trajectoryArc,
      mode,
      isMenuOrbit,
      gauntletRingIndex,
      ghostSample,
      slowMoPunch = 0,
      time,
      dt,
      cameraDt,
    } = params;
    const camDt = cameraDt ?? dt;

    const skinStyle = SKIN_STYLES[this.currentSkin];

    // 1. Update Player Wrecking Ball
    this.ballGroup.position.set(player.pos.x, player.pos.y, player.pos.z);
    this.ballMesh.quaternion.set(
      player.rollQuat[0],
      player.rollQuat[1],
      player.rollQuat[2],
      player.rollQuat[3]
    );
    if (this.cyberWireShell.visible) {
      this.cyberWireShell.quaternion.copy(this.ballMesh.quaternion);
      const wireMat = this.cyberWireShell.material as THREE.MeshBasicMaterial;
      wireMat.color.set(Math.sin(time * 5) > 0 ? '#a855f7' : '#22D3EE');
    }

    // Fireball visual overdrive
    if (player.fireball) {
      const pulse = 1.0 + Math.sin(time * 28) * 0.08;
      this.fireballShell.scale.setScalar(pulse);
      this.fireballShell.rotation.y += dt * 7;
      this.fireballShell.rotation.x += dt * 5;
      this.fireballShellMat.opacity = 0.62 + Math.sin(time * 36) * 0.14;
      this.ballMat.emissive.set('#F97316');
      this.ballMat.emissiveIntensity = 1.15;
      this.ballLight.color.set('#F97316');
      this.ballLight.intensity = 9.5;
      if (Math.random() < 0.75) {
        this.spawnBurstSparks(player.pos, Math.random() < 0.5 ? '#F97316' : '#FACC15', 1, 7);
      }
    } else {
      this.fireballShellMat.opacity = Math.max(0, this.fireballShellMat.opacity - dt * 5);
      const isPiledriving = player.piledriver.phase !== 'idle';
      this.ballMat.emissive.set(isPiledriving ? '#F97316' : skinStyle.idleEmissive);
      this.ballMat.emissiveIntensity = isPiledriving ? 0.95 : skinStyle.idleEmissiveIntensity;
      this.ballLight.color.set(isPiledriving ? '#F97316' : skinStyle.idleLightColor);
      this.ballLight.intensity = isPiledriving ? 7 : 3.4;
    }

    // Adaptive Shield hex dome
    if (player.shield.amount > 0 && player.shield.duration > 0) {
      this.shieldMesh.visible = true;
      this.shieldMesh.rotation.y += dt * 1.8;
      this.shieldMesh.rotation.z -= dt * 1.1;
      const ratio = Math.min(1, player.shield.amount / Math.max(100, player.shield.maxAmount));
      this.shieldMat.opacity = 0.32 + ratio * 0.42;
    } else {
      this.shieldMesh.visible = false;
    }

    // Motion / Fireball ribbon trail
    this.trailHistory.unshift({
      pos: new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z),
      fireball: player.fireball,
    });
    if (this.trailHistory.length > this.trailMeshes.length) {
      this.trailHistory.pop();
    }
    for (let i = 0; i < this.trailMeshes.length; i++) {
      const m = this.trailMeshes[i];
      const h = this.trailHistory[i];
      if (!h || (!h.fireball && player.speed < 12)) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.copy(h.pos);
      const frac = 1 - i / this.trailMeshes.length;
      const scale = (h.fireball ? 1.55 : 0.72) * frac;
      m.scale.setScalar(scale);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(h.fireball ? (i < 4 ? '#FACC15' : '#F97316') : skinStyle.trailColor);
      mat.opacity = frac * (h.fireball ? 0.62 : 0.24);
    }

    // 2. Grapple Tether & 3D Diamond Preview Lock Marker
    if (player.grapple.active) {
      this.tmpVecA.set(player.pos.x, player.pos.y, player.pos.z);
      this.tmpVecB.set(player.grapple.anchor.x, player.grapple.anchor.y, player.grapple.anchor.z);
      const dist = this.tmpVecA.distanceTo(this.tmpVecB);
      this.grappleBeam.visible = dist > 0.2;
      this.grappleBeam.position.copy(this.tmpVecA).lerp(this.tmpVecB, 0.5);
      this.grappleBeam.scale.set(1, dist, 1);
      const dir = this.tmpVecB.clone().sub(this.tmpVecA).normalize();
      this.tmpQuat.setFromUnitVectors(this.upAxis, dir);
      this.grappleBeam.quaternion.copy(this.tmpQuat);
      this.grappleBeamMat.color.set(player.fireball ? '#F97316' : '#22D3EE');

      this.grappleAnchorRing.visible = true;
      this.grappleAnchorRing.position.copy(this.tmpVecB);
      this.grappleAnchorRing.lookAt(this.camera.position);
      this.grappleAnchorRing.scale.setScalar(1 + Math.sin(time * 18) * 0.16);
      this.grapplePreviewMarker.visible = false;
    } else {
      this.grappleBeam.visible = false;
      this.grappleAnchorRing.visible = false;
      if (!isMenuOrbit && grapplePreview.valid) {
        this.grapplePreviewMarker.visible = true;
        this.grapplePreviewMarker.position.set(
          grapplePreview.point.x,
          grapplePreview.point.y,
          grapplePreview.point.z
        );
        this.grapplePreviewMarker.lookAt(this.camera.position);
        const s = 0.88 + Math.sin(time * 12) * 0.12;
        this.grapplePreviewMarker.scale.setScalar(s);
        const pmMat = this.grapplePreviewMarker.material as THREE.MeshBasicMaterial;
        pmMat.color.set(player.grapple.cooldown <= 0 ? '#22D3EE' : '#f59e0b');
        pmMat.opacity = player.grapple.cooldown <= 0 ? 0.9 : 0.42;
      } else {
        this.grapplePreviewMarker.visible = false;
      }
    }

    // 2.5 Live Trajectory Arc Predictor (Sandbox Trainer)
    if (trajectoryArc && trajectoryArc.points.length > 0 && !isMenuOrbit) {
      const arcColor = player.fireball ? '#F97316' : '#22D3EE';
      for (let i = 0; i < this.trajectoryBeads.length; i++) {
        const bead = this.trajectoryBeads[i];
        const pt = trajectoryArc.points[i];
        if (pt) {
          bead.visible = true;
          bead.position.set(pt.x, pt.y, pt.z);
          const frac = 1 - i / Math.max(1, trajectoryArc.points.length);
          bead.scale.setScalar(0.55 + frac * 0.65);
          const mat = bead.material as THREE.MeshBasicMaterial;
          mat.color.set(arcColor);
          mat.opacity = 0.25 + frac * 0.65;
        } else {
          bead.visible = false;
        }
      }
      if (trajectoryArc.landingPoint) {
        this.trajectoryLandingRing.visible = true;
        this.trajectoryLandingRing.position.set(
          trajectoryArc.landingPoint.x,
          trajectoryArc.landingPoint.y,
          trajectoryArc.landingPoint.z
        );
        const pulse = 0.92 + Math.sin(time * 14) * 0.12;
        this.trajectoryLandingRing.scale.setScalar(pulse);
        (this.trajectoryLandingRing.material as THREE.MeshBasicMaterial).color.set(
          player.fireball ? '#FACC15' : '#34D399'
        );
      } else {
        this.trajectoryLandingRing.visible = false;
      }
    } else {
      for (const bead of this.trajectoryBeads) bead.visible = false;
      this.trajectoryLandingRing.visible = false;
    }

    // 3. Enemies
    const activeEnemyIds = new Set<number>();
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      activeEnemyIds.add(enemy.id);
      let vis = this.enemyVisuals.get(enemy.id);
      if (!vis) {
        vis = this.createEnemyVisual(enemy);
        this.enemyVisuals.set(enemy.id, vis);
      }
      vis.group.position.set(enemy.pos.x, enemy.pos.y, enemy.pos.z);
      vis.group.rotation.y = enemy.facingYaw;

      vis.bodyMat.emissiveIntensity = enemy.hitFlash > 0 ? 2.0 : 0.45;
      if (vis.shieldMesh) {
        vis.shieldMesh.visible = enemy.frontalShield > 0;
      }

      const hpRatio = Math.max(0.01, enemy.hp / enemy.maxHp);
      vis.hpFill.scale.x = hpRatio;
      vis.hpBg.lookAt(this.camera.position);
      vis.hpFill.lookAt(this.camera.position);

      if (enemy.telegraphTimer > 0) {
        vis.telegraphLine.visible = true;
        const posAttr = vis.telegraphLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, enemy.pos.x, enemy.pos.y + (enemy.isBoss ? 1.55 : 0.65), enemy.pos.z);
        posAttr.setXYZ(1, enemy.telegraphTarget.x, enemy.telegraphTarget.y, enemy.telegraphTarget.z);
        posAttr.needsUpdate = true;
      } else {
        vis.telegraphLine.visible = false;
      }

      if (vis.shockwaveTelegraphGroup) {
        const tg = enemy.shockwaveTelegraph ?? 0;
        if (tg > 0) {
          vis.shockwaveTelegraphGroup.visible = true;
          vis.shockwaveTelegraphGroup.position.set(
            enemy.pos.x,
            enemy.pos.y - enemy.radius + 0.12,
            enemy.pos.z
          );
          const progress = 1 - Math.min(1, tg / BOSS_SHOCKWAVE_TELEGRAPH);
          const chargeDisc = vis.shockwaveTelegraphGroup.children[1] as THREE.Mesh;
          if (chargeDisc) {
            const s = Math.max(0.08, progress);
            chargeDisc.scale.set(s, s, 1);
            const mat = chargeDisc.material as THREE.MeshBasicMaterial;
            mat.opacity = 0.22 + progress * 0.45;
          }
          const outer = vis.shockwaveTelegraphGroup.children[0] as THREE.Mesh;
          if (outer) {
            const mat = outer.material as THREE.MeshBasicMaterial;
            mat.opacity = 0.55 + Math.sin(time * 28) * 0.35;
          }
        } else {
          vis.shockwaveTelegraphGroup.visible = false;
        }
      }
    }
    for (const [id, vis] of this.enemyVisuals.entries()) {
      if (!activeEnemyIds.has(id)) {
        this.disposeEnemyVisual(vis);
        this.enemyVisuals.delete(id);
      }
    }

    // 3.5 Collectible 3D Arena Power-Up Orbs
    const activeOrbIds = new Set<number>();
    for (const orb of powerUps) {
      if (orb.collected) continue;
      activeOrbIds.add(orb.id);
      let vis = this.powerUpVisuals.get(orb.id);
      if (!vis) {
        vis = this.createPowerUpVisual(orb.type);
        this.powerUpVisuals.set(orb.id, vis);
      }
      const bob = Math.sin(time * 3.4 + orb.bobPhase) * 0.28;
      vis.group.position.set(orb.pos.x, orb.pos.y + bob, orb.pos.z);
      vis.core.rotation.y += dt * 2.4;
      vis.core.rotation.x += dt * 1.3;
      vis.ringA.rotation.y -= dt * 2.8;
      vis.ringA.rotation.x = Math.sin(time * 2 + orb.bobPhase) * 0.6;
      vis.ringB.rotation.z += dt * 3.2;
    }
    for (const [id, vis] of this.powerUpVisuals.entries()) {
      if (!activeOrbIds.has(id)) {
        this.scene.remove(vis.group);
        disposeGroup(vis.group);
        this.powerUpVisuals.delete(id);
      }
    }

    // 3.8 Remote LAN / Tailscale Party Player Balls + Grapple Tethers + Floating Callsigns
    const activeRemoteIds = new Set<string>();
    for (const peer of remotePlayers) {
      activeRemoteIds.add(peer.id);
      let vis = this.remoteVisuals.get(peer.id);
      if (!vis) {
        vis = this.createRemotePlayerVisual(peer);
        this.remoteVisuals.set(peer.id, vis);
      }

      if (vis.skin !== peer.skin) {
        vis.skin = peer.skin;
        const st = SKIN_STYLES[peer.skin] ?? SKIN_STYLES.titanium;
        vis.ballMat.map = this.getOrCreateSkinTexture(peer.skin);
        vis.ballMat.metalness = st.metalness;
        vis.ballMat.roughness = st.roughness;
        vis.ballMat.needsUpdate = true;
        vis.cyberWireShell.visible = st.wireframeOverlay;
      }
      if (vis.callsign !== peer.callsign) {
        vis.callsign = peer.callsign;
        vis.labelTex.dispose();
        const st = SKIN_STYLES[peer.skin] ?? SKIN_STYLES.titanium;
        vis.labelTex = createCallsignTexture(peer.callsign, st.idleLightColor);
        (vis.labelSprite.material as THREE.SpriteMaterial).map = vis.labelTex;
        (vis.labelSprite.material as THREE.SpriteMaterial).needsUpdate = true;
      }

      vis.group.position.set(peer.pos.x, peer.pos.y, peer.pos.z);
      this.tmpQuat
        .set(peer.rollQuat[0], peer.rollQuat[1], peer.rollQuat[2], peer.rollQuat[3])
        .normalize();
      vis.ballMesh.quaternion.slerp(this.tmpQuat, 1 - Math.exp(-18 * camDt));
      if (vis.cyberWireShell.visible) {
        vis.cyberWireShell.quaternion.copy(vis.ballMesh.quaternion);
        (vis.cyberWireShell.material as THREE.MeshBasicMaterial).color.set(
          Math.sin(time * 5) > 0 ? '#a855f7' : '#22D3EE'
        );
      }

      if (peer.fireball) {
        vis.fireballMat.opacity = 0.58 + Math.sin(time * 28) * 0.14;
        vis.fireballShell.rotation.y += dt * 6;
        vis.ballMat.emissive.set('#F97316');
        vis.ballMat.emissiveIntensity = 1.05;
      } else {
        vis.fireballMat.opacity = 0;
        const st = SKIN_STYLES[peer.skin] ?? SKIN_STYLES.titanium;
        vis.ballMat.emissive.set(st.idleEmissive);
        vis.ballMat.emissiveIntensity = st.idleEmissiveIntensity;
      }

      vis.shieldMesh.visible = peer.shieldActive;
      if (peer.shieldActive) {
        vis.shieldMesh.rotation.y += dt * 1.8;
      }

      if (peer.grappleActive) {
        this.tmpVecA.set(peer.pos.x, peer.pos.y, peer.pos.z);
        this.tmpVecB.set(peer.grappleAnchor.x, peer.grappleAnchor.y, peer.grappleAnchor.z);
        const d = this.tmpVecA.distanceTo(this.tmpVecB);
        vis.grappleBeam.visible = d > 0.25;
        vis.grappleBeam.position.copy(this.tmpVecA).lerp(this.tmpVecB, 0.5);
        vis.grappleBeam.scale.set(1, d, 1);
        const dir = this.tmpVecB.clone().sub(this.tmpVecA).normalize();
        this.tmpQuat.setFromUnitVectors(this.upAxis, dir);
        vis.grappleBeam.quaternion.copy(this.tmpQuat);
        (vis.grappleBeam.material as THREE.MeshBasicMaterial).color.set(
          peer.fireball ? '#F97316' : '#22D3EE'
        );

        vis.grappleAnchor.visible = true;
        vis.grappleAnchor.position.copy(this.tmpVecB);
        vis.grappleAnchor.lookAt(this.camera.position);
      } else {
        vis.grappleBeam.visible = false;
        vis.grappleAnchor.visible = false;
      }
    }
    for (const [id, vis] of this.remoteVisuals.entries()) {
      if (!activeRemoteIds.has(id)) {
        this.disposeRemoteVisual(vis);
        this.remoteVisuals.delete(id);
      }
    }

    // 4. Enemy Projectiles
    const activeProjIds = new Set<number>();
    const projColor = (role: EnemyRole) =>
      role === 'boss'
        ? '#FACC15'
        : role === 'sniper'
          ? '#f43f5e'
          : role === 'tank'
            ? '#fbbf24'
            : '#34D399';
    for (const p of projectiles) {
      activeProjIds.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(p.radius, 10, 8),
          new THREE.MeshBasicMaterial({ color: projColor(p.role) })
        );
        this.scene.add(mesh);
        this.projectileMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.pos.x, p.pos.y, p.pos.z);
    }
    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!activeProjIds.has(id)) {
        this.scene.remove(mesh);
        disposeObjectResources(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // 5. Shockwaves (Piledriver Slams!)
    const activeSwIds = new Set<number>();
    for (const sw of shockwaves) {
      activeSwIds.add(sw.id);
      let grp = this.shockwaveMeshes.get(sw.id);
      if (!grp) {
        grp = new THREE.Group();
        const outer = new THREE.Mesh(
          new THREE.TorusGeometry(1, 0.18, 10, 42),
          new THREE.MeshBasicMaterial({
            color: sw.color,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        outer.rotation.x = Math.PI * 0.5;
        const inner = new THREE.Mesh(
          new THREE.RingGeometry(0.6, 1.0, 36),
          new THREE.MeshBasicMaterial({
            color: '#22D3EE',
            transparent: true,
            opacity: 0.5,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        inner.rotation.x = -Math.PI * 0.5;
        grp.add(outer, inner);
        grp.position.set(sw.pos.x, sw.pos.y - 0.8, sw.pos.z);
        this.scene.add(grp);
        this.shockwaveMeshes.set(sw.id, grp);
      }
      const progress = Math.min(1, sw.age / sw.duration);
      const radius = 1.2 + sw.maxRadius * (1 - Math.pow(1 - progress, 3));
      grp.scale.set(radius, 1, radius);
      grp.children.forEach((child, idx) => {
        const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
        m.opacity = (1 - progress) * (idx === 0 ? 0.95 : 0.45);
      });
    }
    for (const [id, grp] of this.shockwaveMeshes.entries()) {
      if (!activeSwIds.has(id)) {
        this.scene.remove(grp);
        disposeGroup(grp);
        this.shockwaveMeshes.delete(id);
      }
    }

    // 6. Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vel.y -= 24 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      const rem = 1 - sp.life / sp.maxLife;
      sp.mesh.scale.setScalar(rem);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = rem;
    }

    // 7. Gauntlet Rings & Live Ghost Replay
    this.gauntletGroup.visible = mode === 'gauntlet';
    if (mode === 'gauntlet') {
      this.ringVisuals.forEach((rv, idx) => {
        if (idx < gauntletRingIndex) {
          rv.mat.color.set('#334155');
          rv.mat.opacity = 0.22;
          rv.inner.visible = false;
        } else if (idx === gauntletRingIndex) {
          rv.mat.color.set('#F97316');
          rv.mat.opacity = 0.96;
          rv.inner.visible = true;
          const pulse = 1 + Math.sin(time * 9) * 0.05;
          rv.torus.scale.setScalar(pulse);
        } else if (idx === gauntletRingIndex + 1) {
          rv.mat.color.set('#22D3EE');
          rv.mat.opacity = 0.62;
          rv.inner.visible = false;
          rv.torus.scale.setScalar(1);
        } else {
          rv.mat.color.set('#1e3a5f');
          rv.mat.opacity = 0.28;
          rv.inner.visible = false;
          rv.torus.scale.setScalar(1);
        }
      });

      if (ghostSample) {
        this.ghostGroup.visible = true;
        this.ghostGroup.position.set(ghostSample.x, ghostSample.y, ghostSample.z);
        this.ghostGroup.rotation.y += dt * 4;
        this.ghostHistory.unshift(new THREE.Vector3(ghostSample.x, ghostSample.y, ghostSample.z));
        if (this.ghostHistory.length > this.ghostTrailMeshes.length) this.ghostHistory.pop();
        for (let i = 0; i < this.ghostTrailMeshes.length; i++) {
          const gm = this.ghostTrailMeshes[i];
          const gp = this.ghostHistory[i];
          if (gp) {
            gm.visible = true;
            gm.position.copy(gp);
          } else {
            gm.visible = false;
          }
        }
      } else {
        this.ghostGroup.visible = false;
        this.ghostTrailMeshes.forEach((m) => (m.visible = false));
      }
    } else {
      this.ghostGroup.visible = false;
      this.ghostTrailMeshes.forEach((m) => (m.visible = false));
    }

    // 8. Ambient motes slow rise
    this.motes.rotation.y += dt * 0.025;

    // 9. Spring-Damped Third-Person Chase Camera with Speed-Reactive FOV!
    if (isMenuOrbit) {
      const r = this.currentArena.id === 'lijiang-garden' ? 38 : 34;
      const ang = time * 0.22;
      this.camera.position.set(
        Math.cos(ang) * r,
        16.0 + Math.sin(time * 0.5) * 2.5,
        Math.sin(ang) * r
      );
      this.camera.lookAt(0, 4.2, 0);
      this.camera.fov = 64;
      this.camera.updateProjectionMatrix();
    } else {
      const baseDist = player.fireball ? 8.9 : 7.8;
      const dist = Math.max(5.6, baseDist - slowMoPunch * 1.45);
      const cosP = Math.cos(player.pitch);
      const lookDirX = -Math.sin(player.yaw) * cosP;
      const lookDirY = Math.sin(player.pitch);
      const lookDirZ = -Math.cos(player.yaw) * cosP;

      const targetCamX = player.pos.x - lookDirX * dist;
      const targetCamY = Math.max(player.pos.y - lookDirY * dist + 2.35, -8);
      const targetCamZ = player.pos.z - lookDirZ * dist;

      const spring = 1 - Math.exp(-15.5 * camDt);
      this.camPos.x += (targetCamX - this.camPos.x) * spring;
      this.camPos.y += (targetCamY - this.camPos.y) * spring;
      this.camPos.z += (targetCamZ - this.camPos.z) * spring;

      const targetLookX = player.pos.x + lookDirX * 14;
      const targetLookY = player.pos.y + 1.1 + lookDirY * 14;
      const targetLookZ = player.pos.z + lookDirZ * 14;
      const lookSpring = 1 - Math.exp(-22 * camDt);
      this.camLook.x += (targetLookX - this.camLook.x) * lookSpring;
      this.camLook.y += (targetLookY - this.camLook.y) * lookSpring;
      this.camLook.z += (targetLookZ - this.camLook.z) * lookSpring;

      let sx = 0;
      let sy = 0;
      if (this.shakeIntensity > 0.005) {
        sx = (Math.random() - 0.5) * this.shakeIntensity * 0.9;
        sy = (Math.random() - 0.5) * this.shakeIntensity * 0.9;
        this.shakeIntensity = Math.max(0, this.shakeIntensity - camDt * 3.6);
      }

      this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
      this.camera.lookAt(this.camLook);

      const speedNorm = Math.min(1, player.speed / 28);
      const targetFov = 70 + speedNorm * 18 + (player.fireball ? 6 : 0) - slowMoPunch * 7.5;
      this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-8 * camDt));
      if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public dispose(): void {
    window.removeEventListener('resize', this.handleResize);

    for (const vis of this.enemyVisuals.values()) {
      this.disposeEnemyVisual(vis);
    }
    this.enemyVisuals.clear();

    for (const vis of this.powerUpVisuals.values()) {
      this.scene.remove(vis.group);
      disposeGroup(vis.group);
    }
    this.powerUpVisuals.clear();

    for (const vis of this.remoteVisuals.values()) {
      this.disposeRemoteVisual(vis);
    }
    this.remoteVisuals.clear();

    for (const mesh of this.projectileMeshes.values()) {
      this.scene.remove(mesh);
      disposeObjectResources(mesh);
    }
    this.projectileMeshes.clear();

    for (const grp of this.shockwaveMeshes.values()) {
      this.scene.remove(grp);
      disposeGroup(grp);
    }
    this.shockwaveMeshes.clear();

    for (const sp of this.sparks) {
      this.scene.remove(sp.mesh);
      (sp.mesh.material as THREE.Material).dispose();
    }
    this.sparks = [];
    this.sparkGeom.dispose();

    for (const tex of this.arenaTextures) {
      tex.dispose();
    }
    this.arenaTextures = [];

    disposeGroup(this.arenaGroup);
    disposeGroup(this.gauntletGroup);
    disposeGroup(this.ballGroup);
    disposeGroup(this.ghostGroup);

    for (const m of this.trailMeshes) {
      this.scene.remove(m);
      disposeObjectResources(m);
    }
    this.trailMeshes = [];

    for (const m of this.ghostTrailMeshes) {
      this.scene.remove(m);
      disposeObjectResources(m);
    }
    this.ghostTrailMeshes = [];

    for (const bead of this.trajectoryBeads) {
      this.scene.remove(bead);
      disposeObjectResources(bead);
    }
    this.trajectoryBeads = [];

    disposeObjectResources(this.grappleBeam);
    disposeObjectResources(this.grappleAnchorRing);
    disposeObjectResources(this.grapplePreviewMarker);
    disposeObjectResources(this.trajectoryLandingRing);
    disposeObjectResources(this.motes);

    this.skinTextures.forEach((t) => t.dispose());
    this.skinTextures.clear();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
