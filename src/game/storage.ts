import {
  ArenaId,
  BallSkinId,
  BallSkinMeta,
  BossSurvivalRecord,
  BrawlRecord,
  GameSettings,
  GauntletRecord,
  GhostSample,
  MedalTier,
  PartyConfig,
} from './types';

const KEYS = {
  gauntlet: 'hammonds_arena_gauntlet_v1',
  brawl: 'hammonds_arena_brawl_v1',
  bossSurvival: 'hammonds_arena_boss_v3',
  partyConfig: 'hammonds_arena_party_v3',
  settings: 'hammonds_arena_settings_v3',
  legacySettingsV2: 'hammonds_arena_settings_v2',
  legacySettings: 'hammonds_arena_settings_v1',
};

export const BALL_SKINS: BallSkinMeta[] = [
  {
    id: 'titanium',
    name: 'Titanium Overwatch',
    tagline: 'Brushed titanium plates & tactical cyan trim',
    swatches: ['#cbd5e1', '#22D3EE', '#475569'],
  },
  {
    id: 'carbon',
    name: 'Fireball Carbon',
    tagline: 'Matte black carbon weave & molten orange core',
    swatches: ['#111827', '#F97316', '#FACC15'],
  },
  {
    id: 'merry-gold',
    name: 'Going Merry Gold',
    tagline: 'Pearl white hull, royal gold & ocean teal stripes',
    swatches: ['#f8fafc', '#f59e0b', '#14b8a6'],
  },
  {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    tagline: 'Deep obsidian with electric violet/cyan wireframe glow',
    swatches: ['#090b1a', '#a855f7', '#22D3EE'],
  },
];

const VALID_SKINS = new Set<BallSkinId>(['titanium', 'carbon', 'merry-gold', 'cyber-neon']);
const VALID_ARENAS = new Set<ArenaId>(['neo-colosseum', 'ilios-well', 'lijiang-garden']);

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1.0,
  volume: 0.7,
  muted: false,
  showFps: true,
  invertY: false,
  ballSkin: 'titanium',
  arenaId: 'neo-colosseum',
  slowMoKillcam: true,
};

export const DEFAULT_BRAWL_RECORD: BrawlRecord = {
  highScore: 0,
  bestCombo: 0,
  totalBoops: 0,
  bestWave: 1,
};

export const DEFAULT_BOSS_SURVIVAL_RECORD: BossSurvivalRecord = {
  highScore: 0,
  bestWave: 1,
  bossesDefeated: 0,
  bestCombo: 0,
};

export const DEFAULT_PARTY_CONFIG: PartyConfig = {
  callsign: 'WRECKING-1',
  roomCode: 'ARENA1',
  serverUrl: 'ws://127.0.0.1:4176',
};

export function getGauntletMedal(timeMs: number): MedalTier {
  if (timeMs <= 24000) return 'CHAMPION';
  if (timeMs <= 34000) return 'TOP 500';
  if (timeMs <= 48000) return 'GOLD';
  return 'NONE';
}

export function loadSettings(): GameSettings {
  try {
    const raw =
      localStorage.getItem(KEYS.settings) ??
      localStorage.getItem(KEYS.legacySettingsV2) ??
      localStorage.getItem(KEYS.legacySettings);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const merged: GameSettings = { ...DEFAULT_SETTINGS, ...parsed };
    if (!VALID_SKINS.has(merged.ballSkin)) merged.ballSkin = 'titanium';
    if (!VALID_ARENAS.has(merged.arenaId)) merged.arenaId = 'neo-colosseum';
    if (typeof merged.slowMoKillcam !== 'boolean') merged.slowMoKillcam = true;
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(KEYS.settings, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function gauntletStorageKey(arenaId: ArenaId): string {
  return arenaId === 'neo-colosseum' ? KEYS.gauntlet : `${KEYS.gauntlet}_${arenaId}`;
}

export function loadGauntletRecord(arenaId: ArenaId = 'neo-colosseum'): GauntletRecord | null {
  try {
    const raw = localStorage.getItem(gauntletStorageKey(arenaId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GauntletRecord;
    if (typeof parsed.bestTimeMs !== 'number' || !Array.isArray(parsed.ghost)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveGauntletRecord(
  record: GauntletRecord,
  arenaId: ArenaId = 'neo-colosseum'
): void {
  try {
    // Compact floats to 2 decimal places so ghost replays stay light in localStorage
    const compactGhost: GhostSample[] = record.ghost.map((g) => ({
      t: Math.round(g.t * 1000) / 1000,
      x: Math.round(g.x * 100) / 100,
      y: Math.round(g.y * 100) / 100,
      z: Math.round(g.z * 100) / 100,
      fireball: g.fireball,
    }));
    localStorage.setItem(
      gauntletStorageKey(arenaId),
      JSON.stringify({
        ...record,
        ghost: compactGhost,
      })
    );
  } catch {
    // Ignore quota errors
  }
}

export function loadBrawlRecord(): BrawlRecord {
  try {
    const raw = localStorage.getItem(KEYS.brawl);
    if (!raw) return { ...DEFAULT_BRAWL_RECORD };
    return { ...DEFAULT_BRAWL_RECORD, ...(JSON.parse(raw) as Partial<BrawlRecord>) };
  } catch {
    return { ...DEFAULT_BRAWL_RECORD };
  }
}

export function saveBrawlRecord(record: BrawlRecord): void {
  try {
    localStorage.setItem(KEYS.brawl, JSON.stringify(record));
  } catch {
    // Ignore quota errors
  }
}

function bossSurvivalStorageKey(arenaId: ArenaId): string {
  return `${KEYS.bossSurvival}_${arenaId}`;
}

export function loadBossSurvivalRecord(
  arenaId: ArenaId = 'neo-colosseum'
): BossSurvivalRecord {
  try {
    const raw = localStorage.getItem(bossSurvivalStorageKey(arenaId));
    if (!raw) return { ...DEFAULT_BOSS_SURVIVAL_RECORD };
    return {
      ...DEFAULT_BOSS_SURVIVAL_RECORD,
      ...(JSON.parse(raw) as Partial<BossSurvivalRecord>),
    };
  } catch {
    return { ...DEFAULT_BOSS_SURVIVAL_RECORD };
  }
}

export function saveBossSurvivalRecord(
  record: BossSurvivalRecord,
  arenaId: ArenaId = 'neo-colosseum'
): void {
  try {
    localStorage.setItem(bossSurvivalStorageKey(arenaId), JSON.stringify(record));
  } catch {
    // Ignore quota errors
  }
}

export function loadPartyConfig(): PartyConfig {
  try {
    const raw = localStorage.getItem(KEYS.partyConfig);
    if (!raw) return { ...DEFAULT_PARTY_CONFIG };
    const parsed = JSON.parse(raw) as Partial<PartyConfig>;
    return {
      callsign: (parsed.callsign || DEFAULT_PARTY_CONFIG.callsign).slice(0, 16),
      roomCode: (parsed.roomCode || DEFAULT_PARTY_CONFIG.roomCode).slice(0, 12),
      serverUrl: parsed.serverUrl || DEFAULT_PARTY_CONFIG.serverUrl,
    };
  } catch {
    return { ...DEFAULT_PARTY_CONFIG };
  }
}

export function savePartyConfig(cfg: PartyConfig): void {
  try {
    localStorage.setItem(KEYS.partyConfig, JSON.stringify(cfg));
  } catch {
    // Ignore quota errors
  }
}

/** Interpolates a saved Ghost Replay position at time tSec */
export function sampleGhostAtTime(
  ghost: GhostSample[],
  tSec: number
): { x: number; y: number; z: number; fireball: boolean } | null {
  if (!ghost || ghost.length === 0) return null;
  if (tSec <= ghost[0].t) {
    return { x: ghost[0].x, y: ghost[0].y, z: ghost[0].z, fireball: ghost[0].fireball };
  }
  const last = ghost[ghost.length - 1];
  if (tSec >= last.t) {
    return { x: last.x, y: last.y, z: last.z, fireball: last.fireball };
  }

  // Binary search for bracketing frames
  let lo = 0;
  let hi = ghost.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (ghost[mid].t <= tSec) lo = mid;
    else hi = mid;
  }

  const a = ghost[lo];
  const b = ghost[hi];
  const span = Math.max(1e-4, b.t - a.t);
  const alpha = Math.max(0, Math.min(1, (tSec - a.t) / span));

  return {
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    fireball: alpha < 0.5 ? a.fireball : b.fireball,
  };
}
