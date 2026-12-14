import { ArenaCollider, ArenaDefinition, ArenaId, GauntletRing, Vec3 } from './types';

export const VOID_Y = -16;
export const PLAYER_SPAWN: Vec3 = { x: 0, y: 1.25, z: 21.5 };
export const GAUNTLET_SPAWN: Vec3 = { x: 0, y: 1.25, z: 22.5 };

// ============================================================================
// ARENA 1: NEO-COLOSSEUM (Classic multi-level neon wrecking-ball arena)
// ============================================================================
export const ARENA_COLLIDERS: ArenaCollider[] = [
  // === MAIN CENTRAL FLOATING DECK (y = 0 surface) ===
  {
    id: 'deck-core',
    kind: 'box',
    min: { x: -18, y: -2.2, z: -18 },
    max: { x: 18, y: 0, z: 18 },
    grappleable: false,
    material: 'deck',
  },
  // South launch deck (spawn side)
  {
    id: 'deck-south',
    kind: 'box',
    min: { x: -10.5, y: -2.2, z: 18 },
    max: { x: 10.5, y: 0, z: 27 },
    grappleable: false,
    material: 'deck',
  },
  // North boop deck
  {
    id: 'deck-north',
    kind: 'box',
    min: { x: -10.5, y: -2.2, z: -27 },
    max: { x: 10.5, y: 0, z: -18 },
    grappleable: false,
    material: 'deck',
  },

  // === ELEVATED HIGH-GROUND SNIPER BALCONIES (East & West) ===
  {
    id: 'highground-east',
    kind: 'box',
    min: { x: 19, y: 2.8, z: -10 },
    max: { x: 27, y: 4.5, z: 10 },
    grappleable: true,
    material: 'bridge',
  },
  {
    id: 'ramp-east',
    kind: 'box',
    min: { x: 11.5, y: -0.5, z: -4.2 },
    max: { x: 19, y: 4.5, z: 4.2 },
    grappleable: false,
    material: 'ramp',
    ramp: { axis: 'x', dir: 1, yLow: 0, yHigh: 4.5 },
  },
  {
    id: 'highground-west',
    kind: 'box',
    min: { x: -27, y: 2.8, z: -10 },
    max: { x: -19, y: 4.5, z: 10 },
    grappleable: true,
    material: 'bridge',
  },
  {
    id: 'ramp-west',
    kind: 'box',
    min: { x: -19, y: -0.5, z: -4.2 },
    max: { x: -11.5, y: 4.5, z: 4.2 },
    grappleable: false,
    material: 'ramp',
    ramp: { axis: 'x', dir: -1, yLow: 0, yHigh: 4.5 },
  },

  // === CENTRAL NEO-TOWER (iconic spin-to-win grapple core) ===
  {
    id: 'central-tower',
    kind: 'cylinder',
    x: 0,
    z: 0,
    yMin: 0,
    yMax: 15.5,
    radius: 3.1,
    grappleable: true,
    material: 'tower',
  },
  {
    id: 'central-crown',
    kind: 'cylinder',
    x: 0,
    z: 0,
    yMin: 15.5,
    yMax: 16.5,
    radius: 4.3,
    grappleable: true,
    material: 'crown',
  },

  // === 4 CORNER GRAPPLE PILLARS (near diagonal void edges) ===
  {
    id: 'pillar-ne',
    kind: 'cylinder',
    x: 14.5,
    z: -14.5,
    yMin: 0,
    yMax: 14.5,
    radius: 1.55,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'pillar-nw',
    kind: 'cylinder',
    x: -14.5,
    z: -14.5,
    yMin: 0,
    yMax: 14.5,
    radius: 1.55,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'pillar-se',
    kind: 'cylinder',
    x: 14.5,
    z: 14.5,
    yMin: 0,
    yMax: 14.5,
    radius: 1.55,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'pillar-sw',
    kind: 'cylinder',
    x: -14.5,
    z: 14.5,
    yMin: 0,
    yMax: 14.5,
    radius: 1.55,
    grappleable: true,
    material: 'pillar',
  },

  // === NORTH & SOUTH GRAPPLE ARCHES (open center for boops, high crossbar for swings) ===
  {
    id: 'arch-north-left',
    kind: 'box',
    min: { x: -10.5, y: 0, z: -26.5 },
    max: { x: -7.5, y: 11.5, z: -24.0 },
    grappleable: true,
    material: 'wall',
  },
  {
    id: 'arch-north-right',
    kind: 'box',
    min: { x: 7.5, y: 0, z: -26.5 },
    max: { x: 10.5, y: 11.5, z: -24.0 },
    grappleable: true,
    material: 'wall',
  },
  {
    id: 'arch-north-beam',
    kind: 'box',
    min: { x: -10.5, y: 9.2, z: -26.5 },
    max: { x: 10.5, y: 11.5, z: -24.0 },
    grappleable: true,
    material: 'accent',
  },
  {
    id: 'arch-south-left',
    kind: 'box',
    min: { x: -10.5, y: 0, z: 24.0 },
    max: { x: -7.5, y: 11.5, z: 26.5 },
    grappleable: true,
    material: 'wall',
  },
  {
    id: 'arch-south-right',
    kind: 'box',
    min: { x: 7.5, y: 0, z: 24.0 },
    max: { x: 10.5, y: 11.5, z: 26.5 },
    grappleable: true,
    material: 'wall',
  },
  {
    id: 'arch-south-beam',
    kind: 'box',
    min: { x: -10.5, y: 9.2, z: 24.0 },
    max: { x: 10.5, y: 11.5, z: 26.5 },
    grappleable: true,
    material: 'accent',
  },

  // === OUTER FLOATING GRAPPLE BEACONS (for aerial Void-Skim swings in Gauntlet!) ===
  {
    id: 'beacon-east',
    kind: 'box',
    min: { x: 25.0, y: 4.5, z: -1.6 },
    max: { x: 27.0, y: 14.0, z: 1.6 },
    grappleable: true,
    material: 'wall',
  },
  {
    id: 'beacon-west',
    kind: 'box',
    min: { x: -27.0, y: 4.5, z: -1.6 },
    max: { x: -25.0, y: 14.0, z: 1.6 },
    grappleable: true,
    material: 'wall',
  },
];

export const ENEMY_SPAWN_POINTS: {
  sniper: Vec3[];
  tank: Vec3[];
  support: Vec3[];
} = {
  sniper: [
    { x: 22.5, y: 5.5, z: -5.5 },
    { x: 22.5, y: 5.5, z: 5.5 },
    { x: -22.5, y: 5.5, z: -5.5 },
    { x: -22.5, y: 5.5, z: 5.5 },
    { x: 0, y: 1.2, z: -21.5 },
  ],
  tank: [
    { x: 8.5, y: 1.3, z: -7.5 },
    { x: -8.5, y: 1.3, z: -7.5 },
    { x: 9.5, y: 1.3, z: 7.5 },
    { x: -9.5, y: 1.3, z: 7.5 },
    { x: 0, y: 1.3, z: -12.5 },
  ],
  support: [
    { x: 6.5, y: 1.3, z: -13.5 },
    { x: -6.5, y: 1.3, z: -13.5 },
    { x: 11.0, y: 1.3, z: 0 },
    { x: -11.0, y: 1.3, z: 0 },
  ],
};

export const GAUNTLET_RINGS: GauntletRing[] = [
  {
    index: 0,
    position: { x: 0, y: 2.8, z: 13.5 },
    normal: { x: 0, y: 0, z: -1 },
    radius: 3.8,
    label: 'LAUNCH GATE',
  },
  {
    index: 1,
    position: { x: 9.5, y: 4.8, z: 7.5 },
    normal: { x: 0.85, y: 0.15, z: -0.5 },
    radius: 3.8,
    label: 'SE PILLAR SWING',
  },
  {
    index: 2,
    position: { x: 22.5, y: 7.8, z: 0 },
    normal: { x: 0, y: 0.1, z: -1 },
    radius: 4.0,
    label: 'EAST HIGHGROUND',
  },
  {
    index: 3,
    position: { x: 17.5, y: 8.5, z: -14.5 },
    normal: { x: -0.7, y: 0, z: -0.7 },
    radius: 4.2,
    label: 'NE VOID APEX',
  },
  {
    index: 4,
    position: { x: 0, y: 5.8, z: -23.5 },
    normal: { x: -1, y: 0, z: 0 },
    radius: 4.0,
    label: 'NORTH ARCH THREAD',
  },
  {
    index: 5,
    position: { x: -17.5, y: 8.5, z: -14.5 },
    normal: { x: -0.5, y: 0, z: 0.86 },
    radius: 4.2,
    label: 'NW PILLAR SLING',
  },
  {
    index: 6,
    position: { x: -22.5, y: 7.8, z: 0 },
    normal: { x: 0, y: 0.1, z: 1 },
    radius: 4.0,
    label: 'WEST BALCONY',
  },
  {
    index: 7,
    position: { x: -12.0, y: 6.5, z: 13.5 },
    normal: { x: 0.8, y: 0.25, z: -0.5 },
    radius: 4.0,
    label: 'SW LAUNCH ARC',
  },
  {
    index: 8,
    position: { x: 0, y: 12.2, z: 7.2 },
    normal: { x: 0, y: 0.2, z: -1 },
    radius: 4.2,
    label: 'TOWER SKY ORBIT',
  },
  {
    index: 9,
    position: { x: 0, y: 4.2, z: -11.5 },
    normal: { x: 0, y: -0.25, z: -1 },
    radius: 4.4,
    label: 'FINISH SLAM GATE',
  },
];

export function isSafeFloorPoint(x: number, z: number, margin = 1.6): boolean {
  if (Math.abs(x) <= 18 - margin && Math.abs(z) <= 18 - margin) {
    if (x * x + z * z < 4.5 * 4.5) return false;
    const pillars = [
      [14.5, -14.5],
      [-14.5, -14.5],
      [14.5, 14.5],
      [-14.5, 14.5],
    ];
    for (const [px, pz] of pillars) {
      const dx = x - px;
      const dz = z - pz;
      if (dx * dx + dz * dz < 2.8 * 2.8) return false;
    }
    return true;
  }
  if (Math.abs(x) <= 10.5 - margin && Math.abs(z) >= 18 - 0.5 && Math.abs(z) <= 25.5 - margin) {
    return true;
  }
  if (Math.abs(x) >= 19 && Math.abs(x) <= 27 - margin && Math.abs(z) <= 10 - margin) {
    return true;
  }
  return false;
}

// ============================================================================
// ARENA 2: ILIOS WELL TRIBUTE (Central bottomless death pit + 360° archways)
// ============================================================================
export const ILIOS_WELL_PIT_HALF = 6.8;

const ILIOS_COLLIDERS: ArenaCollider[] = [
  // === 4 COURTYARD RING SLABS SURROUNDING MASSIVE CENTRAL WELL PIT (-6.8..6.8 open!) ===
  {
    id: 'ilios-deck-north',
    kind: 'box',
    min: { x: -20.5, y: -2.4, z: -20.5 },
    max: { x: 20.5, y: 0, z: -ILIOS_WELL_PIT_HALF },
    grappleable: false,
    material: 'deck',
  },
  {
    id: 'ilios-deck-south',
    kind: 'box',
    min: { x: -20.5, y: -2.4, z: ILIOS_WELL_PIT_HALF },
    max: { x: 20.5, y: 0, z: 20.5 },
    grappleable: false,
    material: 'deck',
  },
  {
    id: 'ilios-deck-east',
    kind: 'box',
    min: { x: ILIOS_WELL_PIT_HALF, y: -2.4, z: -ILIOS_WELL_PIT_HALF },
    max: { x: 20.5, y: 0, z: ILIOS_WELL_PIT_HALF },
    grappleable: false,
    material: 'deck',
  },
  {
    id: 'ilios-deck-west',
    kind: 'box',
    min: { x: -20.5, y: -2.4, z: -ILIOS_WELL_PIT_HALF },
    max: { x: -ILIOS_WELL_PIT_HALF, y: 0, z: ILIOS_WELL_PIT_HALF },
    grappleable: false,
    material: 'deck',
  },

  // === ELEVATED MEDITERRANEAN OVERLOOK TERRACES (East & West) ===
  {
    id: 'ilios-terrace-east',
    kind: 'box',
    min: { x: 21.5, y: 2.0, z: -7.5 },
    max: { x: 27.5, y: 3.6, z: 7.5 },
    grappleable: true,
    material: 'bridge',
  },
  {
    id: 'ilios-ramp-east',
    kind: 'box',
    min: { x: 16.0, y: -0.4, z: -3.4 },
    max: { x: 21.5, y: 3.6, z: 3.4 },
    grappleable: false,
    material: 'ramp',
    ramp: { axis: 'x', dir: 1, yLow: 0, yHigh: 3.6 },
  },
  {
    id: 'ilios-terrace-west',
    kind: 'box',
    min: { x: -27.5, y: 2.0, z: -7.5 },
    max: { x: -21.5, y: 3.6, z: 7.5 },
    grappleable: true,
    material: 'bridge',
  },
  {
    id: 'ilios-ramp-west',
    kind: 'box',
    min: { x: -21.5, y: -0.4, z: -3.4 },
    max: { x: -16.0, y: 3.6, z: 3.4 },
    grappleable: false,
    material: 'ramp',
    ramp: { axis: 'x', dir: -1, yLow: 0, yHigh: 3.6 },
  },

  // === SUSPENDED SKY-ANCHOR DIRECTLY ABOVE THE WELL (360° spin-to-win core!) ===
  {
    id: 'ilios-well-sky-anchor',
    kind: 'cylinder',
    x: 0,
    z: 0,
    yMin: 12.2,
    yMax: 16.2,
    radius: 1.85,
    grappleable: true,
    material: 'crown',
  },

  // === 4 INNER WELL RIM ARCHWAY PILLARS ===
  {
    id: 'ilios-well-pillar-ne',
    kind: 'cylinder',
    x: 8.6,
    z: -8.6,
    yMin: 0,
    yMax: 13.8,
    radius: 1.28,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'ilios-well-pillar-nw',
    kind: 'cylinder',
    x: -8.6,
    z: -8.6,
    yMin: 0,
    yMax: 13.8,
    radius: 1.28,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'ilios-well-pillar-se',
    kind: 'cylinder',
    x: 8.6,
    z: 8.6,
    yMin: 0,
    yMax: 13.8,
    radius: 1.28,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'ilios-well-pillar-sw',
    kind: 'cylinder',
    x: -8.6,
    z: 8.6,
    yMin: 0,
    yMax: 13.8,
    radius: 1.28,
    grappleable: true,
    material: 'pillar',
  },

  // === 4 OVERHEAD WELL ARCH CROSSBEAMS (classic Ilios grapple arches!) ===
  {
    id: 'ilios-arch-north',
    kind: 'box',
    min: { x: -8.6, y: 11.4, z: -9.5 },
    max: { x: 8.6, y: 13.2, z: -7.7 },
    grappleable: true,
    material: 'accent',
  },
  {
    id: 'ilios-arch-south',
    kind: 'box',
    min: { x: -8.6, y: 11.4, z: 7.7 },
    max: { x: 8.6, y: 13.2, z: 9.5 },
    grappleable: true,
    material: 'accent',
  },
  {
    id: 'ilios-arch-east',
    kind: 'box',
    min: { x: 7.7, y: 11.4, z: -8.6 },
    max: { x: 9.5, y: 13.2, z: 8.6 },
    grappleable: true,
    material: 'accent',
  },
  {
    id: 'ilios-arch-west',
    kind: 'box',
    min: { x: -9.5, y: 11.4, z: -8.6 },
    max: { x: -7.7, y: 13.2, z: 8.6 },
    grappleable: true,
    material: 'accent',
  },

  // === 4 OUTER PERIMETER LIGHTHOUSE COLUMNS (for perimeter cliff swings!) ===
  {
    id: 'ilios-outer-ne',
    kind: 'cylinder',
    x: 16.2,
    z: -16.2,
    yMin: 0,
    yMax: 12.5,
    radius: 1.35,
    grappleable: true,
    material: 'tower',
  },
  {
    id: 'ilios-outer-nw',
    kind: 'cylinder',
    x: -16.2,
    z: -16.2,
    yMin: 0,
    yMax: 12.5,
    radius: 1.35,
    grappleable: true,
    material: 'tower',
  },
  {
    id: 'ilios-outer-se',
    kind: 'cylinder',
    x: 16.2,
    z: 16.2,
    yMin: 0,
    yMax: 12.5,
    radius: 1.35,
    grappleable: true,
    material: 'tower',
  },
  {
    id: 'ilios-outer-sw',
    kind: 'cylinder',
    x: -16.2,
    z: 16.2,
    yMin: 0,
    yMax: 12.5,
    radius: 1.35,
    grappleable: true,
    material: 'tower',
  },
];

function isIliosSafeFloorPoint(x: number, z: number, margin = 1.6): boolean {
  // Massive central death pit!
  if (Math.abs(x) < ILIOS_WELL_PIT_HALF + margin && Math.abs(z) < ILIOS_WELL_PIT_HALF + margin) {
    return false;
  }
  // Check pillar interiors
  const pillars = [
    [8.6, -8.6],
    [-8.6, -8.6],
    [8.6, 8.6],
    [-8.6, 8.6],
    [16.2, -16.2],
    [-16.2, -16.2],
    [16.2, 16.2],
    [-16.2, 16.2],
  ];
  for (const [px, pz] of pillars) {
    const dx = x - px;
    const dz = z - pz;
    if (dx * dx + dz * dz < 2.6 * 2.6) return false;
  }
  // Main courtyard ring around the well
  if (Math.abs(x) <= 20.5 - margin && Math.abs(z) <= 20.5 - margin) {
    return true;
  }
  // East/West raised coastal terraces
  if (Math.abs(x) >= 21.5 && Math.abs(x) <= 27.5 - margin && Math.abs(z) <= 7.5 - margin) {
    return true;
  }
  return false;
}

const ILIOS_GAUNTLET_RINGS: GauntletRing[] = [
  {
    index: 0,
    position: { x: 0, y: 2.8, z: 12.2 },
    normal: { x: 0.7, y: 0, z: -0.7 },
    radius: 3.8,
    label: 'WELL RIM LAUNCH',
  },
  {
    index: 1,
    position: { x: 12.5, y: 4.5, z: 6.5 },
    normal: { x: 0.25, y: 0.1, z: -0.96 },
    radius: 3.8,
    label: 'SE ARCH ORBIT',
  },
  {
    index: 2,
    position: { x: 13.5, y: 6.0, z: -8.5 },
    normal: { x: -0.65, y: 0.1, z: -0.75 },
    radius: 4.0,
    label: 'NE LIGHTHOUSE SLING',
  },
  {
    index: 3,
    position: { x: 0, y: 7.2, z: -14.2 },
    normal: { x: -1, y: 0, z: 0 },
    radius: 4.0,
    label: 'NORTH CLIFF SKIM',
  },
  {
    index: 4,
    position: { x: -13.5, y: 6.2, z: -7.5 },
    normal: { x: -0.2, y: 0, z: 0.98 },
    radius: 4.0,
    label: 'NW ARCH THREAD',
  },
  {
    index: 5,
    position: { x: -24.2, y: 6.8, z: 0 },
    normal: { x: 0, y: 0.1, z: 1 },
    radius: 4.0,
    label: 'WEST TERRACE',
  },
  {
    index: 6,
    position: { x: -12.5, y: 5.5, z: 12.5 },
    normal: { x: 0.75, y: 0.2, z: -0.62 },
    radius: 4.2,
    label: 'SW LAUNCH ARC',
  },
  {
    index: 7,
    position: { x: 0, y: 8.8, z: 0 },
    normal: { x: 0.7, y: 0.2, z: -0.7 },
    radius: 4.4,
    label: 'WELL PIT FLYOVER',
  },
  {
    index: 8,
    position: { x: 24.2, y: 6.8, z: 0 },
    normal: { x: -0.85, y: 0.1, z: -0.5 },
    radius: 4.0,
    label: 'EAST TERRACE',
  },
  {
    index: 9,
    position: { x: 0, y: 4.6, z: -10.5 },
    normal: { x: 0, y: -0.2, z: -1 },
    radius: 4.4,
    label: 'ILIOS CHAMPION GATE',
  },
];

// ============================================================================
// ARENA 3: LIJIANG GARDEN BRIDGE (Two exposed void bridges + pagoda tower!)
// ============================================================================
const LIJIANG_COLLIDERS: ArenaCollider[] = [
  // === CENTRAL PAGODA COURTYARD ISLAND ===
  {
    id: 'lijiang-courtyard',
    kind: 'box',
    min: { x: -13.5, y: -2.2, z: -13.5 },
    max: { x: 13.5, y: 0, z: 13.5 },
    grappleable: false,
    material: 'deck',
  },
  // North boop overlook terrace
  {
    id: 'lijiang-north-overlook',
    kind: 'box',
    min: { x: -9.5, y: -2.2, z: -21.0 },
    max: { x: 9.5, y: 0, z: -13.5 },
    grappleable: false,
    material: 'deck',
  },

  // === TWO NARROW EXPOSED VOID BRIDGES (East & West classic boop bridges!) ===
  {
    id: 'lijiang-bridge-west',
    kind: 'box',
    min: { x: -27.5, y: -1.8, z: -3.1 },
    max: { x: -13.5, y: 0, z: 3.1 },
    grappleable: false,
    material: 'bridge',
  },
  {
    id: 'lijiang-bridge-east',
    kind: 'box',
    min: { x: 13.5, y: -1.8, z: -3.1 },
    max: { x: 27.5, y: 0, z: 3.1 },
    grappleable: false,
    material: 'bridge',
  },

  // === SOUTH APPROACH BRIDGE & SPAWN PLAZA ===
  {
    id: 'lijiang-bridge-south',
    kind: 'box',
    min: { x: -3.6, y: -1.8, z: 13.5 },
    max: { x: 3.6, y: 0, z: 21.5 },
    grappleable: false,
    material: 'bridge',
  },
  {
    id: 'lijiang-spawn-plaza',
    kind: 'box',
    min: { x: -10.5, y: -2.2, z: 21.5 },
    max: { x: 10.5, y: 0, z: 29.5 },
    grappleable: false,
    material: 'deck',
  },

  // === WEST & EAST OUTER GARDEN PAVILIONS ===
  {
    id: 'lijiang-pavilion-west',
    kind: 'box',
    min: { x: -35.5, y: -2.2, z: -9.5 },
    max: { x: -27.5, y: 0, z: 9.5 },
    grappleable: false,
    material: 'deck',
  },
  {
    id: 'lijiang-pavilion-east',
    kind: 'box',
    min: { x: 27.5, y: -2.2, z: -9.5 },
    max: { x: 35.5, y: 0, z: 9.5 },
    grappleable: false,
    material: 'deck',
  },

  // === CENTRAL PAGODA GRAPPLE TOWER (tiered roofs + high spin core!) ===
  {
    id: 'lijiang-pagoda-core',
    kind: 'cylinder',
    x: 0,
    z: 0,
    yMin: 0,
    yMax: 16.5,
    radius: 2.8,
    grappleable: true,
    material: 'tower',
  },
  {
    id: 'lijiang-pagoda-mid-eaves',
    kind: 'box',
    min: { x: -5.4, y: 9.8, z: -5.4 },
    max: { x: 5.4, y: 11.2, z: 5.4 },
    grappleable: true,
    material: 'accent',
  },
  {
    id: 'lijiang-pagoda-crown',
    kind: 'cylinder',
    x: 0,
    z: 0,
    yMin: 16.2,
    yMax: 17.5,
    radius: 4.1,
    grappleable: true,
    material: 'crown',
  },

  // === 4 COURTYARD CORNER LANTERN PILLARS ===
  {
    id: 'lijiang-lantern-ne',
    kind: 'cylinder',
    x: 11.2,
    z: -11.2,
    yMin: 0,
    yMax: 14.0,
    radius: 1.35,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'lijiang-lantern-nw',
    kind: 'cylinder',
    x: -11.2,
    z: -11.2,
    yMin: 0,
    yMax: 14.0,
    radius: 1.35,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'lijiang-lantern-se',
    kind: 'cylinder',
    x: 11.2,
    z: 11.2,
    yMin: 0,
    yMax: 14.0,
    radius: 1.35,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'lijiang-lantern-sw',
    kind: 'cylinder',
    x: -11.2,
    z: 11.2,
    yMin: 0,
    yMax: 14.0,
    radius: 1.35,
    grappleable: true,
    material: 'pillar',
  },

  // === WEST & EAST BRIDGE OVERHEAD TORII GRAPPLE ARCHES ===
  {
    id: 'lijiang-west-arch-beam',
    kind: 'box',
    min: { x: -21.8, y: 8.6, z: -4.8 },
    max: { x: -19.2, y: 10.4, z: 4.8 },
    grappleable: true,
    material: 'accent',
  },
  {
    id: 'lijiang-west-arch-n',
    kind: 'box',
    min: { x: -21.6, y: 0, z: -4.6 },
    max: { x: -19.4, y: 8.8, z: -3.2 },
    grappleable: true,
    material: 'wall',
  },
  {
    id: 'lijiang-west-arch-s',
    kind: 'box',
    min: { x: -21.6, y: 0, z: 3.2 },
    max: { x: -19.4, y: 8.8, z: 4.6 },
    grappleable: true,
    material: 'wall',
  },
  {
    id: 'lijiang-east-arch-beam',
    kind: 'box',
    min: { x: 19.2, y: 8.6, z: -4.8 },
    max: { x: 21.8, y: 10.4, z: 4.8 },
    grappleable: true,
    material: 'accent',
  },
  {
    id: 'lijiang-east-arch-n',
    kind: 'box',
    min: { x: 19.4, y: 0, z: -4.6 },
    max: { x: 21.6, y: 8.8, z: -3.2 },
    grappleable: true,
    material: 'wall',
  },
  {
    id: 'lijiang-east-arch-s',
    kind: 'box',
    min: { x: 19.4, y: 0, z: 3.2 },
    max: { x: 21.6, y: 8.8, z: 4.6 },
    grappleable: true,
    material: 'wall',
  },

  // === OUTER PAVILION GRAPPLE LANTERNS ===
  {
    id: 'lijiang-pav-west-n',
    kind: 'cylinder',
    x: -32.2,
    z: -6.5,
    yMin: 0,
    yMax: 13.5,
    radius: 1.3,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'lijiang-pav-west-s',
    kind: 'cylinder',
    x: -32.2,
    z: 6.5,
    yMin: 0,
    yMax: 13.5,
    radius: 1.3,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'lijiang-pav-east-n',
    kind: 'cylinder',
    x: 32.2,
    z: -6.5,
    yMin: 0,
    yMax: 13.5,
    radius: 1.3,
    grappleable: true,
    material: 'pillar',
  },
  {
    id: 'lijiang-pav-east-s',
    kind: 'cylinder',
    x: 32.2,
    z: 6.5,
    yMin: 0,
    yMax: 13.5,
    radius: 1.3,
    grappleable: true,
    material: 'pillar',
  },
];

function isLijiangSafeFloorPoint(x: number, z: number, margin = 1.4): boolean {
  // Central pagoda island
  if (Math.abs(x) <= 13.5 - margin && Math.abs(z) <= 13.5 - margin) {
    if (x * x + z * z < 4.2 * 4.2) return false;
    const lanterns = [
      [11.2, -11.2],
      [-11.2, -11.2],
      [11.2, 11.2],
      [-11.2, 11.2],
    ];
    for (const [px, pz] of lanterns) {
      if ((x - px) ** 2 + (z - pz) ** 2 < 2.5 * 2.5) return false;
    }
    return true;
  }
  // North overlook
  if (Math.abs(x) <= 9.5 - margin && z <= -13.0 && z >= -21.0 + margin) return true;
  // West & East narrow void bridges (small margin so enemies can bravely walk across bridges!)
  const bridgeMargin = Math.min(margin, 0.95);
  if (Math.abs(x) >= 13.0 && Math.abs(x) <= 28.0 && Math.abs(z) <= 3.1 - bridgeMargin) {
    return true;
  }
  // South approach bridge & spawn plaza
  if (Math.abs(x) <= 3.6 - bridgeMargin && z >= 13.0 && z <= 22.0) return true;
  if (Math.abs(x) <= 10.5 - margin && z >= 21.5 && z <= 29.5 - margin) return true;
  // Outer West & East pavilions
  if (Math.abs(x) >= 27.5 && Math.abs(x) <= 35.5 - margin && Math.abs(z) <= 9.5 - margin) {
    const pavPillars = [
      [-32.2, -6.5],
      [-32.2, 6.5],
      [32.2, -6.5],
      [32.2, 6.5],
    ];
    for (const [px, pz] of pavPillars) {
      if ((x - px) ** 2 + (z - pz) ** 2 < 2.4 * 2.4) return false;
    }
    return true;
  }
  return false;
}

const LIJIANG_GAUNTLET_RINGS: GauntletRing[] = [
  {
    index: 0,
    position: { x: 0, y: 2.8, z: 17.5 },
    normal: { x: 0, y: 0, z: -1 },
    radius: 3.8,
    label: 'SOUTH BRIDGE LAUNCH',
  },
  {
    index: 1,
    position: { x: 8.2, y: 5.0, z: 6.2 },
    normal: { x: 0.8, y: 0.1, z: -0.6 },
    radius: 3.8,
    label: 'PAGODA ENTRY SWING',
  },
  {
    index: 2,
    position: { x: 20.5, y: 4.4, z: 0 },
    normal: { x: 1, y: 0, z: 0 },
    radius: 3.9,
    label: 'EAST VOID BRIDGE',
  },
  {
    index: 3,
    position: { x: 31.5, y: 6.8, z: -5.5 },
    normal: { x: -0.5, y: 0.1, z: -0.86 },
    radius: 4.2,
    label: 'EAST PAVILION SLING',
  },
  {
    index: 4,
    position: { x: 16.5, y: 8.6, z: -11.5 },
    normal: { x: -0.85, y: 0, z: -0.5 },
    radius: 4.2,
    label: 'VOID GAP FLYOVER',
  },
  {
    index: 5,
    position: { x: 0, y: 5.5, z: -17.5 },
    normal: { x: -1, y: 0, z: 0 },
    radius: 4.0,
    label: 'NORTH OVERLOOK',
  },
  {
    index: 6,
    position: { x: -20.5, y: 4.4, z: 0 },
    normal: { x: -1, y: 0, z: 0 },
    radius: 3.9,
    label: 'WEST VOID BRIDGE',
  },
  {
    index: 7,
    position: { x: -31.5, y: 6.8, z: 5.5 },
    normal: { x: 0.65, y: 0.15, z: 0.75 },
    radius: 4.2,
    label: 'WEST PAVILION TURN',
  },
  {
    index: 8,
    position: { x: -11.5, y: 11.2, z: 7.5 },
    normal: { x: 0.8, y: 0.2, z: -0.55 },
    radius: 4.4,
    label: 'PAGODA ROOF APEX',
  },
  {
    index: 9,
    position: { x: 0, y: 4.5, z: -8.5 },
    normal: { x: 0, y: -0.25, z: -1 },
    radius: 4.4,
    label: 'GARDEN FINISH SLAM',
  },
];

// ============================================================================
// ARENA REGISTRY
// ============================================================================
export const ARENAS: Record<ArenaId, ArenaDefinition> = {
  'neo-colosseum': {
    id: 'neo-colosseum',
    name: 'NEO-COLOSSEUM',
    subtitle: 'Classic multi-level neon arena with central spin tower & high-ground balconies.',
    tag: 'CLASSIC MULTI-LEVEL',
    accentColor: '#22D3EE',
    secondaryColor: '#F97316',
    fogColor: '#050812',
    theme: 'colosseum',
    voidY: VOID_Y,
    playerSpawn: PLAYER_SPAWN,
    gauntletSpawn: GAUNTLET_SPAWN,
    colliders: ARENA_COLLIDERS,
    enemySpawnPoints: ENEMY_SPAWN_POINTS,
    gauntletRings: GAUNTLET_RINGS,
    isSafeFloorPoint,
  },
  'ilios-well': {
    id: 'ilios-well',
    name: 'ILIOS WELL TRIBUTE',
    subtitle: 'Massive central bottomless death pit ringed by 360° spin-to-win archways & cliff edge.',
    tag: 'CENTRAL DEATH PIT',
    accentColor: '#38BDF8',
    secondaryColor: '#FACC15',
    fogColor: '#040b18',
    theme: 'ilios',
    voidY: VOID_Y,
    playerSpawn: { x: 0, y: 1.25, z: 16.5 },
    gauntletSpawn: { x: 0, y: 1.25, z: 17.5 },
    colliders: ILIOS_COLLIDERS,
    enemySpawnPoints: {
      sniper: [
        { x: 24.5, y: 4.6, z: -3.5 },
        { x: 24.5, y: 4.6, z: 3.5 },
        { x: -24.5, y: 4.6, z: -3.5 },
        { x: -24.5, y: 4.6, z: 3.5 },
        { x: 0, y: 1.2, z: -15.5 },
      ],
      tank: [
        { x: 11.2, y: 1.3, z: -11.2 },
        { x: -11.2, y: 1.3, z: -11.2 },
        { x: 12.2, y: 1.3, z: 2.0 },
        { x: -12.2, y: 1.3, z: 2.0 },
        { x: 0, y: 1.3, z: -11.5 },
      ],
      support: [
        { x: 13.0, y: 1.3, z: -6.5 },
        { x: -13.0, y: 1.3, z: -6.5 },
        { x: 12.0, y: 1.3, z: 11.5 },
        { x: -12.0, y: 1.3, z: 11.5 },
      ],
    },
    gauntletRings: ILIOS_GAUNTLET_RINGS,
    isSafeFloorPoint: isIliosSafeFloorPoint,
  },
  'lijiang-garden': {
    id: 'lijiang-garden',
    name: 'LIJIANG GARDEN BRIDGE',
    subtitle: 'Two narrow exposed void bridges flanking a central pagoda grapple tower for massive bridge boops.',
    tag: 'EXPOSED VOID BRIDGES',
    accentColor: '#FB7185',
    secondaryColor: '#34D399',
    fogColor: '#070914',
    theme: 'lijiang',
    voidY: VOID_Y,
    playerSpawn: { x: 0, y: 1.25, z: 25.0 },
    gauntletSpawn: { x: 0, y: 1.25, z: 26.2 },
    colliders: LIJIANG_COLLIDERS,
    enemySpawnPoints: {
      sniper: [
        { x: 31.0, y: 1.2, z: -2.0 },
        { x: -31.0, y: 1.2, z: -2.0 },
        { x: 31.0, y: 1.2, z: 3.0 },
        { x: -31.0, y: 1.2, z: 3.0 },
        { x: 0, y: 1.2, z: -17.5 },
      ],
      tank: [
        { x: 18.5, y: 1.3, z: 0 },
        { x: -18.5, y: 1.3, z: 0 },
        { x: 7.5, y: 1.3, z: -6.5 },
        { x: -7.5, y: 1.3, z: -6.5 },
        { x: 0, y: 1.3, z: -9.5 },
      ],
      support: [
        { x: 23.0, y: 1.3, z: 0 },
        { x: -23.0, y: 1.3, z: 0 },
        { x: 8.0, y: 1.3, z: 6.5 },
        { x: -8.0, y: 1.3, z: 6.5 },
      ],
    },
    gauntletRings: LIJIANG_GAUNTLET_RINGS,
    isSafeFloorPoint: isLijiangSafeFloorPoint,
  },
};

export const ARENA_LIST: ArenaDefinition[] = [
  ARENAS['neo-colosseum'],
  ARENAS['ilios-well'],
  ARENAS['lijiang-garden'],
];

export function getArenaById(id: ArenaId): ArenaDefinition {
  return ARENAS[id] ?? ARENAS['neo-colosseum'];
}
