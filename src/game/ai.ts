import {
  ArenaCollider,
  ArenaDefinition,
  EnemyRole,
  EnemyState,
  PlayerState,
  PowerUpOrb,
  PowerUpType,
  ProjectileState,
  Vec3,
} from './types';
import { ARENAS, ENEMY_SPAWN_POINTS, isSafeFloorPoint, VOID_Y } from './arena';
import {
  GRAVITY,
  PILEDRIVER_RADIUS,
  resolveSphereWorldCollisions,
  v3,
  v3Clone,
  v3Len,
  v3Norm,
  v3Sub,
} from './physics';

let nextEnemyId = 1;
let nextProjectileId = 1;
let nextPowerUpId = 1;

export const BOSS_SHOCKWAVE_TELEGRAPH = 1.15;
export const BOSS_SHOCKWAVE_RADIUS = 11.5;
export const BOSS_SHOCKWAVE_COOLDOWN = 6.8;
/**
 * Maximum vertical foot clearance above the Boss's floor plane that the ground shockwave hits.
 * Player flat-ground jump apex reaches 2.56m clearance (~0.42s dodge window above 1.85m),
 * so timing a jump or grappling high genuinely dodges the wave!
 */
export const BOSS_SHOCKWAVE_MAX_FOOT_CLEARANCE = 1.85;

/**
 * Computes Boss Survival wave-clear score bonus.
 * Boss waves (every 3rd wave) ALWAYS pay significantly more than surrounding regular waves.
 */
export function getBossSurvivalWaveClearBonus(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  if (safeWave % 3 === 0) {
    const bossTier = Math.floor(safeWave / 3);
    return 600 * safeWave + 500 * bossTier;
  }
  return 400 * safeWave;
}

function formatBossNumeral(tier: number): string {
  const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return numerals[tier - 1] ?? `${tier}`;
}

function computeWaveScaledStats(role: EnemyRole, wave: number) {
  const cfg = ROLE_CONFIG[role];
  const w = Math.max(0, wave - 1);
  return {
    moveSpeed: cfg.speed * (1 + Math.min(0.45, w * 0.035)),
    fireInterval: Math.max(cfg.fireInterval * 0.52, cfg.fireInterval * Math.pow(0.955, w)),
    projSpeed: cfg.projSpeed * (1 + Math.min(0.35, w * 0.028)),
    projDamage: Math.round(cfg.projDamage * (1 + Math.min(0.75, w * 0.05))),
    frontalShield: cfg.frontalShield > 0 ? cfg.frontalShield + w * 18 : 0,
  };
}

const ROLE_CONFIG: Record<
  EnemyRole,
  {
    name: string;
    hp: number;
    radius: number;
    height: number;
    speed: number;
    fireInterval: number;
    telegraph: number;
    projSpeed: number;
    projDamage: number;
    knockbackScale: number;
    frontalShield: number;
  }
> = {
  sniper: {
    name: 'SNIPER',
    hp: 120,
    radius: 0.72,
    height: 2.0,
    speed: 6.2,
    fireInterval: 2.7,
    telegraph: 0.52,
    projSpeed: 42,
    projDamage: 34,
    knockbackScale: 1.18,
    frontalShield: 0,
  },
  tank: {
    name: 'SHIELD TANK',
    hp: 260,
    radius: 1.02,
    height: 2.4,
    speed: 4.8,
    fireInterval: 2.2,
    telegraph: 0.34,
    projSpeed: 24,
    projDamage: 26,
    knockbackScale: 0.88,
    frontalShield: 120,
  },
  support: {
    name: 'SUPPORT',
    hp: 155,
    radius: 0.78,
    height: 2.0,
    speed: 6.8,
    fireInterval: 2.0,
    telegraph: 0.28,
    projSpeed: 26,
    projDamage: 18,
    knockbackScale: 1.08,
    frontalShield: 0,
  },
  boss: {
    name: 'TITAN MECH BOSS',
    hp: 920,
    radius: 2.05,
    height: 4.5,
    speed: 4.5,
    fireInterval: 2.4,
    telegraph: 0.62,
    projSpeed: 30,
    projDamage: 38,
    knockbackScale: 0.68,
    frontalShield: 240,
  },
};

const BOSS_SPAWN_POINTS: Record<ArenaDefinition['id'], Vec3> = {
  'neo-colosseum': { x: 0, y: 2.2, z: -13.0 },
  'ilios-well': { x: 0, y: 2.2, z: -13.5 },
  'lijiang-garden': { x: 0, y: 2.2, z: -15.5 },
};

const POWERUP_SPOTS: Record<ArenaDefinition['id'], Vec3[]> = {
  'neo-colosseum': [
    { x: 10.5, y: 1.4, z: 0 },
    { x: -10.5, y: 1.4, z: 0 },
    { x: 0, y: 1.4, z: -12.0 },
    { x: 22.8, y: 5.9, z: 0 },
    { x: -22.8, y: 5.9, z: 0 },
    { x: 0, y: 1.4, z: 12.5 },
  ],
  'ilios-well': [
    { x: 12.5, y: 1.4, z: 0 },
    { x: -12.5, y: 1.4, z: 0 },
    { x: 0, y: 1.4, z: -12.5 },
    { x: 24.5, y: 5.0, z: 0 },
    { x: -24.5, y: 5.0, z: 0 },
    { x: 11.5, y: 1.4, z: 11.5 },
  ],
  'lijiang-garden': [
    { x: 20.5, y: 1.4, z: 0 },
    { x: -20.5, y: 1.4, z: 0 },
    { x: 0, y: 1.4, z: -16.5 },
    { x: 8.5, y: 1.4, z: 8.5 },
    { x: -8.5, y: 1.4, z: 8.5 },
    { x: 31.0, y: 1.4, z: 0 },
  ],
};

export function createWaveEnemies(
  wave: number,
  arena: ArenaDefinition = ARENAS['neo-colosseum']
): EnemyState[] {
  const count = Math.min(10, 3 + Math.max(1, wave));
  const cycle: ('sniper' | 'tank' | 'support')[] = ['sniper', 'tank', 'support', 'sniper', 'tank'];
  const roster: EnemyRole[] = [];
  for (let i = 0; i < count; i++) {
    roster.push(cycle[(i + Math.max(0, wave - 1)) % cycle.length]);
  }

  const roleCounts: Record<'sniper' | 'tank' | 'support', number> = {
    sniper: 0,
    tank: 0,
    support: 0,
  };
  const spawnMap = arena.enemySpawnPoints ?? ENEMY_SPAWN_POINTS;

  return roster.map((role) => {
    const standardRole = role === 'boss' ? 'tank' : role;
    const cfg = ROLE_CONFIG[standardRole];
    const scaled = computeWaveScaledStats(standardRole, wave);
    const spawns = spawnMap[standardRole];
    const idx = roleCounts[standardRole] % spawns.length;
    roleCounts[standardRole]++;
    const sp = spawns[idx];
    // Slight jitter if wrapping
    const jitter =
      roleCounts[standardRole] > spawns.length
        ? (roleCounts[standardRole] - spawns.length) * 1.6
        : 0;
    const pos: Vec3 = { x: sp.x + jitter * 0.4, y: sp.y, z: sp.z - jitter * 0.4 };
    const scaledHp = cfg.hp + Math.max(0, wave - 1) * 16;

    return {
      id: nextEnemyId++,
      role: standardRole,
      name: cfg.name,
      pos,
      vel: v3(),
      radius: cfg.radius,
      height: cfg.height,
      hp: scaledHp,
      maxHp: scaledHp,
      grounded: false,
      facingYaw: 0,
      fireCooldown: Math.max(0.65, scaled.fireInterval * (0.55 + Math.random() * 0.5)),
      telegraphTimer: 0,
      telegraphTarget: v3(),
      healTimer: 1.5,
      lastHitByPlayerAt: -99,
      lastHitCause: 'COLLISION',
      fireballHitCooldown: 0,
      patrolTarget: v3Clone(pos),
      repathTimer: 1.0 + Math.random() * 1.5,
      alive: true,
      hitFlash: 0,
      frontalShield: scaled.frontalShield,
      waveLevel: wave,
      moveSpeed: scaled.moveSpeed,
      fireInterval: scaled.fireInterval,
      projSpeed: scaled.projSpeed,
      projDamage: scaled.projDamage,
    };
  });
}

/**
 * Escalating Endless Boss Wave Survival roster across all 3 arenas.
 * Introduces a Giant Armored Titan Mech Boss every 3rd wave (Wave 3, 6, 9, ...)
 * and scales squad count, speed, cadence, projectile damage, and Boss stats across Waves 1-10+!
 */
export function createBossSurvivalWave(
  wave: number,
  arena: ArenaDefinition = ARENAS['neo-colosseum']
): EnemyState[] {
  const safeWave = Math.max(1, Math.floor(wave));
  const isBossWave = safeWave % 3 === 0;
  const bossTier = Math.max(1, Math.floor(safeWave / 3));

  // Progressively scale enemy count across Waves 1-10+ without plateauing at Wave 5:
  // Regular waves: W1=4, W2=5, W4=6, W5=7, W7=8, W8=9, W10=10, W11=11, W13+=12
  // Boss waves: W3=Boss+3, W6=Boss+4, W9=Boss+5, W12=Boss+6, W15+=Boss+7
  const baseCount = isBossWave
    ? Math.min(7, 2 + bossTier)
    : Math.min(12, 3 + safeWave - Math.floor(safeWave / 3));

  const cycle: ('sniper' | 'tank' | 'support')[] = ['tank', 'sniper', 'support', 'tank', 'sniper'];
  const roster: ('sniper' | 'tank' | 'support')[] = [];
  for (let i = 0; i < baseCount; i++) {
    roster.push(cycle[(i + safeWave - 1) % cycle.length]);
  }

  const roleCounts: Record<'sniper' | 'tank' | 'support', number> = {
    sniper: 0,
    tank: 0,
    support: 0,
  };
  const spawnMap = arena.enemySpawnPoints ?? ENEMY_SPAWN_POINTS;

  const squad: EnemyState[] = roster.map((role) => {
    const cfg = ROLE_CONFIG[role];
    const scaled = computeWaveScaledStats(role, safeWave);
    const spawns = spawnMap[role];
    const idx = roleCounts[role] % spawns.length;
    roleCounts[role]++;
    const sp = spawns[idx];
    const wrap = Math.max(0, roleCounts[role] - spawns.length);
    const pos: Vec3 = { x: sp.x + wrap * 1.1, y: sp.y, z: sp.z - wrap * 1.1 };
    const scaledHp = cfg.hp + (safeWave - 1) * 22;

    return {
      id: nextEnemyId++,
      role,
      name: cfg.name,
      pos,
      vel: v3(),
      radius: cfg.radius,
      height: cfg.height,
      hp: scaledHp,
      maxHp: scaledHp,
      grounded: false,
      facingYaw: 0,
      fireCooldown: Math.max(0.6, scaled.fireInterval * (0.55 + Math.random() * 0.45)),
      telegraphTimer: 0,
      telegraphTarget: v3(),
      healTimer: 1.5,
      lastHitByPlayerAt: -99,
      lastHitCause: 'COLLISION',
      fireballHitCooldown: 0,
      patrolTarget: v3Clone(pos),
      repathTimer: 1.0 + Math.random() * 1.5,
      alive: true,
      hitFlash: 0,
      frontalShield: scaled.frontalShield,
      isBoss: false,
      waveLevel: safeWave,
      moveSpeed: scaled.moveSpeed,
      fireInterval: scaled.fireInterval,
      projSpeed: scaled.projSpeed,
      projDamage: scaled.projDamage,
    };
  });

  if (isBossWave) {
    const cfg = ROLE_CONFIG.boss;
    const scaled = computeWaveScaledStats('boss', safeWave);
    const bossSpawn = BOSS_SPAWN_POINTS[arena.id] ?? { x: 0, y: 2.2, z: -13.0 };
    const bossHp = cfg.hp + (bossTier - 1) * 380;
    const roman = formatBossNumeral(bossTier);
    const shockwaveBaseCooldown = Math.max(4.4, BOSS_SHOCKWAVE_COOLDOWN - (bossTier - 1) * 0.45);
    const shockwaveDamage = Math.min(88, 48 + (bossTier - 1) * 8);
    const shockwaveRadius = Math.min(13.5, BOSS_SHOCKWAVE_RADIUS + (bossTier - 1) * 0.45);
    squad.unshift({
      id: nextEnemyId++,
      role: 'boss',
      name: `TITAN MECH MK-${roman}`,
      pos: v3Clone(bossSpawn),
      vel: v3(),
      radius: cfg.radius,
      height: cfg.height,
      hp: bossHp,
      maxHp: bossHp,
      grounded: false,
      facingYaw: 0,
      fireCooldown: Math.max(1.0, scaled.fireInterval * 0.75),
      telegraphTimer: 0,
      telegraphTarget: v3(),
      healTimer: 99,
      lastHitByPlayerAt: -99,
      lastHitCause: 'COLLISION',
      fireballHitCooldown: 0,
      patrolTarget: v3Clone(bossSpawn),
      repathTimer: 2.2,
      alive: true,
      hitFlash: 0,
      frontalShield: cfg.frontalShield + (bossTier - 1) * 80,
      isBoss: true,
      shockwaveCooldown: Math.max(3.2, 4.5 - (bossTier - 1) * 0.35),
      shockwaveTelegraph: 0,
      shockwaveRadius,
      shockwaveDamage,
      shockwaveBaseCooldown,
      waveLevel: safeWave,
      moveSpeed: scaled.moveSpeed,
      fireInterval: scaled.fireInterval,
      projSpeed: scaled.projSpeed,
      projDamage: scaled.projDamage,
    });
  }

  return squad;
}

const POWERUP_TYPES: PowerUpType[] = ['mega-shield', 'overdrive', 'grapple-reset'];

/** Spawns glowing collectible 3D Arena Power-Up Orbs at curated arena hotspots */
export function createArenaPowerUpOrbs(
  arena: ArenaDefinition,
  count = 2,
  existing: PowerUpOrb[] = []
): PowerUpOrb[] {
  const safeCheck = arena.isSafeFloorPoint ?? isSafeFloorPoint;
  const spots = (POWERUP_SPOTS[arena.id] ?? POWERUP_SPOTS['neo-colosseum']).filter((s) =>
    safeCheck(s.x, s.z, 0.4)
  );
  const available = spots.filter(
    (s) =>
      !existing.some(
        (orb) => !orb.collected && Math.hypot(orb.pos.x - s.x, orb.pos.z - s.z) < 2.0
      )
  );

  if (available.length === 0) return [];
  const pool = [...available];
  const created: PowerUpOrb[] = [];

  for (let i = 0; i < count && pool.length > 0; i++) {
    const pickIdx = Math.floor(Math.random() * pool.length);
    const spot = pool.splice(pickIdx, 1)[0];
    const type = POWERUP_TYPES[(nextPowerUpId + i) % POWERUP_TYPES.length];
    created.push({
      id: nextPowerUpId++,
      type,
      pos: v3Clone(spot),
      radius: 1.05,
      bobPhase: Math.random() * Math.PI * 2,
      ttl: 28,
      collected: false,
    });
  }

  return created;
}

/** Spawns a 4-bot practice squad for Sandbox Trainer mode */
export function createSandboxDummySquad(arena: ArenaDefinition): EnemyState[] {
  const roles: ('sniper' | 'tank' | 'support')[] = ['tank', 'tank', 'support', 'sniper'];
  const roleCounts: Record<'sniper' | 'tank' | 'support', number> = {
    sniper: 0,
    tank: 0,
    support: 0,
  };

  return roles.map((role) => {
    const cfg = ROLE_CONFIG[role];
    const spawns = arena.enemySpawnPoints[role];
    const idx = roleCounts[role] % spawns.length;
    roleCounts[role]++;
    const sp = spawns[idx];
    const jitter = (Math.random() - 0.5) * 1.2;
    const pos: Vec3 = { x: sp.x + jitter, y: sp.y, z: sp.z + jitter };

    return {
      id: nextEnemyId++,
      role,
      name: `DUMMY ${cfg.name}`,
      pos,
      vel: v3(),
      radius: cfg.radius,
      height: cfg.height,
      hp: cfg.hp,
      maxHp: cfg.hp,
      grounded: false,
      facingYaw: 0,
      fireCooldown: 99,
      telegraphTimer: 0,
      telegraphTarget: v3(),
      healTimer: 2.0,
      lastHitByPlayerAt: -99,
      lastHitCause: 'COLLISION',
      fireballHitCooldown: 0,
      patrolTarget: v3Clone(pos),
      repathTimer: 2.0 + Math.random() * 1.5,
      alive: true,
      hitFlash: 0,
      frontalShield: cfg.frontalShield,
    };
  });
}

export interface EnemyEliminationEvent {
  enemy: EnemyState;
  via: 'VOID' | 'SLAM' | 'FIREBALL';
  isEnvironmental: boolean;
}

export interface BossShockwaveEvent {
  bossId: number;
  pos: Vec3;
  radius: number;
}

export interface AiStepResult {
  eliminations: EnemyEliminationEvent[];
  fireballHits: { enemyId: number; pos: Vec3; impulse: number }[];
  playerDamageTaken: number;
  shotsFired: EnemyRole[];
  bossShockwaves: BossShockwaveEvent[];
}

/** Applies Piledriver shockwave knockup & damage to nearby enemies */
export function applyPiledriverShockwave(
  impactPos: Vec3,
  enemies: EnemyState[],
  simTime: number
): { hitCount: number; eliminations: EnemyEliminationEvent[] } {
  let hitCount = 0;
  const eliminations: EnemyEliminationEvent[] = [];

  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const diff = v3Sub(enemy.pos, impactPos);
    const dist = v3Len(diff);
    if (dist <= PILEDRIVER_RADIUS) {
      hitCount++;
      const falloff = 1 - (dist / PILEDRIVER_RADIUS) * 0.6;
      const damage = Math.round(92 * falloff);
      enemy.hp -= damage;
      enemy.hitFlash = 0.25;
      enemy.lastHitByPlayerAt = simTime;
      enemy.lastHitCause = 'PILEDRIVER';

      // Pop enemies violently upward + gentle outward nudge so player can air-boop them!
      const horiz = v3Norm({ x: diff.x, y: 0, z: diff.z });
      const cfg = ROLE_CONFIG[enemy.role];
      enemy.vel.x += horiz.x * 7.5 * falloff * cfg.knockbackScale;
      enemy.vel.z += horiz.z * 7.5 * falloff * cfg.knockbackScale;
      enemy.vel.y = Math.max(enemy.vel.y, 13.8 * falloff + 4.5);
      enemy.grounded = false;

      // Interrupt charging Boss ground shockwave when popped airborne!
      if (enemy.isBoss && (enemy.shockwaveTelegraph ?? 0) > 0) {
        enemy.shockwaveTelegraph = 0;
        enemy.shockwaveCooldown = Math.max(enemy.shockwaveCooldown ?? 0, 2.2);
      }

      if (enemy.hp <= 0) {
        enemy.alive = false;
        eliminations.push({ enemy, via: 'SLAM', isEnvironmental: false });
      }
    }
  }

  return { hitCount, eliminations };
}

export interface AiCombatOptions {
  arena?: ArenaDefinition;
  passiveEnemies?: boolean;
}

/** Updates all AI enemies, player-vs-enemy Fireball/bump collisions, and enemy projectiles */
export function stepAiAndCombat(
  player: PlayerState,
  enemies: EnemyState[],
  projectiles: ProjectileState[],
  colliders: ArenaCollider[],
  simTime: number,
  dt: number,
  options: AiCombatOptions = {}
): AiStepResult {
  const eliminations: EnemyEliminationEvent[] = [];
  const fireballHits: { enemyId: number; pos: Vec3; impulse: number }[] = [];
  const shotsFired: EnemyRole[] = [];
  const bossShockwaves: BossShockwaveEvent[] = [];
  let playerDamageTaken = 0;

  const arena = options.arena ?? ARENAS['neo-colosseum'];
  const safeCheck = arena.isSafeFloorPoint ?? isSafeFloorPoint;
  const voidThreshold = arena.voidY ?? VOID_Y;
  const passiveEnemies = options.passiveEnemies ?? false;

  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const cfg = ROLE_CONFIG[enemy.role];
    enemy.fireballHitCooldown = Math.max(0, enemy.fireballHitCooldown - dt);
    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);

    // Facing toward player
    const toPlayer = v3Sub(player.pos, enemy.pos);
    const distToPlayer = v3Len(toPlayer);
    enemy.facingYaw = Math.atan2(-toPlayer.x, -toPlayer.z);

    // AI steering ONLY when grounded and not recently launched at high speed
    const unitSpeed = enemy.moveSpeed ?? cfg.speed;
    const horizSpeed = Math.hypot(enemy.vel.x, enemy.vel.z);
    const beingKnocked = !enemy.grounded || horizSpeed > unitSpeed + 5.5;

    if (!beingKnocked) {
      enemy.repathTimer -= dt;
      if (enemy.repathTimer <= 0) {
        enemy.repathTimer = 1.6 + Math.random() * 1.4;
        // Pick smart tactical spot away from edges (arena-aware!)
        const angle = Math.atan2(enemy.pos.z, enemy.pos.x) + (Math.random() - 0.5) * 1.4;
        const desiredR =
          arena.id === 'ilios-well'
            ? 12.8
            : enemy.role === 'sniper'
              ? 14.5
              : enemy.role === 'support'
                ? 11.5
                : 8.5;
        let tx = Math.cos(angle) * desiredR;
        let tz = Math.sin(angle) * desiredR;

        // If on high ground balcony / terrace, stay patrolling along balcony safely
        if (enemy.pos.y > 2.8 && Math.abs(enemy.pos.x) > 18.5) {
          tx = Math.sign(enemy.pos.x) * (arena.id === 'ilios-well' ? 24.5 : 22.8);
          tz = (Math.random() - 0.5) * 11.0;
        } else if (arena.id === 'lijiang-garden' && Math.abs(enemy.pos.x) > 27.5) {
          tx = Math.sign(enemy.pos.x) * 31.2;
          tz = (Math.random() - 0.5) * 10.0;
        } else if (!safeCheck(tx, tz, 2.2)) {
          const fallbackR = arena.id === 'ilios-well' ? 13.5 : 8.5;
          tx = Math.cos(angle) * fallbackR;
          tz = Math.sin(angle) * fallbackR;
          if (!safeCheck(tx, tz, 2.0)) {
            tx = enemy.pos.x;
            tz = enemy.pos.z;
          }
        }
        enemy.patrolTarget = { x: tx, y: enemy.pos.y, z: tz };
      }

      // Compute desired velocity
      let moveX = 0;
      let moveZ = 0;
      const toTargetX = enemy.patrolTarget.x - enemy.pos.x;
      const toTargetZ = enemy.patrolTarget.z - enemy.pos.z;
      const tDist = Math.hypot(toTargetX, toTargetZ);

      if (
        !passiveEnemies &&
        (enemy.role === 'tank' || enemy.role === 'boss') &&
        distToPlayer < 24 &&
        distToPlayer > (enemy.isBoss ? 6.5 : 5)
      ) {
        // Tanks & Titan Bosses advance steadily toward player while respecting ledges
        moveX = toPlayer.x / (distToPlayer || 1);
        moveZ = toPlayer.z / (distToPlayer || 1);
      } else if (tDist > 1.2) {
        moveX = toTargetX / tDist;
        moveZ = toTargetZ / tDist;
      }

      // === EDGE-AVOIDANCE SAFETY CHECK ===
      const probeX = enemy.pos.x + moveX * 2.4;
      const probeZ = enemy.pos.z + moveZ * 2.4;
      if (!safeCheck(probeX, probeZ, 1.9)) {
        // Steer cleanly back toward nearest arena-safe anchor!
        let safeCenter: { x: number; z: number };
        if (enemy.pos.y > 2.8 && Math.abs(enemy.pos.x) > 18.5) {
          safeCenter = { x: Math.sign(enemy.pos.x) * (arena.id === 'ilios-well' ? 24.5 : 22.5), z: 0 };
        } else if (arena.id === 'ilios-well') {
          const ang = Math.atan2(enemy.pos.z, enemy.pos.x);
          safeCenter = { x: Math.cos(ang) * 13.5, z: Math.sin(ang) * 13.5 };
        } else if (arena.id === 'lijiang-garden' && Math.abs(enemy.pos.x) > 27.0) {
          safeCenter = { x: Math.sign(enemy.pos.x) * 31.0, z: 0 };
        } else if (arena.id === 'lijiang-garden' && Math.abs(enemy.pos.x) > 13.2) {
          safeCenter = { x: Math.sign(enemy.pos.x) * 10.0, z: 0 };
        } else {
          safeCenter = { x: 0, z: 0 };
        }
        const backX = safeCenter.x - enemy.pos.x;
        const backZ = safeCenter.z - enemy.pos.z;
        const bLen = Math.hypot(backX, backZ) || 1;
        moveX = backX / bLen;
        moveZ = backZ / bLen;
      }

      const speedMult = passiveEnemies ? 0.45 : 1.0;
      const desiredVx = moveX * unitSpeed * speedMult;
      const desiredVz = moveZ * unitSpeed * speedMult;
      const accel = Math.min(1, 7.0 * dt);
      enemy.vel.x += (desiredVx - enemy.vel.x) * accel;
      enemy.vel.z += (desiredVz - enemy.vel.z) * accel;
    } else if (enemy.grounded) {
      // Friction slowing down after high-speed knockback slide
      const slideDrag = Math.max(0, 1 - 2.6 * dt);
      enemy.vel.x *= slideDrag;
      enemy.vel.z *= slideDrag;
    }

    // Gravity & integration
    enemy.vel.y -= GRAVITY * dt;
    enemy.pos.x += enemy.vel.x * dt;
    enemy.pos.y += enemy.vel.y * dt;
    enemy.pos.z += enemy.vel.z * dt;

    // World collision for enemy sphere
    const col = resolveSphereWorldCollisions(enemy.pos, enemy.vel, enemy.radius, colliders, 0.25);
    enemy.grounded = col.grounded;

    // Support healing aura for nearby damaged squadmates
    if (enemy.role === 'support') {
      enemy.healTimer -= dt;
      if (enemy.healTimer <= 0) {
        enemy.healTimer = 1.4;
        for (const ally of enemies) {
          if (!ally.alive || ally.id === enemy.id) continue;
          if (v3Len(v3Sub(ally.pos, enemy.pos)) < 12 && ally.hp < ally.maxHp) {
            ally.hp = Math.min(ally.maxHp, ally.hp + 18);
          }
        }
      }
    }

    // === TITAN MECH BOSS TELEGRAPHED GROUND SHOCKWAVE ===
    if (enemy.isBoss && !passiveEnemies) {
      const radius = enemy.shockwaveRadius ?? BOSS_SHOCKWAVE_RADIUS;
      if ((enemy.shockwaveTelegraph ?? 0) > 0) {
        // Booping or slamming a charging Boss airborne cancels the ground shockwave!
        if (!enemy.grounded || enemy.pos.y <= -2) {
          enemy.shockwaveTelegraph = 0;
          enemy.shockwaveCooldown = Math.max(enemy.shockwaveCooldown ?? 0, 2.2);
        } else {
          enemy.shockwaveTelegraph = Math.max(0, (enemy.shockwaveTelegraph ?? 0) - dt);
          if (enemy.shockwaveTelegraph <= 0 && enemy.grounded) {
            const floorY = enemy.pos.y - enemy.radius;
            bossShockwaves.push({
              bossId: enemy.id,
              // Renderer places shockwave rings at sw.pos.y - 0.8 -> floorY + 0.08m flush on deck
              pos: { x: enemy.pos.x, y: floorY + 0.88, z: enemy.pos.z },
              radius,
            });
            enemy.shockwaveCooldown = enemy.shockwaveBaseCooldown ?? BOSS_SHOCKWAVE_COOLDOWN;

            // Realistic jumpable vertical hit band: player foot clearance < 1.85m above Boss floor plane
            // (flat jump reaches 2.56m apex, giving a crisp ~0.42s jump-dodge window!)
            const horizDist = Math.hypot(player.pos.x - enemy.pos.x, player.pos.z - enemy.pos.z);
            const footClearance = (player.pos.y - player.radius) - floorY;
            if (
              horizDist <= radius &&
              footClearance > -1.5 &&
              footClearance < BOSS_SHOCKWAVE_MAX_FOOT_CLEARANCE &&
              player.invulnTimer <= 0
            ) {
              let remaining = enemy.shockwaveDamage ?? 48;
              if (player.shield.amount > 0) {
                const absorbed = Math.min(player.shield.amount, remaining);
                player.shield.amount -= absorbed;
                remaining -= absorbed;
              }
              if (remaining > 0) {
                player.hp = Math.max(0, player.hp - remaining);
                playerDamageTaken += remaining;
              }
              const push = v3Norm({
                x: player.pos.x - enemy.pos.x,
                y: 0,
                z: player.pos.z - enemy.pos.z,
              });
              player.vel.x += push.x * 16;
              player.vel.z += push.z * 16;
              player.vel.y = Math.max(player.vel.y, 11.5);
              player.grounded = false;
            }
          }
        }
      } else if (enemy.pos.y > -2) {
        enemy.shockwaveCooldown = Math.max(
          0,
          (enemy.shockwaveCooldown ?? enemy.shockwaveBaseCooldown ?? BOSS_SHOCKWAVE_COOLDOWN) - dt
        );
        if (enemy.shockwaveCooldown <= 0 && distToPlayer < radius + 5.5 && enemy.grounded) {
          enemy.shockwaveTelegraph = BOSS_SHOCKWAVE_TELEGRAPH;
        }
      }
    }

    // Telegraphed weapon firing (disabled for passive Sandbox dummies)
    if (!passiveEnemies && distToPlayer < 46 && enemy.pos.y > -2) {
      if (enemy.telegraphTimer > 0) {
        enemy.telegraphTimer -= dt;
        // Track player slightly during early telegraph, lock on late so player can dodge!
        if (enemy.telegraphTimer > cfg.telegraph * 0.35) {
          enemy.telegraphTarget = v3Clone(player.pos);
        }
        if (enemy.telegraphTimer <= 0) {
          const muzzle: Vec3 = {
            x: enemy.pos.x,
            y: enemy.pos.y + (enemy.isBoss ? 1.55 : 0.65),
            z: enemy.pos.z,
          };
          const dir = v3Norm(v3Sub(enemy.telegraphTarget, muzzle));
          const pSpeed = enemy.projSpeed ?? cfg.projSpeed;
          const pDmg = enemy.projDamage ?? cfg.projDamage;
          if (enemy.isBoss) {
            // Twin shoulder plasma cannon volley!
            const perpX = -dir.z;
            const perpZ = dir.x;
            for (const spread of [-0.11, 0.11]) {
              const sDir = v3Norm({
                x: dir.x + perpX * spread,
                y: dir.y,
                z: dir.z + perpZ * spread,
              });
              projectiles.push({
                id: nextProjectileId++,
                ownerId: enemy.id,
                role: 'boss',
                pos: { x: muzzle.x + perpX * spread * 6, y: muzzle.y, z: muzzle.z + perpZ * spread * 6 },
                vel: {
                  x: sDir.x * pSpeed,
                  y: sDir.y * pSpeed,
                  z: sDir.z * pSpeed,
                },
                radius: 0.56,
                damage: pDmg,
                knockback: 7.5,
                ttl: 3.1,
              });
            }
          } else {
            projectiles.push({
              id: nextProjectileId++,
              ownerId: enemy.id,
              role: enemy.role,
              pos: muzzle,
              vel: {
                x: dir.x * pSpeed,
                y: dir.y * pSpeed,
                z: dir.z * pSpeed,
              },
              radius: enemy.role === 'sniper' ? 0.26 : enemy.role === 'tank' ? 0.45 : 0.34,
              damage: pDmg,
              knockback: enemy.role === 'tank' ? 5.5 : 2.5,
              ttl: 2.8,
            });
          }
          shotsFired.push(enemy.role);
          const fireInt = enemy.fireInterval ?? cfg.fireInterval;
          enemy.fireCooldown = fireInt * (0.85 + Math.random() * 0.3);
        }
      } else {
        enemy.fireCooldown -= dt;
        if (enemy.fireCooldown <= 0) {
          enemy.telegraphTimer = cfg.telegraph;
          enemy.telegraphTarget = v3Clone(player.pos);
        }
      }
    }

    // === PLAYER BALL VS ENEMY COLLISION (FIREBALL BOOP!) ===
    const delta = v3Sub(enemy.pos, player.pos);
    const dist = v3Len(delta);
    const hitRange = player.radius + enemy.radius + (player.fireball ? 0.58 : 0.12);

    if (dist < hitRange) {
      const pushDir =
        dist > 1e-4 ? { x: delta.x / dist, y: 0, z: delta.z / dist } : { x: 0, y: 0, z: -1 };
      const pushNorm = v3Norm(pushDir);

      if (player.fireball && enemy.fireballHitCooldown <= 0) {
        // MASSIVE FIREBALL BOOP!!
        enemy.fireballHitCooldown = 0.45;
        enemy.hitFlash = 0.32;
        enemy.lastHitByPlayerAt = simTime;
        enemy.lastHitCause = 'FIREBALL';

        // Combine ball velocity direction + contact normal for intuitive, lethal boops!
        const ballVelHoriz = v3Norm({ x: player.vel.x, y: 0, z: player.vel.z });
        const boopDir = v3Norm({
          x: ballVelHoriz.x * 0.72 + pushNorm.x * 0.28,
          y: 0,
          z: ballVelHoriz.z * 0.72 + pushNorm.z * 0.28,
        });

        const speedFactor = Math.min(1.45, Math.max(0.95, player.speed / 22));
        const knockSpeed = 29.5 * speedFactor * cfg.knockbackScale;

        enemy.vel.x = boopDir.x * knockSpeed;
        enemy.vel.z = boopDir.z * knockSpeed;
        enemy.vel.y = 9.2 * cfg.knockbackScale;
        enemy.grounded = false;

        // Fireball booping a charging Boss airborne cancels its ground shockwave!
        if (enemy.isBoss && (enemy.shockwaveTelegraph ?? 0) > 0) {
          enemy.shockwaveTelegraph = 0;
          enemy.shockwaveCooldown = Math.max(enemy.shockwaveCooldown ?? 0, 2.2);
        }

        const hasShield = (enemy.role === 'tank' || enemy.role === 'boss') && enemy.frontalShield > 0;
        const dmg = enemy.isBoss ? (hasShield ? 60 : 90) : hasShield ? 45 : 65;
        if (hasShield) {
          enemy.frontalShield = Math.max(0, enemy.frontalShield - (enemy.isBoss ? 75 : 60));
        }
        enemy.hp -= dmg;

        fireballHits.push({
          enemyId: enemy.id,
          pos: v3Clone(enemy.pos),
          impulse: knockSpeed,
        });

        if (enemy.hp <= 0) {
          enemy.alive = false;
          eliminations.push({ enemy, via: 'FIREBALL', isEnvironmental: false });
          continue;
        }
      } else if (!player.fireball) {
        // Regular non-fireball rolling bump
        const pen = hitRange - dist;
        enemy.pos.x += pushNorm.x * pen * 0.65;
        enemy.pos.z += pushNorm.z * pen * 0.65;
        if (player.horizontalSpeed > 7) {
          enemy.vel.x += pushNorm.x * 6.5;
          enemy.vel.z += pushNorm.z * 6.5;
          enemy.lastHitByPlayerAt = simTime;
          enemy.lastHitCause = 'COLLISION';
        }
      }
    }

    // === ENVIRONMENTAL VOID KILL CHECK ===
    if (enemy.pos.y < voidThreshold) {
      enemy.alive = false;
      const playerCredited = simTime - enemy.lastHitByPlayerAt <= 7.0;
      eliminations.push({
        enemy,
        via: 'VOID',
        isEnvironmental: playerCredited,
      });
    }
  }

  // === STEP PROJECTILES ===
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.ttl -= dt;
    p.pos.x += p.vel.x * dt;
    p.pos.y += p.vel.y * dt;
    p.pos.z += p.vel.z * dt;

    if (p.ttl <= 0) {
      projectiles.splice(i, 1);
      continue;
    }

    // Check hit against player ball
    const dPlayer = v3Len(v3Sub(p.pos, player.pos));
    if (dPlayer < player.radius + p.radius) {
      if (player.invulnTimer <= 0) {
        let remaining = p.damage;
        if (player.shield.amount > 0) {
          const absorbed = Math.min(player.shield.amount, remaining);
          player.shield.amount -= absorbed;
          remaining -= absorbed;
        }
        if (remaining > 0) {
          player.hp = Math.max(0, player.hp - remaining);
          playerDamageTaken += remaining;
        }
        // Subtle knockback on ball unless in full Fireball
        if (!player.fireball) {
          const pDir = v3Norm(p.vel);
          player.vel.x += pDir.x * p.knockback;
          player.vel.z += pDir.z * p.knockback;
        }
      }
      projectiles.splice(i, 1);
      continue;
    }

    // Check hit against solid arena geometry (pillars, walls, decks)
    let hitWall = false;
    for (const col of colliders) {
      if (col.kind === 'box') {
        if (
          p.pos.x >= col.min.x &&
          p.pos.x <= col.max.x &&
          p.pos.y >= col.min.y &&
          p.pos.y <= col.max.y &&
          p.pos.z >= col.min.z &&
          p.pos.z <= col.max.z
        ) {
          if (col.ramp) {
            const axisLen =
              col.ramp.axis === 'x' ? col.max.x - col.min.x : col.max.z - col.min.z;
            const rawT =
              col.ramp.axis === 'x'
                ? (p.pos.x - col.min.x) / axisLen
                : (p.pos.z - col.min.z) / axisLen;
            const t = Math.max(0, Math.min(1, rawT));
            const frac = col.ramp.dir === 1 ? t : 1 - t;
            const surfY = col.ramp.yLow + frac * (col.ramp.yHigh - col.ramp.yLow);
            if (p.pos.y <= surfY) {
              hitWall = true;
              break;
            }
          } else {
            hitWall = true;
            break;
          }
        }
      } else {
        if (p.pos.y >= col.yMin && p.pos.y <= col.yMax) {
          const dx = p.pos.x - col.x;
          const dz = p.pos.z - col.z;
          if (dx * dx + dz * dz <= col.radius * col.radius) {
            hitWall = true;
            break;
          }
        }
      }
    }
    if (hitWall) {
      projectiles.splice(i, 1);
    }
  }

  return { eliminations, fireballHits, playerDamageTaken, shotsFired, bossShockwaves };
}
