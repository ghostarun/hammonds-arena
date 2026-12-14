import { SlowMoHudState } from './types';

export const SLOWMO_MIN_SCALE = 0.35;
export const SLOWMO_DURATION = 0.65;
export const SLOWMO_RECOVERY_WINDOW = 0.18;

export interface SlowMoControllerState {
  active: boolean;
  timer: number;
  duration: number;
  timeScale: number;
  cameraPunch: number; // 0..1 smooth zoom punch-in
  banner: string;
  subtext: string;
  accent: string;
}

export interface SlowMoTriggerInput {
  enabled: boolean;
  via: 'VOID' | 'SLAM' | 'FIREBALL';
  isBoss: boolean;
  recentBoopCount: number;
}

export function createSlowMoState(): SlowMoControllerState {
  return {
    active: false,
    timer: 0,
    duration: SLOWMO_DURATION,
    timeScale: 1.0,
    cameraPunch: 0,
    banner: '',
    subtext: '',
    accent: '#F97316',
  };
}

export function getMultiBoopBanner(boopCount: number): {
  banner: string;
  subtext: string;
  accent: string;
} {
  if (boopCount >= 5) {
    return {
      banner: 'TEAM WIPE BOOP!!',
      subtext: `${boopCount}x ENVIRONMENTAL MASSACRE`,
      accent: '#FACC15',
    };
  }
  if (boopCount === 4) {
    return {
      banner: 'QUADRA BOOP!!',
      subtext: '4x ENVIRONMENTAL KNOCKOFF',
      accent: '#FACC15',
    };
  }
  if (boopCount === 3) {
    return {
      banner: 'TRIPLE BOOP!!',
      subtext: '3x ENVIRONMENTAL KNOCKOFF',
      accent: '#F97316',
    };
  }
  return {
    banner: 'DOUBLE BOOP!!',
    subtext: '2x ENVIRONMENTAL KNOCKOFF',
    accent: '#22D3EE',
  };
}

/**
 * Evaluates whether an elimination triggers the Dramatic Slow-Mo Killcam Flash.
 * Triggers on Double/Triple/Quadra+ Environmental Boops or Boss Void Knockoff / Elimination.
 */
export function triggerSlowMoForElimination(
  state: SlowMoControllerState,
  input: SlowMoTriggerInput
): boolean {
  if (!input.enabled) return false;

  if (input.isBoss) {
    state.active = true;
    state.duration = SLOWMO_DURATION;
    state.timer = SLOWMO_DURATION;
    state.timeScale = SLOWMO_MIN_SCALE;
    state.cameraPunch = 1;
    if (input.via === 'VOID') {
      state.banner = 'BOSS VOID KNOCKOFF!!';
      state.subtext = 'TITAN MECH LAUNCHED INTO THE ABYSS';
    } else {
      state.banner = 'BOSS ELIMINATED!!';
      state.subtext = 'ARMORED TITAN MECH DESTROYED';
    }
    state.accent = '#FACC15';
    return true;
  }

  if (input.via === 'VOID' && input.recentBoopCount >= 2) {
    const meta = getMultiBoopBanner(input.recentBoopCount);
    state.active = true;
    state.duration = SLOWMO_DURATION;
    state.timer = SLOWMO_DURATION;
    state.timeScale = SLOWMO_MIN_SCALE;
    state.cameraPunch = 1;
    state.banner = meta.banner;
    state.subtext = meta.subtext;
    state.accent = meta.accent;
    return true;
  }

  return false;
}

/** Advances slow-mo timer in real-time (unscaled) seconds and smoothly eases timeScale back to 1.0 */
export function stepSlowMo(state: SlowMoControllerState, realDt: number): void {
  if (!state.active) {
    state.timeScale = 1.0;
    state.cameraPunch = 0;
    return;
  }

  state.timer = Math.max(0, state.timer - realDt);
  if (state.timer <= 0) {
    state.active = false;
    state.timeScale = 1.0;
    state.cameraPunch = 0;
    return;
  }

  if (state.timer <= SLOWMO_RECOVERY_WINDOW) {
    // Smooth ease-out from 0.35 back to 1.0 during final recovery window
    const t = 1 - state.timer / SLOWMO_RECOVERY_WINDOW;
    const smooth = t * t * (3 - 2 * t);
    state.timeScale = SLOWMO_MIN_SCALE + (1.0 - SLOWMO_MIN_SCALE) * smooth;
    state.cameraPunch = 1 - smooth;
  } else {
    state.timeScale = SLOWMO_MIN_SCALE;
    state.cameraPunch = 1;
  }
}

export function toSlowMoHud(state: SlowMoControllerState): SlowMoHudState {
  return {
    active: state.active,
    banner: state.banner,
    subtext: state.subtext,
    accent: state.accent,
    intensity: state.active ? state.cameraPunch : 0,
  };
}
