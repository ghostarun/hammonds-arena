export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GameMode = 'brawl' | 'boss-survival' | 'gauntlet' | 'sandbox';
export type ArenaId = 'neo-colosseum' | 'ilios-well' | 'lijiang-garden';
export type BallSkinId = 'titanium' | 'carbon' | 'merry-gold' | 'cyber-neon';
export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover' | 'victory';
export type EnemyRole = 'sniper' | 'tank' | 'support' | 'boss';
export type MedalTier = 'NONE' | 'GOLD' | 'TOP 500' | 'CHAMPION';
export type PowerUpType = 'mega-shield' | 'overdrive' | 'grapple-reset';
export type PartyConnectionStatus = 'offline' | 'connecting' | 'connected' | 'error';

export interface BoxCollider {
  id: string;
  kind: 'box';
  min: Vec3;
  max: Vec3;
  grappleable: boolean;
  material: 'deck' | 'bridge' | 'wall' | 'accent' | 'ramp';
  /** Optional ramp slope: surface y linearly varies from yLow to yHigh along axis */
  ramp?: {
    axis: 'x' | 'z';
    dir: 1 | -1; // +1 means high end at max, -1 means high end at min
    yLow: number;
    yHigh: number;
  };
}

export interface CylinderCollider {
  id: string;
  kind: 'cylinder';
  x: number;
  z: number;
  yMin: number;
  yMax: number;
  radius: number;
  grappleable: boolean;
  material: 'tower' | 'pillar' | 'crown';
}

export type ArenaCollider = BoxCollider | CylinderCollider;

export interface GauntletRing {
  index: number;
  position: Vec3;
  normal: Vec3;
  radius: number;
  label: string;
}

export interface GhostSample {
  t: number;
  x: number;
  y: number;
  z: number;
  fireball: boolean;
}

export interface GauntletRecord {
  bestTimeMs: number;
  splitsMs: number[];
  medal: MedalTier;
  ghost: GhostSample[];
  updatedAt: number;
}

export interface BrawlRecord {
  highScore: number;
  bestCombo: number;
  totalBoops: number;
  bestWave: number;
}

export interface BossSurvivalRecord {
  highScore: number;
  bestWave: number;
  bossesDefeated: number;
  bestCombo: number;
}

export interface PowerUpOrb {
  id: number;
  type: PowerUpType;
  pos: Vec3;
  radius: number;
  bobPhase: number;
  ttl: number;
  collected: boolean;
}

export interface SlowMoHudState {
  active: boolean;
  banner: string;
  subtext: string;
  accent: string;
  intensity: number; // 0..1
}

export interface RemotePlayerState {
  id: string;
  callsign: string;
  skin: BallSkinId;
  arenaId: ArenaId;
  pos: Vec3;
  targetPos: Vec3;
  vel: Vec3;
  rollQuat: [number, number, number, number];
  fireball: boolean;
  grappleActive: boolean;
  grappleAnchor: Vec3;
  shieldActive: boolean;
  speed: number;
  lastSeen: number;
}

export interface PartyConfig {
  callsign: string;
  roomCode: string;
  serverUrl: string;
}

export interface PartyPeerSummary {
  id: string;
  callsign: string;
  skin: BallSkinId;
  arenaId: ArenaId;
}

export interface PartyHudState {
  status: PartyConnectionStatus;
  roomCode: string;
  callsign: string;
  serverUrl: string;
  localId: string | null;
  playerCount: number;
  peers: PartyPeerSummary[];
  error: string | null;
}

export interface ArenaDefinition {
  id: ArenaId;
  name: string;
  subtitle: string;
  tag: string;
  accentColor: string;
  secondaryColor: string;
  fogColor: string;
  theme: 'colosseum' | 'ilios' | 'lijiang';
  voidY: number;
  playerSpawn: Vec3;
  gauntletSpawn: Vec3;
  colliders: ArenaCollider[];
  enemySpawnPoints: {
    sniper: Vec3[];
    tank: Vec3[];
    support: Vec3[];
  };
  gauntletRings: GauntletRing[];
  isSafeFloorPoint: (x: number, z: number, margin?: number) => boolean;
}

export interface BallSkinMeta {
  id: BallSkinId;
  name: string;
  tagline: string;
  swatches: [string, string, string];
}

export interface GameSettings {
  sensitivity: number; // 0.3 to 2.5, default 1.0
  volume: number; // 0 to 1, default 0.7
  muted: boolean;
  showFps: boolean;
  invertY: boolean;
  ballSkin: BallSkinId;
  arenaId: ArenaId;
  slowMoKillcam: boolean;
}

export interface SandboxState {
  zeroGrappleCooldown: boolean;
  showTrajectoryArc: boolean;
  dummyCount: number;
}

export interface GrappleScreenProjection {
  x: number; // viewport % 0..100
  y: number; // viewport % 0..100
  visible: boolean;
}

export interface GrappleState {
  active: boolean;
  anchor: Vec3;
  ropeLength: number;
  cooldown: number;
  maxCooldown: number;
  targetColliderId: string | null;
  latchTime: number;
}

export interface PiledriverState {
  phase: 'idle' | 'windup' | 'slam';
  timer: number;
  cooldown: number;
  maxCooldown: number;
  canActivate: boolean;
  aimDir: Vec3;
}

export interface ShieldState {
  amount: number;
  maxAmount: number;
  duration: number;
  maxDuration: number;
  cooldown: number;
  maxCooldown: number;
  nearbyEnemies: number;
}

export interface PlayerState {
  pos: Vec3;
  vel: Vec3;
  radius: number;
  grounded: boolean;
  groundNormal: Vec3;
  coyoteTimer: number;
  jumpBufferTimer: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  fireball: boolean;
  fireballGrace: number;
  speed: number;
  horizontalSpeed: number;
  grapple: GrappleState;
  piledriver: PiledriverState;
  shield: ShieldState;
  /** Roll quaternion [x, y, z, w] for realistic ball mesh rolling */
  rollQuat: [number, number, number, number];
  /** Time since respawn or start for invulnerability flash */
  invulnTimer: number;
  /** Remaining Overdrive Speed power-up boost duration */
  overdriveTimer: number;
  lives: number;
}

export interface EnemyState {
  id: number;
  role: EnemyRole;
  name: string;
  pos: Vec3;
  vel: Vec3;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  grounded: boolean;
  facingYaw: number;
  fireCooldown: number;
  telegraphTimer: number; // > 0 when charging a shot
  telegraphTarget: Vec3;
  healTimer: number;
  lastHitByPlayerAt: number;
  lastHitCause: 'FIREBALL' | 'PILEDRIVER' | 'COLLISION';
  fireballHitCooldown: number;
  patrolTarget: Vec3;
  repathTimer: number;
  alive: boolean;
  hitFlash: number;
  /** Shield tank frontal shield strength */
  frontalShield: number;
  /** True for Giant Armored Titan Mech Boss */
  isBoss?: boolean;
  /** Boss shockwave ability cooldown */
  shockwaveCooldown?: number;
  /** Boss shockwave telegraph countdown (> 0 means charging slam!) */
  shockwaveTelegraph?: number;
  /** Boss shockwave blast radius */
  shockwaveRadius?: number;
  /** Boss shockwave damage (scales with boss tier) */
  shockwaveDamage?: number;
  /** Boss shockwave base cooldown (scales with boss tier) */
  shockwaveBaseCooldown?: number;
  /** Wave number this unit spawned on */
  waveLevel?: number;
  /** Wave-scaled movement speed */
  moveSpeed?: number;
  /** Wave-scaled recurring weapon fire interval */
  fireInterval?: number;
  /** Wave-scaled projectile velocity */
  projSpeed?: number;
  /** Wave-scaled projectile damage */
  projDamage?: number;
}

export interface ProjectileState {
  id: number;
  ownerId: number;
  role: EnemyRole;
  pos: Vec3;
  vel: Vec3;
  radius: number;
  damage: number;
  knockback: number;
  ttl: number;
}

export interface ShockwaveEvent {
  id: number;
  pos: Vec3;
  maxRadius: number;
  age: number;
  duration: number;
  color: string;
}

export interface KillfeedEntry {
  id: number;
  killer: string;
  verb: string;
  victim: string;
  via: 'VOID' | 'SLAM' | 'FIREBALL';
  isEnvironmental: boolean;
  timestamp: number;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  jumpPressed: boolean;
  grappleHeld: boolean;
  grapplePressed: boolean;
  grappleReleased: boolean;
  piledriverPressed: boolean;
  shieldPressed: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
}

export interface GrapplePreview {
  valid: boolean;
  point: Vec3;
  distance: number;
  colliderId: string | null;
}

export interface HudSnapshot {
  mode: GameMode;
  arenaId: ArenaId;
  arenaName: string;
  ballSkin: BallSkinId;
  phase: GamePhase;
  pointerLocked: boolean;
  fps: number;
  speed: number;
  fireball: boolean;
  fireballRatio: number; // 0..1 progress to fireball threshold
  hp: number;
  maxHp: number;
  shield: number;
  shieldMax: number;
  shieldDuration: number;
  shieldCooldown: number;
  shieldMaxCooldown: number;
  nearbyEnemies: number;
  grappleActive: boolean;
  grappleCooldown: number;
  grappleMaxCooldown: number;
  grapplePreviewValid: boolean;
  grapplePreviewDist: number;
  grapplePreviewScreen: GrappleScreenProjection;
  piledriverPhase: 'idle' | 'windup' | 'slam';
  piledriverCanUse: boolean;
  piledriverCooldown: number;
  piledriverMaxCooldown: number;
  lives: number;
  // Sandbox Trainer state
  sandbox: SandboxState;
  // Brawl stats
  wave: number;
  enemiesAlive: number;
  score: number;
  boops: number;
  kills: number;
  comboCount: number;
  comboLabel: string;
  comboTimer: number;
  killfeed: KillfeedEntry[];
  hitmarkerTimer: number;
  damageFlash: number;
  calloutText: string;
  calloutColor: string;
  calloutTimer: number;
  // Gauntlet stats
  gauntletTimeMs: number;
  gauntletRingIndex: number;
  gauntletTotalRings: number;
  gauntletSplitsMs: number[];
  gauntletLastDeltaMs: number | null;
  gauntletHasGhost: boolean;
  gauntletBestMs: number | null;
  gauntletMedal: MedalTier;
  gauntletNewPb: boolean;
  // Records
  brawlRecord: BrawlRecord;
  bossSurvivalRecord: BossSurvivalRecord;
  gauntletRecord: GauntletRecord | null;
  // v3 Boss Survival, Power-Ups, Slow-Mo & LAN Party
  activeBoss: {
    name: string;
    hp: number;
    maxHp: number;
    wave: number;
    telegraphing: boolean;
    telegraphProgress: number;
  } | null;
  overdriveTimer: number;
  activePowerUpsCount: number;
  slowMo: SlowMoHudState;
  party: PartyHudState;
}
