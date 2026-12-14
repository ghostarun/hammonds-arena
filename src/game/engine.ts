import { getArenaById } from './arena';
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
import { SoundEngine } from './audio';
import { PartyClient, validateIncomingBoop } from './multiplayer';
import {
  clamp,
  collectPowerUpOrb,
  createInitialPlayer,
  FIREBALL_ENTER_SPEED,
  PILEDRIVER_RADIUS,
  predictBallisticArc,
  SHIELD_SCAN_RADIUS,
  stepPlayerPhysics,
  v3Clone,
  v3Len,
  v3Norm,
  v3Sub,
} from './physics';
import { ArenaRenderer } from './renderer';
import {
  createSlowMoState,
  SlowMoControllerState,
  stepSlowMo,
  toSlowMoHud,
  triggerSlowMoForElimination,
} from './slowmo';
import {
  getGauntletMedal,
  loadBossSurvivalRecord,
  loadBrawlRecord,
  loadGauntletRecord,
  loadPartyConfig,
  sampleGhostAtTime,
  saveBossSurvivalRecord,
  saveBrawlRecord,
  saveGauntletRecord,
  savePartyConfig,
} from './storage';
import {
  ArenaDefinition,
  ArenaId,
  BallSkinId,
  BossSurvivalRecord,
  BrawlRecord,
  EnemyState,
  GameMode,
  GamePhase,
  GameSettings,
  GauntletRecord,
  GhostSample,
  GrapplePreview,
  GrappleScreenProjection,
  HudSnapshot,
  InputState,
  KillfeedEntry,
  MedalTier,
  PartyConfig,
  PlayerState,
  PowerUpOrb,
  ProjectileState,
  ShockwaveEvent,
} from './types';

function comboName(count: number): string {
  if (count >= 5) return 'TEAM KILL!!';
  if (count === 4) return 'QUADRA KILL!';
  if (count === 3) return 'TRIPLE KILL!';
  if (count === 2) return 'DOUBLE KILL!';
  return '';
}

export class HammondsArenaEngine {
  private container: HTMLElement;
  private renderer: ArenaRenderer;
  private audio: SoundEngine;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private mode: GameMode = 'brawl';
  private phase: GamePhase = 'menu';
  private settings: GameSettings;
  private arena: ArenaDefinition;

  private player: PlayerState;
  private enemies: EnemyState[] = [];
  private powerUps: PowerUpOrb[] = [];
  private powerUpSpawnTimer = 0;
  private projectiles: ProjectileState[] = [];
  private shockwaves: ShockwaveEvent[] = [];

  // v3 Slow-Mo Killcam & Multi-Boop tracker
  private slowMo: SlowMoControllerState = createSlowMoState();
  private recentBoopCount = 0;
  private recentBoopTimer = 0;

  // v4 LAN / Tailscale Party Client
  private party: PartyClient;
  private peerBoopCooldowns = new Map<string, number>();
  private incomingBoopCooldowns = new Map<string, number>();
  private lastBoopedByRemote: { id: string; callsign: string; at: number } | null = null;
  private lastPersistedBoops = 0;
  private grapplePreview: GrapplePreview = {
    valid: false,
    point: { x: 0, y: 0, z: 0 },
    distance: 36,
    colliderId: null,
  };
  private grapplePreviewScreen: GrappleScreenProjection = {
    x: 50,
    y: 50,
    visible: false,
  };

  // Sandbox Trainer state
  private sandboxZeroCooldown = true;
  private sandboxShowTrajectory = true;

  // Input state
  private input: InputState = {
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
  };
  private pointerLocked = false;
  private draggingLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Brawl / Sandbox combat stats
  private wave = 1;
  private waveClearDelay = 0;
  private score = 0;
  private boops = 0;
  private kills = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private killfeed: KillfeedEntry[] = [];
  private nextKillfeedId = 1;
  private nextShockwaveId = 1;
  private hitmarkerTimer = 0;
  private damageFlash = 0;
  private calloutText = '';
  private calloutColor = '#22D3EE';
  private calloutTimer = 0;

  // Gauntlet state
  private gauntletStarted = false;
  private gauntletTimeMs = 0;
  private gauntletRingIndex = 0;
  private gauntletSplitsMs: number[] = [];
  private gauntletLastDeltaMs: number | null = null;
  private gauntletMedal: MedalTier = 'NONE';
  private gauntletNewPb = false;
  private ghostRecording: GhostSample[] = [];
  private ghostSampleAccum = 0;

  // Saved Records
  private brawlRecord: BrawlRecord;
  private bossSurvivalRecord: BossSurvivalRecord;
  private gauntletRecord: GauntletRecord | null;

  // Loop & FPS tracking
  private rafId: number | null = null;
  private lastTime = 0;
  private simTime = 0;
  private menuTime = 0;
  private hudEmitAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private fps = 60;

  constructor(
    container: HTMLElement,
    settings: GameSettings,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.container = container;
    this.settings = { ...settings };
    this.onHudUpdate = onHudUpdate;
    this.arena = getArenaById(settings.arenaId);
    this.player = createInitialPlayer(this.arena.playerSpawn);

    this.renderer = new ArenaRenderer(container, this.arena, settings.ballSkin);
    this.audio = new SoundEngine();
    this.audio.setVolume(settings.volume);
    this.audio.setMuted(settings.muted);

    this.brawlRecord = loadBrawlRecord();
    this.bossSurvivalRecord = loadBossSurvivalRecord(this.arena.id);
    this.gauntletRecord = loadGauntletRecord(this.arena.id);

    this.party = new PartyClient(loadPartyConfig(), {
      onStatusChange: () => {
        this.emitHud();
      },
      onBoopReceived: (boop) => {
        const nowMs = performance.now();
        const senderPeer = this.party.getRemoteById(boop.fromId);
        const validation = validateIncomingBoop({
          phase: this.phase,
          mode: this.mode,
          localArenaId: this.arena.id,
          localPos: this.player.pos,
          localInvulnTimer: this.player.invulnTimer,
          senderPeer,
          boopArenaId: boop.arenaId,
          nowMs,
          lastBoopFromSenderMs: this.incomingBoopCooldowns.get(boop.fromId) ?? -Infinity,
        });
        if (!validation.accepted) return;

        this.incomingBoopCooldowns.set(boop.fromId, nowMs);
        const safeX = clamp(boop.impulse.x, -42, 42);
        const safeY = clamp(boop.impulse.y, -24, 24);
        const safeZ = clamp(boop.impulse.z, -42, 42);

        this.player.vel.x += safeX;
        this.player.vel.y = Math.max(this.player.vel.y + safeY * 0.5, safeY);
        this.player.vel.z += safeZ;
        this.player.grounded = false;
        this.lastBoopedByRemote = {
          id: boop.fromId,
          callsign: boop.fromCallsign,
          at: this.simTime,
        };
        this.audio.playBoopImpact();
        this.renderer.addScreenShake(boop.fireball ? 0.55 : 0.25);
        this.renderer.spawnBurstSparks(this.player.pos, '#F97316', 18, 16);
        this.damageFlash = Math.min(1, this.damageFlash + 0.45);
        this.showCallout(`BOOPED BY ${boop.fromCallsign}!`, '#F97316', 1.3);
      },
      onPeerBoopVisual: (boop) => {
        const peer = this.party.getRemotePlayers(this.arena.id).find((p) => p.id === boop.targetId);
        if (peer) {
          this.renderer.spawnBurstSparks(peer.pos, '#F97316', 14, 14);
        }
      },
      onKillfeed: (entry) => {
        this.pushKillfeed(entry);
        this.emitHud();
      },
    });

    this.bindEvents();
    this.emitHud();

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public updateSettings(next: GameSettings): void {
    const prevSkin = this.settings.ballSkin;
    const prevArena = this.settings.arenaId;
    this.settings = { ...next };
    this.audio.setVolume(next.volume);
    this.audio.setMuted(next.muted);

    if (next.ballSkin !== prevSkin) {
      this.setBallSkin(next.ballSkin);
    }
    if (next.arenaId !== prevArena) {
      this.setArena(next.arenaId);
    }
  }

  public setBallSkin(skin: BallSkinId): void {
    this.settings.ballSkin = skin;
    this.renderer.setBallSkin(skin);
    this.party.updateLoadout(skin, this.arena.id, this.player);
    this.emitHud();
  }

  public setArena(arenaId: ArenaId): void {
    this.settings.arenaId = arenaId;
    this.arena = getArenaById(arenaId);
    this.gauntletRecord = loadGauntletRecord(arenaId);
    this.bossSurvivalRecord = loadBossSurvivalRecord(arenaId);
    this.renderer.loadArena(this.arena);

    if (this.phase === 'menu') {
      this.player = createInitialPlayer(this.arena.playerSpawn);
      this.enemies = [];
      this.powerUps = [];
      this.projectiles = [];
    } else {
      this.resetMatchState();
    }
    this.party.updateLoadout(this.settings.ballSkin, arenaId, this.player);
    this.emitHud();
  }

  public connectParty(config: PartyConfig): void {
    savePartyConfig(config);
    this.party.connect(config, this.settings.ballSkin, this.arena.id);
    this.emitHud();
  }

  public disconnectParty(): void {
    this.party.disconnect(true);
    this.emitHud();
  }

  public toggleSandboxZeroCooldown(): void {
    this.sandboxZeroCooldown = !this.sandboxZeroCooldown;
    if (this.sandboxZeroCooldown) {
      this.player.grapple.cooldown = 0;
      this.player.piledriver.cooldown = 0;
    }
    this.showCallout(
      this.sandboxZeroCooldown ? 'ZERO GRAPPLE CD: ON' : 'ZERO GRAPPLE CD: OFF',
      this.sandboxZeroCooldown ? '#34D399' : '#94a3b8',
      1.2
    );
    this.emitHud();
  }

  public toggleSandboxTrajectory(): void {
    this.sandboxShowTrajectory = !this.sandboxShowTrajectory;
    this.showCallout(
      this.sandboxShowTrajectory ? 'TRAJECTORY ARC: ON' : 'TRAJECTORY ARC: OFF',
      this.sandboxShowTrajectory ? '#22D3EE' : '#94a3b8',
      1.2
    );
    this.emitHud();
  }

  public spawnSandboxDummies(): void {
    if (this.mode !== 'sandbox') return;
    const alive = this.enemies.filter((e) => e.alive);
    const fresh = createSandboxDummySquad(this.arena);
    // Keep sandbox performance crisp (max 10 live dummies)
    const kept = alive.slice(Math.max(0, alive.length - 6));
    this.enemies = [...kept, ...fresh];
    this.audio.playShieldActivate(fresh.length);
    for (const d of fresh) {
      this.renderer.spawnBurstSparks(d.pos, '#22D3EE', 8, 10);
    }
    this.showCallout(`DUMMY SQUAD DEPLOYED (${this.enemies.length} ACTIVE)`, '#22D3EE', 1.4);
    this.emitHud();
  }

  public clearSandboxDummies(): void {
    if (this.mode !== 'sandbox') return;
    this.enemies = [];
    this.projectiles = [];
    this.showCallout('DUMMIES CLEARED', '#94a3b8', 1.0);
    this.emitHud();
  }

  public startMode(mode: GameMode): void {
    this.audio.unlock();
    this.mode = mode;
    this.resetMatchState();
    this.phase = 'playing';
    this.requestPointerLock();
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.phase = 'playing';
    this.requestPointerLock();
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.clearHeldInputs();
    this.audio.updateMotion(0, false, false);
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.emitHud();
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.clearHeldInputs();
    this.audio.updateMotion(0, false, false);
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.emitHud();
  }

  public restartRun(): void {
    this.audio.unlock();
    this.resetMatchState();
    this.phase = 'playing';
    this.requestPointerLock();
    this.emitHud();
  }

  public requestPointerLock(): void {
    try {
      const el = this.container;
      if (el && el.requestPointerLock && document.pointerLockElement !== el) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Pointer lock may be declined in headless or rapid Esc cases — drag fallback still works!
          });
        }
      }
    } catch {
      // Fallback drag controls remain functional
    }
  }

  private resetMatchState(): void {
    const spawn =
      this.mode === 'gauntlet' ? this.arena.gauntletSpawn : this.arena.playerSpawn;
    this.player = createInitialPlayer(spawn);
    this.projectiles = [];
    this.shockwaves = [];
    this.powerUps = [];
    this.powerUpSpawnTimer = 12;
    this.slowMo = createSlowMoState();
    this.recentBoopCount = 0;
    this.recentBoopTimer = 0;
    this.lastBoopedByRemote = null;
    this.peerBoopCooldowns.clear();
    this.incomingBoopCooldowns.clear();
    this.lastPersistedBoops = 0;
    this.simTime = 0;
    this.clearHeldInputs();

    if (this.mode === 'brawl') {
      this.wave = 1;
      this.waveClearDelay = 0;
      this.score = 0;
      this.boops = 0;
      this.kills = 0;
      this.comboCount = 0;
      this.comboTimer = 0;
      this.killfeed = [];
      this.enemies = createWaveEnemies(1, this.arena);
      this.showCallout(`${this.arena.name} — WAVE 1!`, this.arena.accentColor, 2.2);
    } else if (this.mode === 'boss-survival') {
      this.wave = 1;
      this.waveClearDelay = 0;
      this.score = 0;
      this.boops = 0;
      this.kills = 0;
      this.comboCount = 0;
      this.comboTimer = 0;
      this.killfeed = [];
      this.enemies = createBossSurvivalWave(1, this.arena);
      this.powerUps = createArenaPowerUpOrbs(this.arena, 2);
      this.showCallout(
        `BOSS SURVIVAL WAVE 1 — TITAN BOSS EVERY 3RD WAVE!`,
        '#F43F5E',
        2.5
      );
    } else if (this.mode === 'sandbox') {
      this.score = 0;
      this.boops = 0;
      this.kills = 0;
      this.comboCount = 0;
      this.comboTimer = 0;
      this.killfeed = [];
      this.enemies = createSandboxDummySquad(this.arena);
      this.showCallout('SANDBOX TRAINER — [C] ZERO CD • [T] SPAWN DUMMIES', '#22D3EE', 2.6);
    } else {
      this.enemies = [];
      this.gauntletStarted = false;
      this.gauntletTimeMs = 0;
      this.gauntletRingIndex = 0;
      this.gauntletSplitsMs = [];
      this.gauntletLastDeltaMs = null;
      this.gauntletMedal = 'NONE';
      this.gauntletNewPb = false;
      this.ghostRecording = [];
      this.ghostSampleAccum = 0;
      this.showCallout(`${this.arena.name} GAUNTLET — ROLL OR GRAPPLE!`, '#34D399', 2.2);
    }

    this.hitmarkerTimer = 0;
    this.damageFlash = 0;
    this.renderer.resetCameraToPlayer(this.player);
  }

  private clearHeldInputs(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.jump = false;
    this.input.jumpPressed = false;
    this.input.grappleHeld = false;
    this.input.grapplePressed = false;
    this.input.grappleReleased = false;
    this.input.piledriverPressed = false;
    this.input.shieldPressed = false;
    this.input.lookDeltaX = 0;
    this.input.lookDeltaY = 0;
  }

  private showCallout(text: string, color: string, duration = 1.6): void {
    this.calloutText = text;
    this.calloutColor = color;
    this.calloutTimer = duration;
  }

  private pushKillfeed(entry: Omit<KillfeedEntry, 'id' | 'timestamp'>): void {
    this.killfeed.unshift({
      ...entry,
      id: this.nextKillfeedId++,
      timestamp: this.simTime,
    });
    if (this.killfeed.length > 5) {
      this.killfeed.pop();
    }
  }

  private spawnShockwave(pos: { x: number; y: number; z: number }, maxRadius: number, color: string): void {
    this.shockwaves.push({
      id: this.nextShockwaveId++,
      pos: v3Clone(pos),
      maxRadius,
      age: 0,
      duration: 0.55,
      color,
    });
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsFrames++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.4) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    if (this.phase === 'playing') {
      // Auto-skip slow-mo when actively connected to a live multiplayer room (peers > 0)
      if (this.party.hasActivePeers() && this.slowMo.active) {
        this.slowMo.active = false;
        this.slowMo.timeScale = 1.0;
        this.slowMo.cameraPunch = 0;
      } else {
        // Step Dramatic Slow-Mo timer in unscaled real time, then dilate simulation dt!
        stepSlowMo(this.slowMo, dt);
      }
      const simDt = dt * this.slowMo.timeScale;
      this.stepSimulation(simDt, dt);
      this.party.sendStateIfDue(this.player, this.settings.ballSkin, this.arena.id, dt);
      this.party.stepRemoteInterpolation(dt);
    } else {
      this.menuTime += dt;
      this.audio.updateMotion(0, false, false);
      // Keep lightweight 2s lobby/pause heartbeat so idle players are never ghost-evicted
      this.party.sendKeepaliveIfDue(this.player, this.settings.ballSkin, this.arena.id, dt);
      this.party.stepRemoteInterpolation(dt);
    }

    let ghostSample = null;
    if (
      this.mode === 'gauntlet' &&
      this.phase === 'playing' &&
      this.gauntletStarted &&
      this.gauntletRecord?.ghost
    ) {
      ghostSample = sampleGhostAtTime(this.gauntletRecord.ghost, this.gauntletTimeMs / 1000);
    }

    // Live 3D Trajectory Arc Predictor when airborne or swinging in Sandbox Trainer
    let trajectoryArc = null;
    if (
      this.mode === 'sandbox' &&
      this.phase === 'playing' &&
      this.sandboxShowTrajectory &&
      (!this.player.grounded || this.player.grapple.active) &&
      this.player.speed > 2.5
    ) {
      trajectoryArc = predictBallisticArc(this.player, this.arena.colliders, 22, 0.062);
    }

    const remotePlayers = this.party.getRemotePlayers(this.arena.id);

    this.renderer.renderFrame({
      player: this.player,
      enemies: this.enemies,
      powerUps: this.powerUps,
      remotePlayers,
      projectiles: this.projectiles,
      shockwaves: this.shockwaves,
      grapplePreview: this.grapplePreview,
      trajectoryArc,
      mode: this.mode,
      isMenuOrbit: this.phase === 'menu',
      gauntletRingIndex: this.gauntletRingIndex,
      ghostSample,
      slowMoPunch: this.slowMo.cameraPunch,
      time: this.phase === 'playing' ? this.simTime : this.menuTime,
      dt: this.phase === 'playing' ? dt * this.slowMo.timeScale : dt,
      cameraDt: dt,
    });

    // Project exact 3D grapple lock-on point into 2D screen space for HUD diamond reticle!
    if (this.phase === 'playing' && this.grapplePreview.valid && !this.player.grapple.active) {
      this.grapplePreviewScreen = this.renderer.projectWorldToScreen(this.grapplePreview.point);
    } else {
      this.grapplePreviewScreen = { x: 50, y: 50, visible: false };
    }

    // Throttled HUD updates (~45Hz for silky-smooth dynamic reticle tracking!)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.022) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  };

  private stepSimulation(dt: number, realDt = dt): void {
    this.simTime += dt;

    const sens = 0.0022 * this.settings.sensitivity;
    this.player.yaw -= this.input.lookDeltaX * sens;
    const ySign = this.settings.invertY ? -1 : 1;
    this.player.pitch = clamp(
      this.player.pitch - this.input.lookDeltaY * sens * ySign,
      -1.15,
      1.1
    );
    this.input.lookDeltaX = 0;
    this.input.lookDeltaY = 0;

    let nearbyEnemies = 0;
    if (this.mode === 'brawl' || this.mode === 'boss-survival' || this.mode === 'sandbox') {
      for (const e of this.enemies) {
        if (e.alive && v3Len(v3Sub(e.pos, this.player.pos)) <= SHIELD_SCAN_RADIUS) {
          nearbyEnemies++;
        }
      }
    }
    // Also count nearby LAN Party rivals toward Adaptive Shield (except solo Time-Trial Gauntlet)
    if (this.mode !== 'gauntlet' && this.party.isConnected()) {
      for (const peer of this.party.getRemotePlayers(this.arena.id)) {
        if (v3Len(v3Sub(peer.pos, this.player.pos)) <= SHIELD_SCAN_RADIUS) {
          nearbyEnemies++;
        }
      }
    }

    const camOrigin = this.renderer.getCameraOrigin();
    const { events, grapplePreview } = stepPlayerPhysics(
      this.player,
      this.input,
      this.arena.colliders,
      camOrigin,
      nearbyEnemies,
      dt,
      { zeroGrappleCooldown: this.mode === 'sandbox' && this.sandboxZeroCooldown }
    );
    this.grapplePreview = grapplePreview;

    this.input.jumpPressed = false;
    this.input.grapplePressed = false;
    this.input.grappleReleased = false;
    this.input.piledriverPressed = false;
    this.input.shieldPressed = false;

    if (events.grappleLatched) {
      this.audio.playGrappleLatch();
      this.renderer.spawnBurstSparks(this.player.grapple.anchor, '#22D3EE', 10, 10);
    }
    if (events.grappleReleased) {
      this.audio.playGrappleRelease();
    }
    if (events.fireballIgnited) {
      this.audio.playFireballIgnite();
      this.renderer.addScreenShake(0.18);
    }
    if (events.jumped) {
      this.audio.playJump();
    }
    if (events.shieldActivated) {
      this.audio.playShieldActivate(nearbyEnemies);
      this.showCallout(`ADAPTIVE SHIELD +${events.shieldGain}`, '#34D399', 1.3);
      this.renderer.spawnBurstSparks(this.player.pos, '#34D399', 16, 12);
    }
    if (events.piledriverStarted) {
      this.audio.playPiledriverWindup();
    }
    if (events.piledriverSlammed && events.piledriverImpactPos) {
      this.audio.playPiledriverSlam();
      this.renderer.addScreenShake(0.65);
      this.spawnShockwave(events.piledriverImpactPos, PILEDRIVER_RADIUS, '#F97316');
      this.renderer.spawnBurstSparks(events.piledriverImpactPos, '#F97316', 26, 18);

      if (this.mode === 'brawl' || this.mode === 'boss-survival' || this.mode === 'sandbox') {
        const res = applyPiledriverShockwave(events.piledriverImpactPos, this.enemies, this.simTime);
        if (res.hitCount > 0) {
          this.hitmarkerTimer = 0.25;
          this.showCallout(`PILEDRIVER SLAM x${res.hitCount}!`, '#F97316', 1.3);
        }
        for (const elim of res.eliminations) {
          this.handleEnemyElimination(elim.enemy, elim.via, elim.isEnvironmental, this.mode !== 'sandbox');
        }
      }
      // Piledriver Slam also pops nearby LAN Party rivals upward (respecting cooldown & Gauntlet!)
      if (this.mode !== 'gauntlet' && this.party.isConnected()) {
        for (const peer of this.party.getRemotePlayers(this.arena.id)) {
          if (this.peerBoopCooldowns.has(peer.id)) continue;
          const diff = v3Sub(peer.pos, events.piledriverImpactPos);
          const d = v3Len(diff);
          if (d <= PILEDRIVER_RADIUS) {
            this.peerBoopCooldowns.set(peer.id, 0.45);
            const falloff = 1 - (d / PILEDRIVER_RADIUS) * 0.55;
            const horiz = v3Norm({ x: diff.x, y: 0, z: diff.z });
            this.party.sendBoop(
              peer.id,
              { x: horiz.x * 11 * falloff, y: 14.5 * falloff + 4, z: horiz.z * 11 * falloff },
              false,
              20
            );
            this.hitmarkerTimer = 0.28;
          }
        }
      }
    }

    this.audio.updateMotion(
      this.player.speed,
      this.player.fireball,
      true,
      this.slowMo.timeScale
    );

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].age += dt;
      if (this.shockwaves[i].age >= this.shockwaves[i].duration) {
        this.shockwaves.splice(i, 1);
      }
    }

    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - realDt);
    this.damageFlash = Math.max(0, this.damageFlash - realDt * 2.2);
    this.calloutTimer = Math.max(0, this.calloutTimer - realDt);
    if (this.recentBoopTimer > 0) {
      this.recentBoopTimer -= dt;
      if (this.recentBoopTimer <= 0) {
        this.recentBoopCount = 0;
      }
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
      }
    }

    // Step LAN Party Ball-vs-Ball Boop collisions (disabled during Time-Trial Gauntlet!)
    if (this.party.isConnected()) {
      this.stepPartyBallCollisions(realDt);
    }

    if (this.mode === 'brawl') {
      this.stepBrawlMode(dt);
    } else if (this.mode === 'boss-survival') {
      this.stepBossSurvivalMode(dt);
    } else if (this.mode === 'sandbox') {
      this.stepSandboxMode(dt);
    } else {
      this.stepGauntletMode(dt);
    }
  }

  private stepPartyBallCollisions(dt: number): void {
    for (const [id, cd] of this.peerBoopCooldowns.entries()) {
      if (cd - dt <= 0) this.peerBoopCooldowns.delete(id);
      else this.peerBoopCooldowns.set(id, cd - dt);
    }

    // Keep Gauntlet Time-Trials 100% pure solo runs without outgoing party boops
    if (this.mode === 'gauntlet') return;

    const peers = this.party.getRemotePlayers(this.arena.id);
    for (const peer of peers) {
      if (this.peerBoopCooldowns.has(peer.id)) continue;
      const delta = v3Sub(peer.pos, this.player.pos);
      const dist = v3Len(delta);
      const hitRange = this.player.radius * 2 + (this.player.fireball ? 0.55 : 0.15);
      if (dist < hitRange) {
        const pushNorm = dist > 1e-4 ? v3Norm({ x: delta.x, y: 0, z: delta.z }) : { x: 0, y: 0, z: -1 };
        if (this.player.fireball) {
          this.peerBoopCooldowns.set(peer.id, 0.45);
          const velDir = v3Norm({ x: this.player.vel.x, y: 0, z: this.player.vel.z });
          const boopDir = v3Norm({
            x: velDir.x * 0.72 + pushNorm.x * 0.28,
            y: 0,
            z: velDir.z * 0.72 + pushNorm.z * 0.28,
          });
          const speedFactor = Math.min(1.4, Math.max(0.95, this.player.speed / 22));
          const knock = 28.5 * speedFactor;
          this.party.sendBoop(
            peer.id,
            { x: boopDir.x * knock, y: 9.2, z: boopDir.z * knock },
            true,
            this.player.speed
          );
          this.audio.playBoopImpact();
          this.hitmarkerTimer = 0.28;
          this.renderer.addScreenShake(0.32);
          this.renderer.spawnBurstSparks(peer.pos, '#F97316', 18, 16);
          this.showCallout(`PARTY BOOP -> ${peer.callsign}!`, '#F97316', 1.2);
        } else if (this.player.horizontalSpeed > 9.5) {
          this.peerBoopCooldowns.set(peer.id, 0.45);
          this.party.sendBoop(
            peer.id,
            { x: pushNorm.x * 12.5, y: 4.0, z: pushNorm.z * 12.5 },
            false,
            this.player.speed
          );
          this.audio.playBoopImpact();
          this.renderer.spawnBurstSparks(peer.pos, '#22D3EE', 10, 10);
        }
      }
    }
  }

  private notifyPartyIfVoidBooped(): void {
    if (
      this.party.isConnected() &&
      this.lastBoopedByRemote &&
      this.simTime - this.lastBoopedByRemote.at <= 7.0
    ) {
      this.party.sendElimination(
        this.lastBoopedByRemote.callsign,
        this.party.getCallsign(),
        'VOID'
      );
      this.lastBoopedByRemote = null;
    }
  }

  private stepSandboxMode(dt: number): void {
    const res = stepAiAndCombat(
      this.player,
      this.enemies,
      this.projectiles,
      this.arena.colliders,
      this.simTime,
      dt,
      { arena: this.arena, passiveEnemies: true }
    );

    if (res.fireballHits.length > 0) {
      this.audio.playBoopImpact();
      this.hitmarkerTimer = 0.26;
      this.renderer.addScreenShake(0.32);
      for (const hit of res.fireballHits) {
        this.renderer.spawnBurstSparks(hit.pos, '#F97316', 18, 16);
      }
    }

    for (const elim of res.eliminations) {
      this.handleEnemyElimination(elim.enemy, elim.via, elim.isEnvironmental, false);
    }

    // Prune dead dummies from array cleanly
    if (this.enemies.some((e) => !e.alive)) {
      this.enemies = this.enemies.filter((e) => e.alive);
    }

    // Infinite lives & instant safe respawn if falling into void
    if (this.player.pos.y < this.arena.voidY) {
      this.notifyPartyIfVoidBooped();
      this.player.pos = v3Clone(this.arena.playerSpawn);
      this.player.vel = { x: 0, y: 0, z: 0 };
      this.player.grapple.active = false;
      this.player.grapple.cooldown = 0;
      this.player.piledriver.phase = 'idle';
      this.renderer.resetCameraToPlayer(this.player);
      this.showCallout('VOID RECOVERY — INSTANT RESPAWN', '#22D3EE', 1.2);
    }
  }

  private stepBossSurvivalMode(dt: number): void {
    const res = stepAiAndCombat(
      this.player,
      this.enemies,
      this.projectiles,
      this.arena.colliders,
      this.simTime,
      dt,
      { arena: this.arena, passiveEnemies: false }
    );

    if (res.fireballHits.length > 0) {
      this.audio.playBoopImpact();
      this.hitmarkerTimer = 0.26;
      this.renderer.addScreenShake(0.38);
      for (const hit of res.fireballHits) {
        this.renderer.spawnBurstSparks(hit.pos, '#F97316', 18, 16);
      }
    }

    if (res.bossShockwaves.length > 0) {
      for (const sw of res.bossShockwaves) {
        this.audio.playBossShockwave();
        this.spawnShockwave(sw.pos, sw.radius, '#F43F5E');
        this.renderer.addScreenShake(0.72);
        this.renderer.spawnBurstSparks(sw.pos, '#F43F5E', 28, 20);
      }
    }

    if (res.playerDamageTaken > 0) {
      this.audio.playDamage(this.player.shield.amount > 0);
      this.damageFlash = Math.min(1, this.damageFlash + 0.55);
      this.renderer.addScreenShake(0.24);
    }

    for (const elim of res.eliminations) {
      this.handleEnemyElimination(elim.enemy, elim.via, elim.isEnvironmental, true);
    }

    // Step Collectible 3D Arena Power-Up Orbs
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const orb = this.powerUps[i];
      orb.ttl -= dt;
      const pickup = collectPowerUpOrb(this.player, orb);
      if (pickup.collected) {
        this.audio.playPowerUpCollect(orb.type);
        this.renderer.spawnBurstSparks(orb.pos, pickup.color, 22, 16);
        this.showCallout(pickup.label, pickup.color, 1.8);
        this.powerUps.splice(i, 1);
        continue;
      }
      if (orb.ttl <= 0) {
        this.powerUps.splice(i, 1);
      }
    }

    this.powerUpSpawnTimer -= dt;
    if (this.powerUpSpawnTimer <= 0) {
      this.powerUpSpawnTimer = 13.5;
      if (this.powerUps.length < 3) {
        const fresh = createArenaPowerUpOrbs(this.arena, 1, this.powerUps);
        this.powerUps.push(...fresh);
      }
    }

    // Player death / void fall check
    if (this.player.pos.y < this.arena.voidY || this.player.hp <= 0) {
      if (this.player.pos.y < this.arena.voidY) {
        this.notifyPartyIfVoidBooped();
      }
      this.player.lives--;
      this.audio.playDamage(false);
      if (this.player.lives <= 0) {
        this.persistBossSurvivalRecords();
        this.phase = 'gameover';
        this.clearHeldInputs();
        if (document.pointerLockElement) document.exitPointerLock();
        this.emitHud();
        return;
      }
      const livesLeft = this.player.lives;
      this.player = createInitialPlayer(this.arena.playerSpawn);
      this.player.lives = livesLeft;
      this.player.invulnTimer = 2.4;
      this.renderer.resetCameraToPlayer(this.player);
      this.showCallout(
        `RESPAWNED — ${livesLeft} ${livesLeft === 1 ? 'LIFE' : 'LIVES'} LEFT`,
        '#F97316',
        1.8
      );
    }

    // Wave progression (Giant Armored Titan Mech Boss every 3rd wave!)
    const aliveCount = this.enemies.filter((e) => e.alive).length;
    if (aliveCount === 0) {
      if (this.waveClearDelay <= 0) {
        this.waveClearDelay = 2.2;
        const clearBonus = getBossSurvivalWaveClearBonus(this.wave);
        this.score += clearBonus;
        this.showCallout(`WAVE ${this.wave} CLEARED! +${clearBonus}`, '#34D399', 1.9);
        this.persistBossSurvivalRecords();
      } else {
        this.waveClearDelay -= dt;
        if (this.waveClearDelay <= 0) {
          this.wave++;
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 110);
          this.enemies = createBossSurvivalWave(this.wave, this.arena);
          const orbSlots = Math.max(0, 3 - this.powerUps.length);
          if (orbSlots > 0) {
            const desired = Math.min(orbSlots, this.wave % 3 === 0 ? 2 : 1);
            this.powerUps.push(
              ...createArenaPowerUpOrbs(this.arena, desired, this.powerUps)
            );
          }
          if (this.wave % 3 === 0) {
            this.audio.playBossSpawn();
            this.renderer.addScreenShake(0.45);
            this.showCallout(
              `WARNING: WAVE ${this.wave} — TITAN MECH BOSS DEPLOYED!!`,
              '#F43F5E',
              2.6
            );
          } else {
            this.showCallout(`BOSS SURVIVAL — WAVE ${this.wave}!`, '#22D3EE', 1.8);
          }
          this.persistBossSurvivalRecords();
        }
      }
    }
  }

  private stepBrawlMode(dt: number): void {
    const res = stepAiAndCombat(
      this.player,
      this.enemies,
      this.projectiles,
      this.arena.colliders,
      this.simTime,
      dt,
      { arena: this.arena, passiveEnemies: false }
    );

    if (res.fireballHits.length > 0) {
      this.audio.playBoopImpact();
      this.hitmarkerTimer = 0.26;
      this.renderer.addScreenShake(0.36);
      for (const hit of res.fireballHits) {
        this.renderer.spawnBurstSparks(hit.pos, '#F97316', 18, 16);
      }
    }

    if (res.playerDamageTaken > 0) {
      this.audio.playDamage(this.player.shield.amount > 0);
      this.damageFlash = Math.min(1, this.damageFlash + 0.55);
      this.renderer.addScreenShake(0.22);
    }

    for (const elim of res.eliminations) {
      this.handleEnemyElimination(elim.enemy, elim.via, elim.isEnvironmental, true);
    }

    if (this.player.pos.y < this.arena.voidY || this.player.hp <= 0) {
      if (this.player.pos.y < this.arena.voidY) {
        this.notifyPartyIfVoidBooped();
      }
      this.player.lives--;
      this.audio.playDamage(false);
      if (this.player.lives <= 0) {
        this.persistBrawlRecords();
        this.phase = 'gameover';
        this.clearHeldInputs();
        if (document.pointerLockElement) document.exitPointerLock();
        this.emitHud();
        return;
      }
      const livesLeft = this.player.lives;
      this.player = createInitialPlayer(this.arena.playerSpawn);
      this.player.lives = livesLeft;
      this.player.invulnTimer = 2.2;
      this.renderer.resetCameraToPlayer(this.player);
      this.showCallout(`RESPAWNED — ${livesLeft} ${livesLeft === 1 ? 'LIFE' : 'LIVES'} LEFT`, '#F97316', 1.8);
    }

    const aliveCount = this.enemies.filter((e) => e.alive).length;
    if (aliveCount === 0) {
      if (this.waveClearDelay <= 0) {
        this.waveClearDelay = 2.0;
        this.score += 350 * this.wave;
        this.showCallout(`WAVE ${this.wave} CLEARED! +${350 * this.wave}`, '#34D399', 1.8);
        this.persistBrawlRecords();
      } else {
        this.waveClearDelay -= dt;
        if (this.waveClearDelay <= 0) {
          this.wave++;
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 90);
          this.enemies = createWaveEnemies(this.wave, this.arena);
          this.showCallout(`WAVE ${this.wave} — SQUAD DEPLOYED!`, '#22D3EE', 1.8);
        }
      }
    }
  }

  private handleEnemyElimination(
    enemy: EnemyState,
    via: 'VOID' | 'SLAM' | 'FIREBALL',
    isEnvironmental: boolean,
    persistRecords = true
  ): void {
    this.kills++;
    this.comboCount++;
    this.comboTimer = 5.5;

    if (via === 'VOID') {
      this.boops++;
      this.recentBoopCount++;
      this.recentBoopTimer = 2.8;
    }

    const isBoss = Boolean(enemy.isBoss);
    const basePts = isBoss ? (via === 'VOID' ? 1500 : 1000) : via === 'VOID' ? 250 : 150;
    const comboMult = Math.min(3, 1 + (this.comboCount - 1) * 0.45);
    this.score += Math.round(basePts * comboMult);

    if (isBoss && this.mode === 'boss-survival') {
      this.bossSurvivalRecord.bossesDefeated++;
    }

    // Trigger Dramatic Slow-Mo Multi-Boop / Boss-Knockoff Freeze-Frame!
    // Auto-skipped when actively connected with live LAN Party peers so simulation never desyncs.
    const triggeredSlowMo = triggerSlowMoForElimination(this.slowMo, {
      enabled: this.settings.slowMoKillcam && !this.party.hasActivePeers(),
      via,
      isBoss,
      recentBoopCount: this.recentBoopCount,
    });
    if (triggeredSlowMo) {
      this.audio.playSlowMoTrigger(isBoss);
      this.renderer.addScreenShake(isBoss ? 0.85 : 0.45);
    }

    this.audio.playVoidKill(isBoss ? Math.max(4, this.comboCount) : this.comboCount);
    this.hitmarkerTimer = 0.35;

    const verb = via === 'VOID' ? 'BOOPED' : via === 'SLAM' ? 'SLAMMED' : 'RAMMED';
    this.pushKillfeed({
      killer: this.party.isConnected() ? this.party.getCallsign() : 'BALL',
      verb,
      victim: enemy.name,
      via,
      isEnvironmental,
    });

    const label = comboName(this.comboCount);
    if (isBoss) {
      this.showCallout(
        via === 'VOID' ? `TITAN BOSS VOID BOOP!! +${Math.round(basePts * comboMult)}` : `TITAN BOSS ELIMINATED!!`,
        '#FACC15',
        2.4
      );
    } else if (label) {
      this.showCallout(label, '#F97316', 2.0);
    } else if (via === 'VOID') {
      const pitLabel = this.arena.id === 'ilios-well' ? 'WELL PIT BOOP!' : 'ENVIRONMENTAL BOOP!';
      this.showCallout(`${pitLabel} +${Math.round(basePts * comboMult)}`, '#22D3EE', 1.4);
    }

    if (persistRecords) {
      if (this.mode === 'boss-survival') {
        this.persistBossSurvivalRecords(isBoss);
      } else {
        this.persistBrawlRecords();
      }
    }
  }

  private persistBossSurvivalRecords(forceSave = false): void {
    let changed = forceSave;
    if (this.score > this.bossSurvivalRecord.highScore) {
      this.bossSurvivalRecord.highScore = this.score;
      changed = true;
    }
    if (this.wave > this.bossSurvivalRecord.bestWave) {
      this.bossSurvivalRecord.bestWave = this.wave;
      changed = true;
    }
    if (this.comboCount > this.bossSurvivalRecord.bestCombo) {
      this.bossSurvivalRecord.bestCombo = this.comboCount;
      changed = true;
    }
    if (changed) {
      saveBossSurvivalRecord(this.bossSurvivalRecord, this.arena.id);
    }
  }

  private persistBrawlRecords(): void {
    let changed = false;
    if (this.score > this.brawlRecord.highScore) {
      this.brawlRecord.highScore = this.score;
      changed = true;
    }
    if (this.comboCount > this.brawlRecord.bestCombo) {
      this.brawlRecord.bestCombo = this.comboCount;
      changed = true;
    }
    if (this.wave > this.brawlRecord.bestWave) {
      this.brawlRecord.bestWave = this.wave;
      changed = true;
    }
    if (this.boops > this.lastPersistedBoops) {
      this.brawlRecord.totalBoops += this.boops - this.lastPersistedBoops;
      this.lastPersistedBoops = this.boops;
      changed = true;
    }
    if (changed) {
      saveBrawlRecord(this.brawlRecord);
    }
  }

  private stepGauntletMode(dt: number): void {
    const rings = this.arena.gauntletRings;

    if (!this.gauntletStarted && (this.player.speed > 2.2 || this.player.grapple.active)) {
      this.gauntletStarted = true;
      this.ghostRecording.push({
        t: 0,
        x: this.player.pos.x,
        y: this.player.pos.y,
        z: this.player.pos.z,
        fireball: this.player.fireball,
      });
    }

    if (this.gauntletStarted) {
      this.gauntletTimeMs += dt * 1000;
      this.ghostSampleAccum += dt;
      if (this.ghostSampleAccum >= 0.05) {
        this.ghostSampleAccum = 0;
        this.ghostRecording.push({
          t: this.gauntletTimeMs / 1000,
          x: this.player.pos.x,
          y: this.player.pos.y,
          z: this.player.pos.z,
          fireball: this.player.fireball,
        });
      }
    }

    const ring = rings[this.gauntletRingIndex];
    if (ring) {
      const dist = v3Len(v3Sub(this.player.pos, ring.position));
      if (dist <= ring.radius + this.player.radius + 0.55) {
        this.gauntletStarted = true;
        this.audio.playRingPass(this.gauntletRingIndex);
        this.renderer.spawnBurstSparks(ring.position, '#34D399', 18, 14);
        this.gauntletSplitsMs.push(Math.round(this.gauntletTimeMs));

        if (this.gauntletRecord && this.gauntletRecord.splitsMs[this.gauntletRingIndex] !== undefined) {
          this.gauntletLastDeltaMs =
            Math.round(this.gauntletTimeMs) - this.gauntletRecord.splitsMs[this.gauntletRingIndex];
        } else {
          this.gauntletLastDeltaMs = null;
        }

        this.gauntletRingIndex++;

        if (this.gauntletRingIndex >= rings.length) {
          const finalMs = Math.round(this.gauntletTimeMs);
          this.gauntletMedal = getGauntletMedal(finalMs);
          this.gauntletNewPb =
            !this.gauntletRecord || finalMs < this.gauntletRecord.bestTimeMs;

          if (this.gauntletNewPb) {
            this.ghostRecording.push({
              t: finalMs / 1000,
              x: this.player.pos.x,
              y: this.player.pos.y,
              z: this.player.pos.z,
              fireball: this.player.fireball,
            });
            const newRec: GauntletRecord = {
              bestTimeMs: finalMs,
              splitsMs: [...this.gauntletSplitsMs],
              medal: this.gauntletMedal,
              ghost: this.ghostRecording,
              updatedAt: Date.now(),
            };
            this.gauntletRecord = newRec;
            saveGauntletRecord(newRec, this.arena.id);
          }

          this.audio.playGauntletFinish(this.gauntletNewPb);
          this.phase = 'victory';
          this.clearHeldInputs();
          if (document.pointerLockElement) document.exitPointerLock();
          this.emitHud();
          return;
        } else {
          const nextRing = rings[this.gauntletRingIndex];
          this.showCallout(
            `RING ${this.gauntletRingIndex}/${rings.length} — ${nextRing.label}`,
            '#22D3EE',
            1.25
          );
        }
      }
    }

    if (this.player.pos.y < this.arena.voidY) {
      const prevIdx = Math.max(0, this.gauntletRingIndex - 1);
      const respawnPos =
        this.gauntletRingIndex === 0
          ? this.arena.gauntletSpawn
          : {
              x: rings[prevIdx].position.x,
              y: Math.max(2.0, rings[prevIdx].position.y),
              z: rings[prevIdx].position.z,
            };
      this.player.pos = v3Clone(respawnPos);
      this.player.vel = { x: 0, y: 0, z: 0 };
      this.player.grapple.active = false;
      this.player.piledriver.phase = 'idle';
      this.audio.playDamage(false);
      this.showCallout('VOID RECOVERY — PRESS [R] FOR FRESH RUN', '#F97316', 1.4);
    }
  }

  private emitHud(): void {
    const fireballRatio = clamp(this.player.speed / FIREBALL_ENTER_SPEED, 0, 1);
    const aliveCount = this.enemies.filter((e) => e.alive).length;
    const liveBoss = this.enemies.find((e) => e.alive && e.isBoss);
    const activeBoss = liveBoss
      ? {
          name: liveBoss.name,
          hp: Math.max(0, Math.ceil(liveBoss.hp)),
          maxHp: liveBoss.maxHp,
          wave: this.wave,
          telegraphing: (liveBoss.shockwaveTelegraph ?? 0) > 0,
          telegraphProgress:
            (liveBoss.shockwaveTelegraph ?? 0) > 0
              ? 1 - clamp((liveBoss.shockwaveTelegraph ?? 0) / BOSS_SHOCKWAVE_TELEGRAPH, 0, 1)
              : 0,
        }
      : null;

    const snapshot: HudSnapshot = {
      mode: this.mode,
      arenaId: this.arena.id,
      arenaName: this.arena.name,
      ballSkin: this.settings.ballSkin,
      phase: this.phase,
      pointerLocked: this.pointerLocked,
      fps: this.fps,
      speed: this.player.speed,
      fireball: this.player.fireball,
      fireballRatio,
      hp: Math.ceil(this.player.hp),
      maxHp: this.player.maxHp,
      shield: Math.ceil(this.player.shield.amount),
      shieldMax: this.player.shield.maxAmount,
      shieldDuration: this.player.shield.duration,
      shieldCooldown: this.player.shield.cooldown,
      shieldMaxCooldown: this.player.shield.maxCooldown,
      nearbyEnemies: this.player.shield.nearbyEnemies,
      grappleActive: this.player.grapple.active,
      grappleCooldown: this.player.grapple.cooldown,
      grappleMaxCooldown: this.player.grapple.maxCooldown,
      grapplePreviewValid: this.grapplePreview.valid,
      grapplePreviewDist: Math.round(this.grapplePreview.distance * 10) / 10,
      grapplePreviewScreen: { ...this.grapplePreviewScreen },
      piledriverPhase: this.player.piledriver.phase,
      piledriverCanUse: this.player.piledriver.canActivate,
      piledriverCooldown: this.player.piledriver.cooldown,
      piledriverMaxCooldown: this.player.piledriver.maxCooldown,
      lives: this.player.lives,
      sandbox: {
        zeroGrappleCooldown: this.sandboxZeroCooldown,
        showTrajectoryArc: this.sandboxShowTrajectory,
        dummyCount: aliveCount,
      },
      wave: this.wave,
      enemiesAlive: aliveCount,
      score: this.score,
      boops: this.boops,
      kills: this.kills,
      comboCount: this.comboCount,
      comboLabel: comboName(this.comboCount),
      comboTimer: this.comboTimer,
      killfeed: [...this.killfeed],
      hitmarkerTimer: this.hitmarkerTimer,
      damageFlash: this.damageFlash,
      calloutText: this.calloutText,
      calloutColor: this.calloutColor,
      calloutTimer: this.calloutTimer,
      gauntletTimeMs: this.gauntletTimeMs,
      gauntletRingIndex: this.gauntletRingIndex,
      gauntletTotalRings: this.arena.gauntletRings.length,
      gauntletSplitsMs: [...this.gauntletSplitsMs],
      gauntletLastDeltaMs: this.gauntletLastDeltaMs,
      gauntletHasGhost: Boolean(this.gauntletRecord?.ghost?.length),
      gauntletBestMs: this.gauntletRecord?.bestTimeMs ?? null,
      gauntletMedal: this.gauntletMedal,
      gauntletNewPb: this.gauntletNewPb,
      brawlRecord: { ...this.brawlRecord },
      bossSurvivalRecord: { ...this.bossSurvivalRecord },
      gauntletRecord: this.gauntletRecord,
      activeBoss,
      overdriveTimer: this.player.overdriveTimer ?? 0,
      activePowerUpsCount: this.powerUps.filter((p) => !p.collected).length,
      slowMo: toSlowMoHud(this.slowMo),
      party: this.party.getHudState(),
    };
    this.onHudUpdate(snapshot);
  }

  // === INPUT & DOM LISTENERS ===
  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    this.container.addEventListener('mousedown', this.onMouseDown);
    this.container.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.container;
    this.pointerLocked = locked;
    if (!locked && this.phase === 'playing') {
      this.pauseGame();
    } else {
      this.emitHud();
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();

    if (!this.pointerLocked) {
      this.requestPointerLock();
    }

    if (e.button === 2) {
      e.preventDefault();
      if (!this.input.grappleHeld) {
        this.input.grapplePressed = true;
      }
      this.input.grappleHeld = true;
    } else if (e.button === 0 && !this.pointerLocked) {
      this.draggingLook = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      if (this.input.grappleHeld) {
        this.input.grappleReleased = true;
      }
      this.input.grappleHeld = false;
    } else if (e.button === 0) {
      this.draggingLook = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.pointerLocked) {
      if (Math.abs(e.movementX) < 280 && Math.abs(e.movementY) < 280) {
        this.input.lookDeltaX += e.movementX;
        this.input.lookDeltaY += e.movementY;
      }
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.input.lookDeltaX += dx * 1.4;
      this.input.lookDeltaY += dy * 1.4;
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (
      e.repeat &&
      [
        'KeyE',
        'KeyQ',
        'KeyC',
        'KeyV',
        'KeyT',
        'ControlLeft',
        'ControlRight',
        'ShiftLeft',
        'ShiftRight',
        'Space',
      ].includes(e.code)
    ) {
      return;
    }

    if (
      e.code === 'KeyR' &&
      (this.phase === 'playing' ||
        this.phase === 'paused' ||
        this.phase === 'gameover' ||
        this.phase === 'victory')
    ) {
      e.preventDefault();
      this.restartRun();
      return;
    }
    if (e.code === 'KeyP') {
      e.preventDefault();
      if (this.phase === 'playing') this.pauseGame();
      else if (this.phase === 'paused') this.resumeGame();
      return;
    }
    if (e.code === 'Escape' && this.phase === 'paused') {
      e.preventDefault();
      this.resumeGame();
      return;
    }

    if (this.phase !== 'playing') return;
    this.audio.unlock();

    // Sandbox Trainer hotkeys
    if (this.mode === 'sandbox') {
      if (e.code === 'KeyC') {
        e.preventDefault();
        this.toggleSandboxZeroCooldown();
        return;
      }
      if (e.code === 'KeyV') {
        e.preventDefault();
        this.toggleSandboxTrajectory();
        return;
      }
      if (e.code === 'KeyT') {
        e.preventDefault();
        this.spawnSandboxDummies();
        return;
      }
    }

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = true;
        break;
      case 'Space':
        e.preventDefault();
        if (!this.input.jump) this.input.jumpPressed = true;
        this.input.jump = true;
        break;
      case 'KeyE':
        if (!this.input.grappleHeld) this.input.grapplePressed = true;
        this.input.grappleHeld = true;
        break;
      case 'KeyQ':
      case 'ControlLeft':
      case 'ControlRight':
        e.preventDefault();
        this.input.piledriverPressed = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        e.preventDefault();
        this.input.shieldPressed = true;
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = false;
        break;
      case 'Space':
        this.input.jump = false;
        break;
      case 'KeyE':
        if (this.input.grappleHeld) this.input.grappleReleased = true;
        this.input.grappleHeld = false;
        break;
    }
  };

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.container.removeEventListener('mousedown', this.onMouseDown);
    this.container.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.party.disconnect(false);
    this.audio.dispose();
    this.renderer.dispose();
  }
}
