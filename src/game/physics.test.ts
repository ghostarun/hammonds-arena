import { describe, expect, it } from 'vitest';
import {
  ARENA_COLLIDERS,
  ARENA_LIST,
  GAUNTLET_RINGS,
  getArenaById,
  isSafeFloorPoint,
} from './arena';
import {
  applyPiledriverShockwave,
  BOSS_SHOCKWAVE_TELEGRAPH,
  createArenaPowerUpOrbs,
  createBossSurvivalWave,
  createSandboxDummySquad,
  createWaveEnemies,
  getBossSurvivalWaveClearBonus,
  stepAiAndCombat,
} from './ai';
import { safeQuat, validateIncomingBoop } from './multiplayer';
import {
  BALL_RADIUS,
  collectPowerUpOrb,
  createInitialPlayer,
  findGrappleTarget,
  FIREBALL_ENTER_SPEED,
  MAX_ROLL_SPEED,
  predictBallisticArc,
  stepPlayerPhysics,
  v3,
  v3Len,
  v3Sub,
} from './physics';
import {
  createSlowMoState,
  SLOWMO_DURATION,
  SLOWMO_MIN_SCALE,
  stepSlowMo,
  triggerSlowMoForElimination,
} from './slowmo';
import { BALL_SKINS, getGauntletMedal, sampleGhostAtTime } from './storage';
import { InputState, PowerUpOrb } from './types';

function emptyInput(overrides: Partial<InputState> = {}): InputState {
  return {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    jumpPressed: false,
    grappleHeld: false,
    grapplePressed: false,
    grappleReleased: false,
    piledriverPressed: false,
    shieldPressed: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    ...overrides,
  };
}

describe("Hammond's Arena Physics & Combat Engine", () => {
  it('rolls on the deck, accelerates with WASD, and jumps cleanly', () => {
    const player = createInitialPlayer({ x: 0, y: 1.5, z: 12 });
    const cam = { x: 0, y: 4, z: 20 };

    // Settle onto floor
    for (let i = 0; i < 30; i++) {
      stepPlayerPhysics(player, emptyInput(), ARENA_COLLIDERS, cam, 0, 1 / 60);
    }
    expect(player.grounded).toBe(true);
    expect(player.pos.y).toBeCloseTo(BALL_RADIUS, 1);

    // Accelerate forward
    for (let i = 0; i < 20; i++) {
      stepPlayerPhysics(player, emptyInput({ forward: true }), ARENA_COLLIDERS, cam, 0, 1 / 60);
    }
    expect(player.horizontalSpeed).toBeGreaterThan(8);

    // Jump
    const { events } = stepPlayerPhysics(
      player,
      emptyInput({ jump: true, jumpPressed: true }),
      ARENA_COLLIDERS,
      cam,
      0,
      1 / 60
    );
    expect(events.jumped).toBe(true);
    expect(player.vel.y).toBeGreaterThan(10);
  });

  it('raycasts grapple onto the central tower, enforces pendulum tether, and ignites Fireball', () => {
    const player = createInitialPlayer({ x: 0, y: 1.1, z: 12 });
    player.yaw = 0; // looking along -Z straight at central tower (0, 0)
    player.pitch = 0.12;
    const cam = { x: 0, y: 3.5, z: 19 };

    const preview = findGrappleTarget(cam, { x: 0, y: 0.1, z: -1 }, ARENA_COLLIDERS, player.pos);
    expect(preview.valid).toBe(true);
    expect(preview.colliderId).toBe('central-tower');

    // Latch grapple and hold right (D) to orbit around central tower
    const first = stepPlayerPhysics(
      player,
      emptyInput({ grapplePressed: true, grappleHeld: true, right: true }),
      ARENA_COLLIDERS,
      cam,
      0,
      1 / 60
    );
    expect(first.events.grappleLatched).toBe(true);
    expect(player.grapple.active).toBe(true);
    const ropeLen = player.grapple.ropeLength;

    let hitFireball = false;
    let peakSpeed = 0;
    for (let i = 0; i < 60; i++) {
      // Simulate player smoothly panning camera along the orbit around the central tower
      const toCenterX = -player.pos.x;
      const toCenterZ = -player.pos.z;
      player.yaw = Math.atan2(-toCenterX, -toCenterZ);

      stepPlayerPhysics(
        player,
        emptyInput({ grappleHeld: true, right: true }),
        ARENA_COLLIDERS,
        cam,
        0,
        1 / 60
      );
      const dist = v3Len(v3Sub(player.pos, player.grapple.anchor));
      expect(dist).toBeLessThanOrEqual(ropeLen + 0.35);
      peakSpeed = Math.max(peakSpeed, player.speed);
      if (player.fireball) hitFireball = true;
    }

    expect(hitFireball).toBe(true);
    expect(peakSpeed).toBeGreaterThanOrEqual(FIREBALL_ENTER_SPEED);
    expect(player.speed).toBeGreaterThanOrEqual(FIREBALL_ENTER_SPEED);
  });

  it('executes airborne Piledriver windup -> slam -> shockwave knockup on enemies', () => {
    const player = createInitialPlayer({ x: 0, y: 9.5, z: 10 });
    player.grounded = false;
    const cam = { x: 0, y: 12, z: 18 };

    const start = stepPlayerPhysics(
      player,
      emptyInput({ piledriverPressed: true }),
      ARENA_COLLIDERS,
      cam,
      0,
      1 / 60
    );
    expect(start.events.piledriverStarted).toBe(true);
    expect(player.piledriver.phase).toBe('windup');

    let impactPos = null;
    for (let i = 0; i < 90; i++) {
      const step = stepPlayerPhysics(player, emptyInput(), ARENA_COLLIDERS, cam, 0, 1 / 60);
      if (step.events.piledriverSlammed) {
        impactPos = step.events.piledriverImpactPos;
        break;
      }
    }
    expect(impactPos).not.toBeNull();
    expect(player.piledriver.phase).toBe('idle');
    expect(player.piledriver.cooldown).toBeGreaterThan(5);

    const enemies = createWaveEnemies(1);
    enemies[0].pos = { x: impactPos!.x + 3, y: 1.0, z: impactPos!.z };
    const shock = applyPiledriverShockwave(impactPos!, enemies, 2.0);
    expect(shock.hitCount).toBeGreaterThanOrEqual(1);
    expect(enemies[0].vel.y).toBeGreaterThan(10);
  });

  it('scales Adaptive Shield by +100 per nearby enemy', () => {
    const player = createInitialPlayer({ x: 0, y: 1.1, z: 12 });
    const cam = { x: 0, y: 3.5, z: 20 };

    const { events } = stepPlayerPhysics(
      player,
      emptyInput({ shieldPressed: true }),
      ARENA_COLLIDERS,
      cam,
      3,
      1 / 60
    );
    expect(events.shieldActivated).toBe(true);
    expect(events.shieldGain).toBe(400); // 100 base + 3 * 100
    expect(player.shield.amount).toBe(400);
  });

  it('boops enemies with huge knockback in Fireball mode and awards void kills', () => {
    const player = createInitialPlayer({ x: 10, y: 1.05, z: 14 });
    player.vel = v3(24, 0, 12);
    player.speed = v3Len(player.vel);
    player.fireball = true;

    const enemies = createWaveEnemies(1);
    const target = enemies[0];
    target.pos = { x: 11.4, y: 1.05, z: 14.5 };
    target.vel = v3();

    const res = stepAiAndCombat(player, [target], [], ARENA_COLLIDERS, 5.0, 1 / 60);
    expect(res.fireballHits.length).toBe(1);
    expect(Math.hypot(target.vel.x, target.vel.z)).toBeGreaterThan(22);
    expect(target.vel.y).toBeGreaterThan(6);

    // Simulate enemy falling into void
    target.pos.y = -20;
    const voidRes = stepAiAndCombat(player, [target], [], ARENA_COLLIDERS, 6.2, 1 / 60);
    expect(voidRes.eliminations.length).toBe(1);
    expect(voidRes.eliminations[0].via).toBe('VOID');
    expect(voidRes.eliminations[0].isEnvironmental).toBe(true);
  });

  it('validates gauntlet rings, medal thresholds, ghost interpolation, and safe deck bounds', () => {
    expect(GAUNTLET_RINGS).toHaveLength(10);
    expect(getGauntletMedal(21500)).toBe('CHAMPION');
    expect(getGauntletMedal(31000)).toBe('TOP 500');
    expect(getGauntletMedal(45000)).toBe('GOLD');
    expect(getGauntletMedal(55000)).toBe('NONE');

    const ghost = [
      { t: 0, x: 0, y: 2, z: 10, fireball: false },
      { t: 1, x: 10, y: 6, z: 0, fireball: true },
    ];
    const mid = sampleGhostAtTime(ghost, 0.5);
    expect(mid).not.toBeNull();
    expect(mid!.x).toBeCloseTo(5, 2);
    expect(mid!.y).toBeCloseTo(4, 2);
    expect(mid!.z).toBeCloseTo(5, 2);

    expect(isSafeFloorPoint(8, 8)).toBe(true);
    expect(isSafeFloorPoint(24, 24)).toBe(false); // diagonal void cutout
  });

  // === V2 ARENAS, SKINS & SANDBOX TESTS ===
  it('loads all 3 selectable 3D arenas cleanly with valid grapple geometry and grounded spawns', () => {
    expect(ARENA_LIST).toHaveLength(3);
    expect(BALL_SKINS).toHaveLength(4);

    for (const arena of ARENA_LIST) {
      const resolved = getArenaById(arena.id);
      expect(resolved.id).toBe(arena.id);
      expect(arena.gauntletRings).toHaveLength(10);

      const grappleables = arena.colliders.filter((c) => c.grappleable);
      expect(grappleables.length).toBeGreaterThanOrEqual(8);

      // Verify ball settles cleanly on playerSpawn
      const player = createInitialPlayer(arena.playerSpawn);
      const cam = {
        x: arena.playerSpawn.x,
        y: arena.playerSpawn.y + 3,
        z: arena.playerSpawn.z + 8,
      };
      for (let i = 0; i < 40; i++) {
        stepPlayerPhysics(player, emptyInput(), arena.colliders, cam, 0, 1 / 60);
      }
      expect(player.grounded).toBe(true);
      expect(player.pos.y).toBeGreaterThan(0.5);
    }
  });

  it('triggers environmental void boops down the central death pit in Ilios Well Tribute', () => {
    const ilios = getArenaById('ilios-well');
    expect(ilios.isSafeFloorPoint(0, 0)).toBe(false); // central pit is bottomless!
    expect(ilios.isSafeFloorPoint(12, 0)).toBe(true); // surrounding courtyard ring is safe

    // Confirm central overhead sky-anchor above the well is grappleable for 360° spin-to-win
    const cam = { x: 0, y: 5, z: 18 };
    const lock = findGrappleTarget(
      cam,
      { x: 0, y: 0.48, z: -0.88 },
      ilios.colliders,
      { x: 0, y: 1.2, z: 14 }
    );
    expect(lock.valid).toBe(true);

    // Place an enemy on the South well rim and Fireball-boop them straight North into the central pit!
    const player = createInitialPlayer({ x: 0, y: 1.05, z: 11.0 });
    player.vel = v3(0, 0, -25);
    player.speed = 25;
    player.fireball = true;

    const enemies = createWaveEnemies(1, ilios);
    const victim = enemies[0];
    victim.pos = { x: 0, y: 1.05, z: 9.2 };
    victim.vel = v3();

    const hitRes = stepAiAndCombat(player, [victim], [], ilios.colliders, 2.0, 1 / 60, {
      arena: ilios,
    });
    expect(hitRes.fireballHits.length).toBe(1);
    expect(victim.vel.z).toBeLessThan(-18);

    // Simulate enemy flying into the central well pit and plunging past voidY
    let voidKilled = false;
    for (let i = 0; i < 240; i++) {
      // Keep player stationary outside collision range
      player.pos = { x: 0, y: 1.05, z: 17.5 };
      player.vel = v3();
      player.fireball = false;
      const stepRes = stepAiAndCombat(
        player,
        [victim],
        [],
        ilios.colliders,
        2.0 + (i + 1) / 60,
        1 / 60,
        { arena: ilios }
      );
      if (stepRes.eliminations.some((e) => e.via === 'VOID' && e.isEnvironmental)) {
        voidKilled = true;
        break;
      }
    }
    expect(voidKilled).toBe(true);
    expect(victim.alive).toBe(false);
  });

  it('supports Lijiang Garden narrow void bridges and central pagoda grapple tower', () => {
    const lijiang = getArenaById('lijiang-garden');
    expect(lijiang.isSafeFloorPoint(20, 0)).toBe(true); // East void bridge center
    expect(lijiang.isSafeFloorPoint(20, 6)).toBe(false); // Void beside the narrow bridge!

    // Grapple lock onto central pagoda tower
    const lock = findGrappleTarget(
      { x: 0, y: 4, z: 22 },
      { x: 0, y: 0.12, z: -1 },
      lijiang.colliders,
      { x: 0, y: 1.2, z: 16 }
    );
    expect(lock.valid).toBe(true);
    expect(lock.colliderId).toBe('lijiang-pagoda-core');
  });

  it('enables instant re-grapple in Sandbox Zero-Cooldown mode, passive dummies, and trajectory arc', () => {
    const arena = getArenaById('neo-colosseum');
    const player = createInitialPlayer({ x: 0, y: 1.1, z: 12 });
    player.yaw = 0;
    player.pitch = 0.12;
    const cam = { x: 0, y: 3.5, z: 19 };

    // Latch grapple in Sandbox Zero-Cooldown mode
    const latch = stepPlayerPhysics(
      player,
      emptyInput({ grapplePressed: true, grappleHeld: true, right: true }),
      arena.colliders,
      cam,
      0,
      1 / 60,
      { zeroGrappleCooldown: true }
    );
    expect(latch.events.grappleLatched).toBe(true);

    // Release grapple -> cooldown MUST be 0!
    const release = stepPlayerPhysics(
      player,
      emptyInput({ grappleReleased: true, grappleHeld: false }),
      arena.colliders,
      cam,
      0,
      1 / 60,
      { zeroGrappleCooldown: true }
    );
    expect(release.events.grappleReleased).toBe(true);
    expect(player.grapple.cooldown).toBe(0);

    // Immediately re-latch on the very next frame!
    const relatch = stepPlayerPhysics(
      player,
      emptyInput({ grapplePressed: true, grappleHeld: true }),
      arena.colliders,
      cam,
      0,
      1 / 60,
      { zeroGrappleCooldown: true }
    );
    expect(relatch.events.grappleLatched).toBe(true);

    // Verify Trajectory Arc Predictor produces parabolic points & landing point when airborne
    const airPlayer = createInitialPlayer({ x: 0, y: 6.0, z: 12.0 });
    airPlayer.vel = v3(0, 5.0, -8.0);
    airPlayer.grounded = false;
    const arc = predictBallisticArc(airPlayer, arena.colliders, 24, 0.065);
    expect(arc.points.length).toBeGreaterThan(4);
    expect(arc.landingPoint).not.toBeNull();
    expect(arc.landingPoint!.y).toBeCloseTo(0.06, 1);

    // Verify Sandbox Dummy Squad spawns cleanly and stays passive (no projectiles)
    const dummies = createSandboxDummySquad(arena);
    expect(dummies).toHaveLength(4);
    const projectiles: never[] = [];
    const combat = stepAiAndCombat(player, dummies, projectiles, arena.colliders, 1.0, 1 / 60, {
      arena,
      passiveEnemies: true,
    });
    expect(combat.shotsFired).toHaveLength(0);
    expect(combat.playerDamageTaken).toBe(0);
  });

  // === V3 BOSS WAVE SURVIVAL, POWER-UPS & SLOW-MO TESTS ===
  it('escalates Boss Wave Survival and spawns a Giant Armored Titan Mech Boss every 3rd wave with shockwave telegraph', () => {
    for (const arena of ARENA_LIST) {
      const w1 = createBossSurvivalWave(1, arena);
      const w2 = createBossSurvivalWave(2, arena);
      const w3 = createBossSurvivalWave(3, arena);
      const w6 = createBossSurvivalWave(6, arena);

      expect(w1.some((e) => e.isBoss)).toBe(false);
      expect(w2.some((e) => e.isBoss)).toBe(false);
      expect(w2.length).toBeGreaterThan(w1.length);

      const boss3 = w3.find((e) => e.isBoss);
      const boss6 = w6.find((e) => e.isBoss);
      expect(boss3).toBeDefined();
      expect(boss6).toBeDefined();
      expect(boss3!.radius).toBeGreaterThan(1.8);
      expect(boss6!.maxHp).toBeGreaterThan(boss3!.maxHp);
    }

    // Verify Titan Mech Boss shockwave telegraph -> detonation -> player damage/knockback
    const colosseum = getArenaById('neo-colosseum');
    const wave3 = createBossSurvivalWave(3, colosseum);
    const boss = wave3.find((e) => e.isBoss)!;
    boss.pos = { x: 0, y: 2.05, z: 0 };
    boss.grounded = true;
    boss.shockwaveCooldown = 0;
    boss.shockwaveTelegraph = 0;

    const player = createInitialPlayer({ x: 5, y: 1.05, z: 0 });
    player.grounded = true;
    player.hp = 300;

    // First step starts shockwave telegraph
    stepAiAndCombat(player, [boss], [], colosseum.colliders, 1.0, 1 / 60, { arena: colosseum });
    expect(boss.shockwaveTelegraph).toBeGreaterThan(0);
    expect(boss.shockwaveTelegraph).toBeLessThanOrEqual(BOSS_SHOCKWAVE_TELEGRAPH);

    // Advance until telegraph finishes and shockwave detonates
    let detonated = false;
    for (let i = 0; i < 90; i++) {
      const res = stepAiAndCombat(
        player,
        [boss],
        [],
        colosseum.colliders,
        1.0 + (i + 1) / 60,
        1 / 60,
        { arena: colosseum }
      );
      if (res.bossShockwaves.length > 0) {
        detonated = true;
        expect(res.playerDamageTaken).toBeGreaterThan(0);
        break;
      }
    }
    expect(detonated).toBe(true);
    expect(player.hp).toBeLessThan(300);
  });

  it('collects 3D Arena Power-Up Orbs (Mega Shield, Overdrive Speed, Instant Grapple Reset)', () => {
    const arena = getArenaById('ilios-well');
    const spawned = createArenaPowerUpOrbs(arena, 3);
    expect(spawned).toHaveLength(3);

    const player = createInitialPlayer({ x: 10, y: 1.25, z: 0 });
    player.hp = 200;
    player.grapple.cooldown = 3.2;
    player.piledriver.cooldown = 6.5;

    // 1. Mega Shield Orb
    const shieldOrb: PowerUpOrb = {
      id: 901,
      type: 'mega-shield',
      pos: { x: 10.5, y: 1.25, z: 0 },
      radius: 1.05,
      bobPhase: 0,
      ttl: 20,
      collected: false,
    };
    const rShield = collectPowerUpOrb(player, shieldOrb);
    expect(rShield.collected).toBe(true);
    expect(player.shield.amount).toBe(350);
    expect(player.hp).toBe(260);
    expect(shieldOrb.collected).toBe(true);

    // 2. Instant Grapple Reset Orb
    const resetOrb: PowerUpOrb = {
      id: 902,
      type: 'grapple-reset',
      pos: { x: 10.2, y: 1.25, z: 0 },
      radius: 1.05,
      bobPhase: 0,
      ttl: 20,
      collected: false,
    };
    const rReset = collectPowerUpOrb(player, resetOrb);
    expect(rReset.collected).toBe(true);
    expect(player.grapple.cooldown).toBe(0);
    expect(player.piledriver.cooldown).toBe(0);

    // 3. Overdrive Speed Orb boosts max rolling speed beyond standard MAX_ROLL_SPEED
    const odOrb: PowerUpOrb = {
      id: 903,
      type: 'overdrive',
      pos: { x: 10.1, y: 1.25, z: 0 },
      radius: 1.05,
      bobPhase: 0,
      ttl: 20,
      collected: false,
    };
    const rOd = collectPowerUpOrb(player, odOrb);
    expect(rOd.collected).toBe(true);
    expect(player.overdriveTimer).toBe(8.0);

    const cam = { x: 10, y: 4, z: 8 };
    for (let i = 0; i < 45; i++) {
      stepPlayerPhysics(player, emptyInput({ forward: true }), arena.colliders, cam, 0, 1 / 60);
    }
    expect(player.horizontalSpeed).toBeGreaterThan(MAX_ROLL_SPEED + 1.5);
  });

  it('triggers Dramatic Slow-Mo (0.35x for 0.65s) on Multi-Boops & Boss Knockoffs and eases smoothly back to 1.0x', () => {
    const state = createSlowMoState();

    // Single regular boop should NOT trigger slow-mo
    expect(
      triggerSlowMoForElimination(state, {
        enabled: true,
        via: 'VOID',
        isBoss: false,
        recentBoopCount: 1,
      })
    ).toBe(false);
    expect(state.active).toBe(false);
    expect(state.timeScale).toBe(1.0);

    // Respects Settings toggle when disabled
    expect(
      triggerSlowMoForElimination(state, {
        enabled: false,
        via: 'VOID',
        isBoss: false,
        recentBoopCount: 3,
      })
    ).toBe(false);

    // Triple Boop triggers 0.35x for 0.65s with "TRIPLE BOOP!!" banner
    expect(
      triggerSlowMoForElimination(state, {
        enabled: true,
        via: 'VOID',
        isBoss: false,
        recentBoopCount: 3,
      })
    ).toBe(true);
    expect(state.active).toBe(true);
    expect(state.timeScale).toBe(SLOWMO_MIN_SCALE);
    expect(state.timer).toBe(SLOWMO_DURATION);
    expect(state.banner).toBe('TRIPLE BOOP!!');

    // Step mid-way -> still dilated
    stepSlowMo(state, 0.25);
    expect(state.active).toBe(true);
    expect(state.timeScale).toBe(SLOWMO_MIN_SCALE);

    // Step past full 0.65s -> smoothly recovered back to 1.0x
    stepSlowMo(state, 0.45);
    expect(state.active).toBe(false);
    expect(state.timeScale).toBe(1.0);

    // Boss Void Knockoff triggers "BOSS VOID KNOCKOFF!!"
    expect(
      triggerSlowMoForElimination(state, {
        enabled: true,
        via: 'VOID',
        isBoss: true,
        recentBoopCount: 1,
      })
    ).toBe(true);
    expect(state.banner).toBe('BOSS VOID KNOCKOFF!!');
    expect(state.timeScale).toBe(SLOWMO_MIN_SCALE);
  });

  // === V4 HARDENING TESTS (P0-4, P1-3, P1-5, P1-7, P2-1, P2-3) ===
  it('allows jumping over Boss ground shockwaves and cancels shockwave when Boss is knocked airborne', () => {
    const colosseum = getArenaById('neo-colosseum');
    const wave3 = createBossSurvivalWave(3, colosseum);
    const boss = wave3.find((e) => e.isBoss)!;
    boss.pos = { x: 0, y: 2.05, z: 0 };
    boss.grounded = true;
    boss.shockwaveCooldown = 0;
    boss.shockwaveTelegraph = 0.02; // about to detonate on next frame

    // 1. Player executes a genuine jump and is near apex (y ~ 3.55m -> footClearance ~ 2.5m >= 1.85m)
    const jumpingPlayer = createInitialPlayer({ x: 5, y: 1.05, z: 0 });
    jumpingPlayer.grounded = true;
    const cam = { x: 5, y: 4, z: 8 };
    stepPlayerPhysics(
      jumpingPlayer,
      emptyInput({ jump: true, jumpPressed: true }),
      colosseum.colliders,
      cam,
      0,
      1 / 60
    );
    // Advance 0.35s (~21 frames) into the jump arc near apex
    for (let i = 0; i < 21; i++) {
      stepPlayerPhysics(jumpingPlayer, emptyInput(), colosseum.colliders, cam, 0, 1 / 60);
    }
    expect(jumpingPlayer.pos.y).toBeGreaterThan(3.2);
    jumpingPlayer.hp = 300;
    const preJumpVy = jumpingPlayer.vel.y;

    // Detonate boss shockwave while player is mid-jump -> MUST dodge cleanly (0 damage)!
    const dodgeRes = stepAiAndCombat(
      jumpingPlayer,
      [boss],
      [],
      colosseum.colliders,
      2.0,
      0.03,
      { arena: colosseum }
    );
    expect(dodgeRes.bossShockwaves).toHaveLength(1);
    expect(dodgeRes.playerDamageTaken).toBe(0);
    expect(jumpingPlayer.hp).toBe(300);
    expect(jumpingPlayer.vel.y).toBeCloseTo(preJumpVy, 2);

    // 2. Airborne Boss (e.g. counter-booped or Piledriver-popped over Ilios Well pit) cancels shockwave!
    const ilios = getArenaById('ilios-well');
    const bossAir = createBossSurvivalWave(3, ilios).find((e) => e.isBoss)!;
    bossAir.pos = { x: 0, y: 3.5, z: 0 }; // airborne over the central pit!
    bossAir.vel = v3(0, 6.0, 0);
    bossAir.grounded = false;
    bossAir.shockwaveTelegraph = 0.02;

    const rimPlayer = createInitialPlayer({ x: 8.5, y: 1.05, z: 0 });
    rimPlayer.grounded = true;
    rimPlayer.hp = 300;

    const cancelRes = stepAiAndCombat(
      rimPlayer,
      [bossAir],
      [],
      ilios.colliders,
      3.0,
      0.03,
      { arena: ilios }
    );
    expect(cancelRes.bossShockwaves).toHaveLength(0);
    expect(bossAir.shockwaveTelegraph).toBe(0);
    expect(rimPlayer.hp).toBe(300);
  });

  it('occludes grapple raycasts through solid non-grappleable stone floors and decks', () => {
    const ilios = getArenaById('ilios-well');

    // Player fallen underneath solid South stone deck (y: -2.4..0, z: 6.8..20.5) aiming UP at ilios-outer-se (16.2, 0..12.5, 16.2)!
    const underBallPos = { x: 16.2, y: -4.8, z: 16.2 };
    const underCam = { x: 16.2, y: -4.2, z: 18.2 };
    const occludedDirect = findGrappleTarget(
      underCam,
      { x: 0, y: 0.94, z: -0.34 },
      ilios.colliders,
      underBallPos
    );
    expect(occludedDirect.valid).toBe(false);

    // Even if the chase camera peeks slightly above deck level (y=1.5), ballPos below the solid floor must stay occluded!
    const occludedFromBall = findGrappleTarget(
      { x: 16.2, y: 1.5, z: 22.0 },
      { x: 0, y: 0.25, z: -0.97 },
      ilios.colliders,
      { x: 16.2, y: -4.5, z: 16.2 }
    );
    expect(occludedFromBall.valid).toBe(false);

    // From above the floor with clear line of sight, grappling the exact same SE lighthouse column succeeds!
    const clearShot = findGrappleTarget(
      { x: 16.2, y: 3.5, z: 22.0 },
      { x: 0, y: 0.2, z: -0.98 },
      ilios.colliders,
      { x: 16.2, y: 1.1, z: 19.5 }
    );
    expect(clearShot.valid).toBe(true);
    expect(clearShot.colliderId).toBe('ilios-outer-se');
  });

  it('awards higher Boss Wave bonuses than regular waves and scales cadence, count & stats across Waves 1-10+', () => {
    // 1. Boss waves ALWAYS pay strictly more than both adjacent regular waves
    expect(getBossSurvivalWaveClearBonus(3)).toBeGreaterThan(getBossSurvivalWaveClearBonus(2));
    expect(getBossSurvivalWaveClearBonus(3)).toBeGreaterThan(getBossSurvivalWaveClearBonus(4));
    expect(getBossSurvivalWaveClearBonus(6)).toBeGreaterThan(getBossSurvivalWaveClearBonus(5));
    expect(getBossSurvivalWaveClearBonus(6)).toBeGreaterThan(getBossSurvivalWaveClearBonus(7));
    expect(getBossSurvivalWaveClearBonus(9)).toBeGreaterThan(getBossSurvivalWaveClearBonus(8));
    expect(getBossSurvivalWaveClearBonus(9)).toBeGreaterThan(getBossSurvivalWaveClearBonus(10));

    // 2. Progressive enemy count & stat escalation across Waves 1 -> 5 -> 8 -> 10 (no Wave 5 plateau!)
    const arena = getArenaById('neo-colosseum');
    const w1 = createBossSurvivalWave(1, arena);
    const w5 = createBossSurvivalWave(5, arena);
    const w8 = createBossSurvivalWave(8, arena);
    const w10 = createBossSurvivalWave(10, arena);
    expect(w5.length).toBeGreaterThan(w1.length);
    expect(w8.length).toBeGreaterThan(w5.length);
    expect(w10.length).toBeGreaterThan(w8.length);

    const w1Tank = w1.find((e) => e.role === 'tank')!;
    const w10Tank = w10.find((e) => e.role === 'tank')!;
    expect(w10Tank.moveSpeed!).toBeGreaterThan(w1Tank.moveSpeed!);
    expect(w10Tank.fireInterval!).toBeLessThan(w1Tank.fireInterval!);
    expect(w10Tank.projDamage!).toBeGreaterThan(w1Tank.projDamage!);
    expect(w10Tank.maxHp).toBeGreaterThan(w1Tank.maxHp);

    // 3. Recurring fireCooldown after firing a shot preserves Wave 10 scaling!
    const player = createInitialPlayer({ x: 0, y: 1.05, z: 12 });
    w10Tank.pos = { x: 0, y: 1.05, z: 0 };
    w10Tank.grounded = true;
    w10Tank.telegraphTimer = 0.01;
    w10Tank.telegraphTarget = { x: 0, y: 1.05, z: 12 };
    const shotRes = stepAiAndCombat(player, [w10Tank], [], arena.colliders, 5.0, 0.02, { arena });
    expect(shotRes.shotsFired).toContain('tank');
    // Post-shot fireCooldown MUST stay <= scaled fireInterval * 1.15 (strictly below Wave 1's 2.2 * 0.85 = 1.87s!)
    expect(w10Tank.fireCooldown).toBeLessThanOrEqual(w10Tank.fireInterval! * 1.15 + 1e-6);
    expect(w10Tank.fireCooldown).toBeLessThan(1.85);

    // 4. Wave 18 (Boss Tier 6) formats properly as MK-VI (never stuck at MK-V)
    const w18Boss = createBossSurvivalWave(18, arena).find((e) => e.isBoss)!;
    expect(w18Boss.name).toBe('TITAN MECH MK-VI');
  });

  it('ignores incoming Party Boops in Gauntlet mode, enforces invuln/cooldown/arena/range guards, and normalizes quaternions', () => {
    const peerNearby = {
      id: 'peer-1',
      callsign: 'RIVAL',
      skin: 'carbon' as const,
      arenaId: 'ilios-well' as const,
      pos: { x: 3, y: 1.05, z: 0 },
      targetPos: { x: 3, y: 1.05, z: 0 },
      vel: { x: 0, y: 0, z: 0 },
      rollQuat: [0, 0, 0, 1] as [number, number, number, number],
      fireball: true,
      grappleActive: false,
      grappleAnchor: { x: 0, y: 0, z: 0 },
      shieldActive: false,
      speed: 25,
      lastSeen: 1000,
    };

    const baseCtx = {
      phase: 'playing' as const,
      mode: 'brawl' as const,
      localArenaId: 'ilios-well' as const,
      localPos: { x: 0, y: 1.05, z: 0 },
      localInvulnTimer: 0,
      senderPeer: peerNearby,
      boopArenaId: 'ilios-well' as const,
      nowMs: 5000,
      lastBoopFromSenderMs: 0,
    };

    // Valid Brawl boop accepted
    expect(validateIncomingBoop(baseCtx).accepted).toBe(true);
    // Gauntlet mode MUST ignore incoming boops so PBs & ghosts stay 100% legit!
    expect(validateIncomingBoop({ ...baseCtx, mode: 'gauntlet' })).toEqual({
      accepted: false,
      reason: 'gauntlet-protected',
    });
    // Respawn invulnerability blocks boops
    expect(validateIncomingBoop({ ...baseCtx, localInvulnTimer: 1.2 })).toEqual({
      accepted: false,
      reason: 'invulnerable',
    });
    // Per-sender incoming cooldown blocks rapid-fire spam
    expect(validateIncomingBoop({ ...baseCtx, lastBoopFromSenderMs: 4850 })).toEqual({
      accepted: false,
      reason: 'cooldown',
    });
    // Cross-arena ghost boop rejected
    expect(
      validateIncomingBoop({
        ...baseCtx,
        senderPeer: { ...peerNearby, arenaId: 'lijiang-garden' },
        boopArenaId: 'lijiang-garden',
      })
    ).toEqual({
      accepted: false,
      reason: 'cross-arena',
    });
    // Out-of-range boop rejected
    expect(
      validateIncomingBoop({
        ...baseCtx,
        senderPeer: { ...peerNearby, pos: { x: 45, y: 1.05, z: 0 } },
      })
    ).toEqual({
      accepted: false,
      reason: 'out-of-range',
    });

    // safeQuat normalizes non-unit quaternions and fixes degenerate zero quaternions
    const normQ = safeQuat([50, 0, 0, 1]);
    expect(Math.hypot(normQ[0], normQ[1], normQ[2], normQ[3])).toBeCloseTo(1, 5);
    expect(safeQuat([0, 0, 0, 0])).toEqual([0, 0, 0, 1]);

    // Overdrive orb at slow lateral drift surges along camera forward yaw instead of amplifying sideways drift
    const bridgePlayer = createInitialPlayer({ x: 20.5, y: 1.4, z: 0 });
    bridgePlayer.yaw = 0; // looking along -Z
    bridgePlayer.vel = { x: 0.55, y: 0, z: 0 }; // slight sideways drift
    const odOrb: PowerUpOrb = {
      id: 999,
      type: 'overdrive',
      pos: { x: 20.5, y: 1.4, z: 0 },
      radius: 1.05,
      bobPhase: 0,
      ttl: 15,
      collected: false,
    };
    collectPowerUpOrb(bridgePlayer, odOrb);
    expect(bridgePlayer.vel.x).toBeCloseTo(0.55, 2); // lateral drift NOT multiplied!
    expect(bridgePlayer.vel.z).toBeLessThan(-9); // clean forward boost along yaw!
  });
});
