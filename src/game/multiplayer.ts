import {
  ArenaId,
  BallSkinId,
  GameMode,
  GamePhase,
  PartyConfig,
  PartyConnectionStatus,
  PartyHudState,
  PlayerState,
  RemotePlayerState,
  Vec3,
} from './types';

export interface IncomingBoopEvent {
  fromId: string;
  fromCallsign: string;
  targetId: string;
  arenaId?: ArenaId;
  impulse: Vec3;
  fireball: boolean;
  speed: number;
}

export interface BoopValidationContext {
  phase: GamePhase;
  mode: GameMode;
  localArenaId: ArenaId;
  localPos: Vec3;
  localInvulnTimer: number;
  senderPeer?: RemotePlayerState;
  boopArenaId?: ArenaId;
  nowMs: number;
  lastBoopFromSenderMs: number;
  cooldownMs?: number;
  maxDistance?: number;
}

/**
 * Validates whether an incoming LAN Party Boop should be applied to the local player.
 * Protects Gauntlet PBs, respects spawn invulnerability, enforces per-sender cooldown,
 * rejects cross-arena boops, and bounds implausible sender distance.
 */
export function validateIncomingBoop(ctx: BoopValidationContext): {
  accepted: boolean;
  reason?: string;
} {
  if (ctx.phase !== 'playing') {
    return { accepted: false, reason: 'not-playing' };
  }
  if (ctx.mode === 'gauntlet') {
    return { accepted: false, reason: 'gauntlet-protected' };
  }
  if (ctx.localInvulnTimer > 0) {
    return { accepted: false, reason: 'invulnerable' };
  }
  const cooldownMs = ctx.cooldownMs ?? 350;
  if (ctx.nowMs - ctx.lastBoopFromSenderMs < cooldownMs) {
    return { accepted: false, reason: 'cooldown' };
  }
  const senderArena = ctx.senderPeer?.arenaId ?? ctx.boopArenaId;
  if (senderArena && senderArena !== ctx.localArenaId) {
    return { accepted: false, reason: 'cross-arena' };
  }
  const maxDist = ctx.maxDistance ?? 18;
  if (ctx.senderPeer) {
    const dx = ctx.senderPeer.pos.x - ctx.localPos.x;
    const dy = ctx.senderPeer.pos.y - ctx.localPos.y;
    const dz = ctx.senderPeer.pos.z - ctx.localPos.z;
    if (Math.hypot(dx, dy, dz) > maxDist) {
      return { accepted: false, reason: 'out-of-range' };
    }
  }
  return { accepted: true };
}

export interface PartyKillfeedEvent {
  killer: string;
  verb: string;
  victim: string;
  via: 'VOID' | 'SLAM' | 'FIREBALL';
  isEnvironmental: boolean;
}

export interface PartyClientCallbacks {
  onStatusChange: (hud: PartyHudState) => void;
  onBoopReceived: (boop: IncomingBoopEvent) => void;
  onPeerBoopVisual: (boop: IncomingBoopEvent) => void;
  onKillfeed: (entry: PartyKillfeedEvent) => void;
}

const VALID_SKINS = new Set<BallSkinId>(['titanium', 'carbon', 'merry-gold', 'cyber-neon']);
const VALID_ARENAS = new Set<ArenaId>(['neo-colosseum', 'ilios-well', 'lijiang-garden']);

function normalizeSkin(s: unknown): BallSkinId {
  return typeof s === 'string' && VALID_SKINS.has(s as BallSkinId)
    ? (s as BallSkinId)
    : 'titanium';
}

function normalizeArena(a: unknown): ArenaId {
  return typeof a === 'string' && VALID_ARENAS.has(a as ArenaId)
    ? (a as ArenaId)
    : 'neo-colosseum';
}

function safeVec3(v: unknown, fallback: Vec3 = { x: 0, y: 1.25, z: 0 }): Vec3 {
  if (!v || typeof v !== 'object') return { ...fallback };
  const o = v as Partial<Vec3>;
  return {
    x: typeof o.x === 'number' && Number.isFinite(o.x) ? o.x : fallback.x,
    y: typeof o.y === 'number' && Number.isFinite(o.y) ? o.y : fallback.y,
    z: typeof o.z === 'number' && Number.isFinite(o.z) ? o.z : fallback.z,
  };
}

export function safeQuat(q: unknown): [number, number, number, number] {
  if (Array.isArray(q) && q.length === 4 && q.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    const len = Math.hypot(q[0], q[1], q[2], q[3]);
    if (len > 1e-6) {
      return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
    }
  }
  return [0, 0, 0, 1];
}

export class PartyClient {
  private ws: WebSocket | null = null;
  private status: PartyConnectionStatus = 'offline';
  private config: PartyConfig;
  private localId: string | null = null;
  private error: string | null = null;
  private remotes = new Map<string, RemotePlayerState>();
  private callbacks: PartyClientCallbacks;
  private sendAccum = 0;
  private keepaliveAccum = 0;
  private currentSkin: BallSkinId = 'titanium';
  private currentArena: ArenaId = 'neo-colosseum';
  private lastSentPos: Vec3 = { x: 0, y: 1.25, z: 21.5 };

  constructor(initialConfig: PartyConfig, callbacks: PartyClientCallbacks) {
    this.config = { ...initialConfig };
    this.callbacks = callbacks;
  }

  public isConnected(): boolean {
    return this.status === 'connected' && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public getPeerCount(): number {
    return this.remotes.size;
  }

  public hasActivePeers(): boolean {
    return this.isConnected() && this.remotes.size > 0;
  }

  public getRemoteById(id: string): RemotePlayerState | undefined {
    return this.remotes.get(id);
  }

  public getLocalId(): string | null {
    return this.localId;
  }

  public getCallsign(): string {
    return this.config.callsign;
  }

  public connect(config: PartyConfig, skin: BallSkinId, arenaId: ArenaId): void {
    this.disconnect(false);
    this.config = {
      callsign: (config.callsign || 'WRECKING-1').trim().slice(0, 16) || 'WRECKING-1',
      roomCode: (config.roomCode || 'ARENA1').trim().toUpperCase().slice(0, 12) || 'ARENA1',
      serverUrl: (config.serverUrl || 'ws://127.0.0.1:4176').trim() || 'ws://127.0.0.1:4176',
    };
    this.currentSkin = skin;
    this.currentArena = arenaId;
    this.error = null;
    this.status = 'connecting';
    this.callbacks.onStatusChange(this.getHudState());

    if (typeof WebSocket === 'undefined') {
      this.status = 'error';
      this.error = 'WebSocket unavailable in this browser.';
      this.callbacks.onStatusChange(this.getHudState());
      return;
    }

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.config.serverUrl);
    } catch (err) {
      this.status = 'error';
      const isMixedContent =
        (typeof window !== 'undefined' &&
          window.location?.protocol === 'https:' &&
          this.config.serverUrl.toLowerCase().startsWith('ws://')) ||
        (err instanceof DOMException && err.name === 'SecurityError');
      this.error = isMixedContent
        ? 'Blocked by HTTPS mixed-content policy (use wss:// or open via http://).'
        : 'Invalid WebSocket URL (use ws://host:4176).';
      this.callbacks.onStatusChange(this.getHudState());
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.sendRaw({
        type: 'join',
        room: this.config.roomCode,
        callsign: this.config.callsign,
        skin: this.currentSkin,
        arenaId: this.currentArena,
      });
    };

    socket.onmessage = (ev) => {
      if (this.ws !== socket) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handleMessage(msg);
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      this.status = 'error';
      this.error = `Unable to reach ${this.config.serverUrl}. Run with -WithPartyServer.`;
      this.callbacks.onStatusChange(this.getHudState());
    };

    socket.onclose = () => {
      if (this.ws !== socket) return;
      const wasError = this.status === 'error';
      this.ws = null;
      this.localId = null;
      this.remotes.clear();
      if (!wasError) {
        this.status = 'offline';
      }
      this.callbacks.onStatusChange(this.getHudState());
    };
  }

  public disconnect(notify = true): void {
    const prev = this.ws;
    this.ws = null;
    if (prev) {
      try {
        prev.close();
      } catch {
        // ignore
      }
    }
    this.localId = null;
    this.remotes.clear();
    this.status = 'offline';
    this.error = null;
    if (notify) {
      this.callbacks.onStatusChange(this.getHudState());
    }
  }

  public updateLoadout(skin: BallSkinId, arenaId: ArenaId, player?: PlayerState): void {
    const changed = this.currentSkin !== skin || this.currentArena !== arenaId;
    this.currentSkin = skin;
    this.currentArena = arenaId;
    if (changed && this.isConnected()) {
      this.keepaliveAccum = 0;
      const pos = player ? player.pos : this.lastSentPos;
      this.sendStateSnapshot(
        pos,
        { x: 0, y: 0, z: 0 },
        player ? player.rollQuat : [0, 0, 0, 1],
        false,
        false,
        { x: 0, y: 0, z: 0 },
        false,
        skin,
        arenaId,
        0
      );
    }
  }

  /** Sends lightweight 2s lobby/pause heartbeat so idle players are never ghost-evicted */
  public sendKeepaliveIfDue(
    player: PlayerState,
    skin: BallSkinId,
    arenaId: ArenaId,
    dt: number
  ): void {
    if (!this.isConnected()) return;
    const loadoutChanged = this.currentSkin !== skin || this.currentArena !== arenaId;
    this.currentSkin = skin;
    this.currentArena = arenaId;
    this.keepaliveAccum += dt;
    if (!loadoutChanged && this.keepaliveAccum < 2.0) return;
    this.keepaliveAccum = 0;

    this.sendStateSnapshot(
      player.pos,
      { x: 0, y: 0, z: 0 },
      player.rollQuat,
      false,
      false,
      { x: 0, y: 0, z: 0 },
      false,
      skin,
      arenaId,
      0
    );
  }

  /** Sends local Ball transform/state at true 25 Hz (every 40ms) when connected */
  public sendStateIfDue(player: PlayerState, skin: BallSkinId, arenaId: ArenaId, dt: number): void {
    if (!this.isConnected()) return;
    this.currentSkin = skin;
    this.currentArena = arenaId;
    this.keepaliveAccum = 0;
    this.sendAccum += dt;
    if (this.sendAccum < 0.04) return;
    this.sendAccum = Math.min(this.sendAccum - 0.04, 0.04);

    this.sendStateSnapshot(
      player.pos,
      player.vel,
      player.rollQuat,
      player.fireball,
      player.grapple.active,
      player.grapple.active ? player.grapple.anchor : { x: 0, y: 0, z: 0 },
      player.shield.amount > 0 && player.shield.duration > 0,
      skin,
      arenaId,
      player.speed
    );
  }

  private sendStateSnapshot(
    pos: Vec3,
    vel: Vec3,
    rollQuat: [number, number, number, number],
    fireball: boolean,
    grappleActive: boolean,
    grappleAnchor: Vec3,
    shieldActive: boolean,
    skin: BallSkinId,
    arenaId: ArenaId,
    speed: number
  ): void {
    this.lastSentPos = { x: pos.x, y: pos.y, z: pos.z };
    const normQ = safeQuat(rollQuat);
    this.sendRaw({
      type: 'state',
      pos: {
        x: Math.round(pos.x * 100) / 100,
        y: Math.round(pos.y * 100) / 100,
        z: Math.round(pos.z * 100) / 100,
      },
      vel: {
        x: Math.round(vel.x * 100) / 100,
        y: Math.round(vel.y * 100) / 100,
        z: Math.round(vel.z * 100) / 100,
      },
      rollQuat: normQ.map((n) => Math.round(n * 1000) / 1000),
      fireball,
      grappleActive,
      grappleAnchor: grappleActive
        ? {
            x: Math.round(grappleAnchor.x * 100) / 100,
            y: Math.round(grappleAnchor.y * 100) / 100,
            z: Math.round(grappleAnchor.z * 100) / 100,
          }
        : { x: 0, y: 0, z: 0 },
      shieldActive,
      skin,
      arenaId,
      speed: Math.round(speed * 10) / 10,
    });
  }

  public sendBoop(targetId: string, impulse: Vec3, fireball: boolean, speed: number): void {
    if (!this.isConnected()) return;
    this.sendRaw({
      type: 'boop',
      targetId,
      impulse,
      fireball,
      speed,
    });
  }

  public sendElimination(killerName: string, victimName: string, via: 'VOID' | 'SLAM' | 'FIREBALL'): void {
    if (!this.isConnected()) return;
    this.sendRaw({
      type: 'elim',
      killerName,
      victimName,
      via,
    });
  }

  /** Smoothly interpolates remote peer Ball positions for silky 60-144Hz rendering */
  public stepRemoteInterpolation(dt: number): void {
    const blend = 1 - Math.exp(-18 * dt);
    const now = performance.now();
    let evicted = false;
    for (const [id, peer] of this.remotes.entries()) {
      const ageMs = now - peer.lastSeen;
      if (ageMs > 18000) {
        this.remotes.delete(id);
        evicted = true;
        continue;
      }
      // Bounded freshness-weighted velocity dead-reckoning (prevents sawtooth jump & floor sinking)
      if (ageMs < 250) {
        const extrapWeight = (1 - ageMs / 250) * 0.65;
        peer.targetPos.x += peer.vel.x * dt * extrapWeight;
        peer.targetPos.y += peer.vel.y * dt * extrapWeight;
        peer.targetPos.z += peer.vel.z * dt * extrapWeight;
      }

      const dx = peer.targetPos.x - peer.pos.x;
      const dy = peer.targetPos.y - peer.pos.y;
      const dz = peer.targetPos.z - peer.pos.z;
      if (dx * dx + dy * dy + dz * dz > 140) {
        // Snap on respawn teleports
        peer.pos.x = peer.targetPos.x;
        peer.pos.y = peer.targetPos.y;
        peer.pos.z = peer.targetPos.z;
      } else {
        peer.pos.x += dx * blend;
        peer.pos.y += dy * blend;
        peer.pos.z += dz * blend;
      }
    }
    if (evicted) {
      this.callbacks.onStatusChange(this.getHudState());
    }
  }

  public getRemotePlayers(arenaId?: ArenaId): RemotePlayerState[] {
    const list: RemotePlayerState[] = [];
    for (const peer of this.remotes.values()) {
      if (!arenaId || peer.arenaId === arenaId) {
        list.push(peer);
      }
    }
    return list;
  }

  public getHudState(): PartyHudState {
    const peers = Array.from(this.remotes.values()).map((p) => ({
      id: p.id,
      callsign: p.callsign,
      skin: p.skin,
      arenaId: p.arenaId,
    }));
    return {
      status: this.status,
      roomCode: this.config.roomCode,
      callsign: this.config.callsign,
      serverUrl: this.config.serverUrl,
      localId: this.localId,
      playerCount: this.status === 'connected' ? 1 + peers.length : 0,
      peers,
      error: this.error,
    };
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // ignore transient write errors
    }
  }

  private upsertRemote(raw: Record<string, unknown>): void {
    const id = String(raw.id || '');
    if (!id || id === this.localId) return;
    const now = performance.now();
    const pos = safeVec3(raw.pos);
    const existing = this.remotes.get(id);

    if (existing) {
      existing.callsign = typeof raw.callsign === 'string' ? raw.callsign : existing.callsign;
      existing.skin = normalizeSkin(raw.skin);
      existing.arenaId = normalizeArena(raw.arenaId);
      existing.targetPos = pos;
      existing.vel = safeVec3(raw.vel, { x: 0, y: 0, z: 0 });
      existing.rollQuat = safeQuat(raw.rollQuat);
      existing.fireball = Boolean(raw.fireball);
      existing.grappleActive = Boolean(raw.grappleActive);
      existing.grappleAnchor = safeVec3(raw.grappleAnchor, { x: 0, y: 0, z: 0 });
      existing.shieldActive = Boolean(raw.shieldActive);
      existing.speed = typeof raw.speed === 'number' ? raw.speed : 0;
      existing.lastSeen = now;
    } else {
      this.remotes.set(id, {
        id,
        callsign: typeof raw.callsign === 'string' ? raw.callsign : 'PEER BALL',
        skin: normalizeSkin(raw.skin),
        arenaId: normalizeArena(raw.arenaId),
        pos: { ...pos },
        targetPos: { ...pos },
        vel: safeVec3(raw.vel, { x: 0, y: 0, z: 0 }),
        rollQuat: safeQuat(raw.rollQuat),
        fireball: Boolean(raw.fireball),
        grappleActive: Boolean(raw.grappleActive),
        grappleAnchor: safeVec3(raw.grappleAnchor, { x: 0, y: 0, z: 0 }),
        shieldActive: Boolean(raw.shieldActive),
        speed: typeof raw.speed === 'number' ? raw.speed : 0,
        lastSeen: now,
      });
    }
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (type === 'welcome') {
      this.localId = String(msg.id || '');
      this.status = 'connected';
      this.error = null;
      this.remotes.clear();
      if (Array.isArray(msg.players)) {
        for (const p of msg.players) {
          if (p && typeof p === 'object') {
            this.upsertRemote(p as Record<string, unknown>);
          }
        }
      }
      this.callbacks.onStatusChange(this.getHudState());
      return;
    }

    if (type === 'player_joined') {
      if (msg.player && typeof msg.player === 'object') {
        this.upsertRemote(msg.player as Record<string, unknown>);
        this.callbacks.onStatusChange(this.getHudState());
      }
      return;
    }

    if (type === 'player_left') {
      const id = String(msg.id || '');
      if (this.remotes.delete(id)) {
        this.callbacks.onStatusChange(this.getHudState());
      }
      return;
    }

    if (type === 'state') {
      this.upsertRemote(msg);
      return;
    }

    if (type === 'boop') {
      const boop: IncomingBoopEvent = {
        fromId: String(msg.fromId || ''),
        fromCallsign: String(msg.fromCallsign || 'PEER BALL'),
        targetId: String(msg.targetId || ''),
        arenaId: typeof msg.arenaId === 'string' ? normalizeArena(msg.arenaId) : undefined,
        impulse: safeVec3(msg.impulse, { x: 0, y: 0, z: 0 }),
        fireball: Boolean(msg.fireball),
        speed: typeof msg.speed === 'number' && Number.isFinite(msg.speed) ? msg.speed : 0,
      };
      if (boop.targetId === this.localId) {
        this.callbacks.onBoopReceived(boop);
      } else {
        this.callbacks.onPeerBoopVisual(boop);
      }
      return;
    }

    if (type === 'killfeed') {
      const viaRaw = String(msg.via || 'VOID');
      const via: 'VOID' | 'SLAM' | 'FIREBALL' =
        viaRaw === 'SLAM' || viaRaw === 'FIREBALL' ? viaRaw : 'VOID';
      this.callbacks.onKillfeed({
        killer: String(msg.killer || 'BALL'),
        verb: String(msg.verb || 'BOOPED'),
        victim: String(msg.victim || 'PEER'),
        via,
        isEnvironmental: Boolean(msg.isEnvironmental),
      });
      return;
    }

    if (type === 'error') {
      this.status = 'error';
      this.error = String(msg.message || 'Party server error');
      const socket = this.ws;
      this.ws = null;
      if (socket) {
        try {
          socket.close();
        } catch {
          // ignore
        }
      }
      this.callbacks.onStatusChange(this.getHudState());
    }
  }
}
