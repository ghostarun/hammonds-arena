import {
  ArenaCollider,
  BoxCollider,
  CylinderCollider,
  GrapplePreview,
  InputState,
  PlayerState,
  PowerUpOrb,
  Vec3,
} from './types';
import { PLAYER_SPAWN } from './arena';

// === PHYSICS CONSTANTS ===
export const BALL_RADIUS = 1.05;
export const GRAVITY = 32.0;
export const GROUND_ACCEL = 48.0;
export const MAX_ROLL_SPEED = 16.0;
export const AIR_ACCEL = 19.0;
export const JUMP_SPEED = 12.8;
export const FIREBALL_ENTER_SPEED = 18.5;
export const FIREBALL_EXIT_SPEED = 15.2;
export const MAX_GRAPPLE_RANGE = 36.0;
export const GRAPPLE_TANGENT_ACCEL = 38.0;
export const GRAPPLE_MAX_ORBIT_SPEED = 32.0;
export const GRAPPLE_COOLDOWN_FULL = 3.5;
export const GRAPPLE_COOLDOWN_QUICK = 1.4;
export const PILEDRIVER_WINDUP = 0.24;
export const PILEDRIVER_SLAM_SPEED = 45.0;
export const PILEDRIVER_COOLDOWN = 7.5;
export const PILEDRIVER_MIN_HEIGHT = 2.0;
export const PILEDRIVER_RADIUS = 10.5;
export const SHIELD_COOLDOWN = 11.0;
export const SHIELD_DURATION = 6.0;
export const SHIELD_SCAN_RADIUS = 16.0;
export const SHIELD_BASE = 100;
export const SHIELD_PER_ENEMY = 100;

// === VECTOR HELPERS ===
export function v3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function v3Clone(a: Vec3): Vec3 {
  return { x: a.x, y: a.y, z: a.z };
}

export function v3Add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function v3Sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function v3Scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function v3Dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function v3Cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function v3Len(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function v3LenSq(a: Vec3): number {
  return a.x * a.x + a.y * a.y + a.z * a.z;
}

export function v3Norm(a: Vec3): Vec3 {
  const l = v3Len(a);
  if (l < 1e-6) return { x: 0, y: 0, z: 0 };
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function createInitialPlayer(spawn: Vec3 = PLAYER_SPAWN): PlayerState {
  return {
    pos: v3Clone(spawn),
    vel: v3(0, 0, 0),
    radius: BALL_RADIUS,
    grounded: false,
    groundNormal: v3(0, 1, 0),
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    yaw: 0, // facing -Z (north toward central tower)
    pitch: -0.18,
    hp: 300,
    maxHp: 300,
    fireball: false,
    fireballGrace: 0,
    speed: 0,
    horizontalSpeed: 0,
    grapple: {
      active: false,
      anchor: v3(),
      ropeLength: 0,
      cooldown: 0,
      maxCooldown: GRAPPLE_COOLDOWN_FULL,
      targetColliderId: null,
      latchTime: 0,
    },
    piledriver: {
      phase: 'idle',
      timer: 0,
      cooldown: 0,
      maxCooldown: PILEDRIVER_COOLDOWN,
      canActivate: false,
      aimDir: v3(0, 0, -1),
    },
    shield: {
      amount: 0,
      maxAmount: 0,
      duration: 0,
      maxDuration: SHIELD_DURATION,
      cooldown: 0,
      maxCooldown: SHIELD_COOLDOWN,
      nearbyEnemies: 0,
    },
    rollQuat: [0, 0, 0, 1],
    invulnTimer: 0,
    overdriveTimer: 0,
    lives: 3,
  };
}

/** Computes camera forward vector from yaw & pitch (yaw=0 looks along -Z) */
export function getLookDirection(yaw: number, pitch: number): Vec3 {
  const cosP = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosP,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosP,
  };
}

/** Ray vs AABB intersection; returns hit distance t >= 0 or null */
function raycastBox(
  origin: Vec3,
  dir: Vec3,
  box: BoxCollider,
  maxDist: number,
  minDist = 0.25,
  allowInside = false
): number | null {
  let tMin = 0;
  let tMax = maxDist;

  const axes: ('x' | 'y' | 'z')[] = ['x', 'y', 'z'];
  for (const axis of axes) {
    const o = origin[axis];
    const d = dir[axis];
    const bMin = box.min[axis];
    const bMax = box.max[axis];
    if (Math.abs(d) < 1e-7) {
      if (o < bMin || o > bMax) return null;
    } else {
      let t1 = (bMin - o) / d;
      let t2 = (bMax - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }
  if (allowInside && tMin === 0 && tMax >= 0.01) return 0;
  return tMin >= minDist && tMin <= maxDist ? tMin : null;
}

/** Ray vs sloped ramp convex wedge intersection (prevents false air occlusion above low ramp ends) */
function raycastRamp(
  origin: Vec3,
  dir: Vec3,
  box: BoxCollider,
  maxDist: number,
  minDist = 0.25,
  allowInside = false
): number | null {
  let tMin = 0;
  let tMax = maxDist;

  const axes: ('x' | 'y' | 'z')[] = ['x', 'y', 'z'];
  for (const axis of axes) {
    const o = origin[axis];
    const d = dir[axis];
    const bMin = box.min[axis];
    const bMax = box.max[axis];
    if (Math.abs(d) < 1e-7) {
      if (o < bMin || o > bMax) return null;
    } else {
      let t1 = (bMin - o) / d;
      let t2 = (bMax - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }

  const r = box.ramp!;
  const axisLen = r.axis === 'x' ? box.max.x - box.min.x : box.max.z - box.min.z;
  const rise = r.yHigh - r.yLow;
  const nTop: Vec3 =
    r.axis === 'x'
      ? { x: -r.dir * rise, y: axisLen, z: 0 }
      : { x: 0, y: axisLen, z: -r.dir * rise };
  const p0: Vec3 = {
    x: box.min.x,
    y: r.dir === 1 ? r.yLow : r.yHigh,
    z: box.min.z,
  };
  const dist0 = v3Dot(v3Sub(origin, p0), nTop);
  const denom = v3Dot(dir, nTop);
  if (Math.abs(denom) < 1e-7) {
    if (dist0 > 0) return null;
  } else {
    const tPlane = -dist0 / denom;
    if (denom > 0) {
      tMax = Math.min(tMax, tPlane);
    } else {
      tMin = Math.max(tMin, tPlane);
    }
    if (tMin > tMax) return null;
  }

  if (allowInside && tMin === 0 && tMax >= 0.01) return 0;
  return tMin >= minDist && tMin <= maxDist ? tMin : null;
}

/** Ray vs finite vertical Cylinder intersection; returns hit distance t >= 0 or null */
function raycastCylinder(
  origin: Vec3,
  dir: Vec3,
  cyl: CylinderCollider,
  maxDist: number,
  minDist = 0.25
): number | null {
  const ox = origin.x - cyl.x;
  const oz = origin.z - cyl.z;
  const dx = dir.x;
  const dz = dir.z;

  const a = dx * dx + dz * dz;
  const b = 2 * (ox * dx + oz * dz);
  const c = ox * ox + oz * oz - cyl.radius * cyl.radius;

  let bestT: number | null = null;

  if (a > 1e-7) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      for (const sign of [-1, 1]) {
        const t = (-b + sign * sqrtD) / (2 * a);
        if (t >= minDist && t <= maxDist) {
          const hitY = origin.y + dir.y * t;
          if (hitY >= cyl.yMin && hitY <= cyl.yMax) {
            if (bestT === null || t < bestT) bestT = t;
          }
        }
      }
    }
  }

  // Cap checks (top/bottom disks)
  if (Math.abs(dir.y) > 1e-6) {
    for (const capY of [cyl.yMax, cyl.yMin]) {
      const t = (capY - origin.y) / dir.y;
      if (t >= minDist && t <= maxDist) {
        const hx = origin.x + dir.x * t - cyl.x;
        const hz = origin.z + dir.z * t - cyl.z;
        if (hx * hx + hz * hz <= cyl.radius * cyl.radius) {
          if (bestT === null || t < bestT) bestT = t;
        }
      }
    }
  }

  return bestT;
}

function raycastCollider(
  origin: Vec3,
  dir: Vec3,
  col: ArenaCollider,
  maxDist: number,
  minDist: number,
  allowInside: boolean
): number | null {
  if (col.kind === 'box') {
    return col.ramp
      ? raycastRamp(origin, dir, col, maxDist, minDist, allowInside)
      : raycastBox(origin, dir, col, maxDist, minDist, allowInside);
  }
  return raycastCylinder(origin, dir, col, maxDist, minDist);
}

function isOccludedBySolidFloor(
  ballPos: Vec3,
  targetPoint: Vec3,
  targetColliderId: string | null,
  colliders: ArenaCollider[]
): boolean {
  const toTarget = v3Sub(targetPoint, ballPos);
  const dist = v3Len(toTarget);
  if (dist <= 0.2) return false;
  const dir = v3Scale(toTarget, 1 / dist);
  const maxCheck = dist - 0.12;

  for (const col of colliders) {
    if (col.grappleable || col.id === targetColliderId) continue;
    const hit = raycastCollider(ballPos, dir, col, maxCheck, 0.01, true);
    if (hit !== null) {
      return true;
    }
  }
  return false;
}

function singleGrappleRay(
  origin: Vec3,
  dir: Vec3,
  colliders: ArenaCollider[],
  maxDist: number
): GrapplePreview {
  let bestT = maxDist + 1;
  let bestCol: ArenaCollider | null = null;

  // Test ALL solid colliders (including non-grappleable decks, bridges, and ramps!)
  // so solid stone floors cleanly occlude grapple anchors behind them.
  for (const col of colliders) {
    const t = raycastCollider(
      origin,
      dir,
      col,
      maxDist,
      col.grappleable ? 0.25 : 0.01,
      !col.grappleable
    );
    if (t !== null && t < bestT) {
      bestT = t;
      bestCol = col;
    }
  }

  if (bestCol !== null && bestCol.grappleable && bestT <= maxDist) {
    return {
      valid: true,
      point: v3Add(origin, v3Scale(dir, bestT)),
      distance: bestT,
      colliderId: bestCol.id,
    };
  }
  return { valid: false, point: v3(), distance: maxDist, colliderId: null };
}

/**
 * Raycasts for a grappleable anchor from player/camera view with subtle cone aim-assist
 * so high-speed aerial swings feel razor-sharp, while blocking rays occluded by solid floors.
 */
export function findGrappleTarget(
  origin: Vec3,
  aimDir: Vec3,
  colliders: ArenaCollider[],
  ballPos: Vec3
): GrapplePreview {
  const dir = v3Norm(aimDir);
  const direct = singleGrappleRay(origin, dir, colliders, MAX_GRAPPLE_RANGE + 8);
  if (direct.valid) {
    const distFromBall = v3Len(v3Sub(direct.point, ballPos));
    if (
      distFromBall <= MAX_GRAPPLE_RANGE &&
      distFromBall >= 2.2 &&
      !isOccludedBySolidFloor(ballPos, direct.point, direct.colliderId, colliders)
    ) {
      return { ...direct, distance: distFromBall };
    }
  }

  // Subtle smart-aim cone offsets around center reticle (4° ring)
  const right = v3Norm(v3Cross(dir, { x: 0, y: 1, z: 0 }));
  const up = v3Norm(v3Cross(right, dir));
  const offsets: [number, number][] = [
    [0.065, 0],
    [-0.065, 0],
    [0, 0.065],
    [0, -0.065],
    [0.048, 0.048],
    [-0.048, 0.048],
  ];

  let best: GrapplePreview = { valid: false, point: v3(), distance: MAX_GRAPPLE_RANGE, colliderId: null };
  let bestScore = Infinity;

  for (const [ox, oy] of offsets) {
    const sampleDir = v3Norm(v3Add(v3Add(dir, v3Scale(right, ox)), v3Scale(up, oy)));
    const hit = singleGrappleRay(origin, sampleDir, colliders, MAX_GRAPPLE_RANGE + 8);
    if (hit.valid) {
      const distFromBall = v3Len(v3Sub(hit.point, ballPos));
      if (
        distFromBall <= MAX_GRAPPLE_RANGE &&
        distFromBall >= 2.2 &&
        distFromBall < bestScore &&
        !isOccludedBySolidFloor(ballPos, hit.point, hit.colliderId, colliders)
      ) {
        bestScore = distFromBall;
        best = { ...hit, distance: distFromBall };
      }
    }
  }

  return best;
}

/** Computes approximate vertical height above any solid arena surface below a point */
export function getHeightAboveSurface(pos: Vec3, colliders: ArenaCollider[]): number {
  let highestFloor = -999;
  for (const col of colliders) {
    if (col.kind === 'box') {
      if (
        pos.x >= col.min.x - 0.6 &&
        pos.x <= col.max.x + 0.6 &&
        pos.z >= col.min.z - 0.6 &&
        pos.z <= col.max.z + 0.6
      ) {
        let topY = col.max.y;
        if (col.ramp) {
          const t =
            col.ramp.axis === 'x'
              ? clamp((pos.x - col.min.x) / (col.max.x - col.min.x), 0, 1)
              : clamp((pos.z - col.min.z) / (col.max.z - col.min.z), 0, 1);
          const frac = col.ramp.dir === 1 ? t : 1 - t;
          topY = col.ramp.yLow + frac * (col.ramp.yHigh - col.ramp.yLow);
        }
        if (topY <= pos.y + 0.4 && topY > highestFloor) {
          highestFloor = topY;
        }
      }
    } else {
      const dx = pos.x - col.x;
      const dz = pos.z - col.z;
      if (dx * dx + dz * dz <= (col.radius + 0.5) * (col.radius + 0.5)) {
        if (col.yMax <= pos.y + 0.4 && col.yMax > highestFloor) {
          highestFloor = col.yMax;
        }
      }
    }
  }
  if (highestFloor < -500) {
    // Over the void, allow piledriver if decently high above y=0
    return Math.max(0, pos.y + 4);
  }
  return Math.max(0, pos.y - BALL_RADIUS - highestFloor);
}

/** Resolves sphere collision against all arena colliders; returns contact info */
export function resolveSphereWorldCollisions(
  pos: Vec3,
  vel: Vec3,
  radius: number,
  colliders: ArenaCollider[],
  restitution = 0.14
): { grounded: boolean; groundNormal: Vec3; impactSpeed: number } {
  let grounded = false;
  let groundNormal = v3(0, 1, 0);
  let maxImpact = 0;

  for (let iter = 0; iter < 3; iter++) {
    for (const col of colliders) {
      if (col.kind === 'box') {
        if (col.ramp) {
          // Sloped ramp collision
          if (
            pos.x + radius > col.min.x &&
            pos.x - radius < col.max.x &&
            pos.z + radius > col.min.z &&
            pos.z - radius < col.max.z &&
            pos.y - radius < col.max.y + 0.5 &&
            pos.y + radius > col.min.y
          ) {
            const axisLen =
              col.ramp.axis === 'x' ? col.max.x - col.min.x : col.max.z - col.min.z;
            const rawT =
              col.ramp.axis === 'x'
                ? (pos.x - col.min.x) / axisLen
                : (pos.z - col.min.z) / axisLen;
            const t = clamp(rawT, 0, 1);
            const frac = col.ramp.dir === 1 ? t : 1 - t;
            const surfY = col.ramp.yLow + frac * (col.ramp.yHigh - col.ramp.yLow);

            const rise = col.ramp.yHigh - col.ramp.yLow;
            const slopeNormal =
              col.ramp.axis === 'x'
                ? v3Norm({ x: -col.ramp.dir * rise, y: axisLen, z: 0 })
                : v3Norm({ x: 0, y: axisLen, z: -col.ramp.dir * rise });

            const distAbovePlane = (pos.y - surfY) * slopeNormal.y;
            if (distAbovePlane < radius && pos.y > surfY - 1.2) {
              const pen = radius - distAbovePlane;
              pos.x += slopeNormal.x * pen;
              pos.y += slopeNormal.y * pen;
              pos.z += slopeNormal.z * pen;

              const vn = v3Dot(vel, slopeNormal);
              if (vn < 0) {
                maxImpact = Math.max(maxImpact, -vn);
                vel.x -= slopeNormal.x * vn;
                vel.y -= slopeNormal.y * vn;
                vel.z -= slopeNormal.z * vn;
              }
              grounded = true;
              groundNormal = slopeNormal;
            }
          }
          continue;
        }

        // Standard AABB collision
        const cx = clamp(pos.x, col.min.x, col.max.x);
        const cy = clamp(pos.y, col.min.y, col.max.y);
        const cz = clamp(pos.z, col.min.z, col.max.z);
        const dx = pos.x - cx;
        const dy = pos.y - cy;
        const dz = pos.z - cz;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq < radius * radius) {
          let nx = 0;
          let ny = 1;
          let nz = 0;
          let pen = 0;

          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            nx = dx / dist;
            ny = dy / dist;
            nz = dz / dist;
            pen = radius - dist;
          } else {
            // Sphere center inside box — push out nearest face
            const dMinX = Math.abs(pos.x - col.min.x);
            const dMaxX = Math.abs(col.max.x - pos.x);
            const dMinY = Math.abs(pos.y - col.min.y);
            const dMaxY = Math.abs(col.max.y - pos.y);
            const dMinZ = Math.abs(pos.z - col.min.z);
            const dMaxZ = Math.abs(col.max.z - pos.z);
            const m = Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
            if (m === dMaxY) {
              ny = 1;
              pen = radius + dMaxY;
            } else if (m === dMinY) {
              ny = -1;
              pen = radius + dMinY;
            } else if (m === dMaxX) {
              nx = 1;
              pen = radius + dMaxX;
            } else if (m === dMinX) {
              nx = -1;
              pen = radius + dMinX;
            } else if (m === dMaxZ) {
              nz = 1;
              pen = radius + dMaxZ;
            } else {
              nz = -1;
              pen = radius + dMinZ;
            }
          }

          pos.x += nx * pen;
          pos.y += ny * pen;
          pos.z += nz * pen;

          const vn = vel.x * nx + vel.y * ny + vel.z * nz;
          if (vn < 0) {
            maxImpact = Math.max(maxImpact, -vn);
            const bounce = ny > 0.65 ? 0 : restitution;
            vel.x -= (1 + bounce) * vn * nx;
            vel.y -= (1 + bounce) * vn * ny;
            vel.z -= (1 + bounce) * vn * nz;
          }

          if (ny > 0.65) {
            grounded = true;
            groundNormal = { x: nx, y: ny, z: nz };
          }
        }
      } else {
        // Cylinder collision
        if (pos.y + radius < col.yMin || pos.y - radius > col.yMax) continue;

        const dx = pos.x - col.x;
        const dz = pos.z - col.z;
        const horizDist = Math.hypot(dx, dz);

        // Standing on top cap of cylinder
        if (
          horizDist <= col.radius + radius * 0.45 &&
          pos.y >= col.yMax - 0.35 &&
          pos.y - radius < col.yMax
        ) {
          const pen = col.yMax + radius - pos.y;
          pos.y += pen;
          if (vel.y < 0) {
            maxImpact = Math.max(maxImpact, -vel.y);
            vel.y = 0;
          }
          grounded = true;
          groundNormal = v3(0, 1, 0);
          continue;
        }

        // Side collision
        if (pos.y > col.yMin - radius * 0.5 && pos.y < col.yMax + radius * 0.25) {
          const minDist = col.radius + radius;
          if (horizDist < minDist) {
            const nx = horizDist > 1e-5 ? dx / horizDist : 1;
            const nz = horizDist > 1e-5 ? dz / horizDist : 0;
            const pen = minDist - horizDist;
            pos.x += nx * pen;
            pos.z += nz * pen;

            const vn = vel.x * nx + vel.z * nz;
            if (vn < 0) {
              maxImpact = Math.max(maxImpact, -vn);
              vel.x -= (1 + restitution) * vn * nx;
              vel.z -= (1 + restitution) * vn * nz;
            }
          }
        }
      }
    }
  }

  return { grounded, groundNormal, impactSpeed: maxImpact };
}

/** Multiplies unit quaternion q by small incremental axis-angle rotation for visual ball roll */
function applyRollQuaternion(
  q: [number, number, number, number],
  axis: Vec3,
  angle: number
): [number, number, number, number] {
  if (Math.abs(angle) < 1e-6) return q;
  const half = angle * 0.5;
  const s = Math.sin(half);
  const c = Math.cos(half);
  const rx = axis.x * s;
  const ry = axis.y * s;
  const rz = axis.z * s;
  const rw = c;

  // r * q
  const [qx, qy, qz, qw] = q;
  const nx = rw * qx + rx * qw + ry * qz - rz * qy;
  const ny = rw * qy - rx * qz + ry * qw + rz * qx;
  const nz = rw * qz + rx * qy - ry * qx + rz * qw;
  const nw = rw * qw - rx * qx - ry * qy - rz * qz;
  const len = Math.hypot(nx, ny, nz, nw) || 1;
  return [nx / len, ny / len, nz / len, nw / len];
}

export interface PhysicsStepOptions {
  zeroGrappleCooldown?: boolean;
}

export interface PhysicsStepEvents {
  grappleLatched: boolean;
  grappleReleased: boolean;
  fireballIgnited: boolean;
  jumped: boolean;
  piledriverStarted: boolean;
  piledriverSlammed: boolean;
  piledriverImpactPos: Vec3 | null;
  shieldActivated: boolean;
  shieldGain: number;
  landedHard: boolean;
}

/**
 * Predicts a dotted 3D parabolic trajectory arc for the Sandbox Trajectory Predictor.
 * When tethered, previews the exact release slingshot arc so rollouts can be aimed with precision!
 */
export function predictBallisticArc(
  player: PlayerState,
  colliders: ArenaCollider[],
  steps = 22,
  stepDt = 0.065
): { points: Vec3[]; landingPoint: Vec3 | null } {
  const pos = v3Clone(player.pos);
  const vel = v3Clone(player.vel);

  // If currently swinging, preview exact slingshot release velocity
  if (player.grapple.active && !player.grounded && player.speed > 14) {
    vel.x *= 1.06;
    vel.z *= 1.06;
    if (vel.y > 0) vel.y = Math.min(vel.y * 1.08 + 1.5, 22);
  }

  const points: Vec3[] = [];
  let landingPoint: Vec3 | null = null;

  for (let i = 0; i < steps; i++) {
    vel.y -= GRAVITY * stepDt;
    const airDrag = Math.max(0, 1 - 0.14 * stepDt);
    vel.x *= airDrag;
    vel.z *= airDrag;

    pos.x += vel.x * stepDt;
    pos.y += vel.y * stepDt;
    pos.z += vel.z * stepDt;

    const col = resolveSphereWorldCollisions(pos, vel, player.radius, colliders, 0.1);
    points.push(v3Clone(pos));

    if (col.grounded) {
      landingPoint = { x: pos.x, y: pos.y - player.radius + 0.06, z: pos.z };
      break;
    }
    if (pos.y < -18) break;
  }

  return { points, landingPoint };
}

/**
 * Advances the Wrecking-Ball player physics by dt seconds.
 * Pure & deterministic — decoupled from rendering for rock-solid testing and 120Hz smoothness.
 */
export function stepPlayerPhysics(
  player: PlayerState,
  input: InputState,
  colliders: ArenaCollider[],
  cameraOrigin: Vec3,
  nearbyEnemiesCount: number,
  dt: number,
  options: PhysicsStepOptions = {}
): { events: PhysicsStepEvents; grapplePreview: GrapplePreview } {
  const events: PhysicsStepEvents = {
    grappleLatched: false,
    grappleReleased: false,
    fireballIgnited: false,
    jumped: false,
    piledriverStarted: false,
    piledriverSlammed: false,
    piledriverImpactPos: null,
    shieldActivated: false,
    shieldGain: 0,
    landedHard: false,
  };

  // Cooldowns & timers
  if (options.zeroGrappleCooldown) {
    player.grapple.cooldown = 0;
  } else {
    player.grapple.cooldown = Math.max(0, player.grapple.cooldown - dt);
  }
  player.piledriver.cooldown = Math.max(0, player.piledriver.cooldown - dt);
  player.shield.cooldown = Math.max(0, player.shield.cooldown - dt);
  player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  player.overdriveTimer = Math.max(0, (player.overdriveTimer ?? 0) - dt);
  player.shield.nearbyEnemies = nearbyEnemiesCount;
  const overdriveActive = player.overdriveTimer > 0;
  const speedBoost = overdriveActive ? 1.32 : 1.0;
  const accelBoost = overdriveActive ? 1.35 : 1.0;

  if (player.shield.duration > 0) {
    player.shield.duration = Math.max(0, player.shield.duration - dt);
    if (player.shield.duration <= 0) {
      player.shield.amount = 0;
      player.shield.maxAmount = 0;
    }
  }

  // Adaptive Shield activation (Shift)
  if (input.shieldPressed && player.shield.cooldown <= 0) {
    const gain = SHIELD_BASE + nearbyEnemiesCount * SHIELD_PER_ENEMY;
    player.shield.amount = gain;
    player.shield.maxAmount = gain;
    player.shield.duration = SHIELD_DURATION;
    player.shield.cooldown = SHIELD_COOLDOWN;
    events.shieldActivated = true;
    events.shieldGain = gain;
  }

  // Jump buffer & coyote time
  if (input.jumpPressed) {
    player.jumpBufferTimer = 0.14;
  } else {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  }

  if (player.grounded) {
    player.coyoteTimer = 0.12;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  // Aim direction & live grapple reticle raycast
  const lookDir = getLookDirection(player.yaw, player.pitch);
  const grapplePreview = findGrappleTarget(cameraOrigin, lookDir, colliders, player.pos);

  // Grapple latch / release handling
  if (
    input.grapplePressed &&
    !player.grapple.active &&
    player.grapple.cooldown <= 0 &&
    player.piledriver.phase === 'idle' &&
    grapplePreview.valid
  ) {
    player.grapple.active = true;
    player.grapple.anchor = v3Clone(grapplePreview.point);
    player.grapple.ropeLength = clamp(grapplePreview.distance, 3.2, MAX_GRAPPLE_RANGE);
    player.grapple.targetColliderId = grapplePreview.colliderId;
    player.grapple.latchTime = 0;
    events.grappleLatched = true;
  }

  if (player.grapple.active && (!input.grappleHeld || input.grappleReleased)) {
    player.grapple.active = false;
    player.grapple.targetColliderId = null;
    if (options.zeroGrappleCooldown) {
      player.grapple.maxCooldown = 0;
      player.grapple.cooldown = 0;
    } else {
      // Shorter cooldown if released quickly without reaching fireball
      const usedFull = player.fireball || player.grapple.latchTime > 1.25;
      player.grapple.maxCooldown = usedFull ? GRAPPLE_COOLDOWN_FULL : GRAPPLE_COOLDOWN_QUICK;
      player.grapple.cooldown = player.grapple.maxCooldown;
    }
    events.grappleReleased = true;

    // Tiny satisfying slingshot snap when releasing airborne at speed
    if (!player.grounded && player.speed > 14) {
      player.vel.x *= 1.06;
      player.vel.z *= 1.06;
      if (player.vel.y > 0) player.vel.y = Math.min(player.vel.y * 1.08 + 1.5, 22);
    }
  }

  // Check Piledriver eligibility
  const heightAbove = getHeightAboveSurface(player.pos, colliders);
  player.piledriver.canActivate =
    !player.grounded &&
    heightAbove >= PILEDRIVER_MIN_HEIGHT &&
    player.piledriver.cooldown <= 0 &&
    player.piledriver.phase === 'idle';

  // Trigger Piledriver (Ctrl or Q when airborne)
  if (input.piledriverPressed && player.piledriver.canActivate) {
    // Release grapple automatically if swinging into piledriver
    if (player.grapple.active) {
      player.grapple.active = false;
      player.grapple.cooldown = options.zeroGrappleCooldown ? 0 : GRAPPLE_COOLDOWN_QUICK;
      events.grappleReleased = true;
    }
    player.piledriver.phase = 'windup';
    player.piledriver.timer = PILEDRIVER_WINDUP;
    const flatLook = v3Norm({ x: lookDir.x, y: 0, z: lookDir.z });
    player.piledriver.aimDir = flatLook;
    // Dramatic brief hover & slight forward lunge
    player.vel.x = player.vel.x * 0.35 + flatLook.x * 7.5;
    player.vel.z = player.vel.z * 0.35 + flatLook.z * 7.5;
    player.vel.y = 3.2;
    events.piledriverStarted = true;
  }

  // Directional WASD wish vector in world XZ plane
  const fwdX = -Math.sin(player.yaw);
  const fwdZ = -Math.cos(player.yaw);
  const rightX = Math.cos(player.yaw);
  const rightZ = -Math.sin(player.yaw);

  let wishX = 0;
  let wishZ = 0;
  if (input.forward) {
    wishX += fwdX;
    wishZ += fwdZ;
  }
  if (input.backward) {
    wishX -= fwdX;
    wishZ -= fwdZ;
  }
  if (input.right) {
    wishX += rightX;
    wishZ += rightZ;
  }
  if (input.left) {
    wishX -= rightX;
    wishZ -= rightZ;
  }
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1e-5) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  // === MOVEMENT BRANCHES ===
  if (player.piledriver.phase === 'windup') {
    player.piledriver.timer -= dt;
    // Light gravity hover during windup
    player.vel.y -= GRAVITY * 0.25 * dt;
    if (player.piledriver.timer <= 0) {
      player.piledriver.phase = 'slam';
      player.vel.x *= 0.25;
      player.vel.z *= 0.25;
      player.vel.y = -PILEDRIVER_SLAM_SPEED;
    }
  } else if (player.piledriver.phase === 'slam') {
    player.vel.y = -PILEDRIVER_SLAM_SPEED;
  } else {
    // Normal / Grapple movement
    if (player.grapple.active) {
      player.grapple.latchTime += dt;
      // Optional slight reel-in while holding Space for aerial arcs
      if (input.jump && player.grapple.ropeLength > 4.2) {
        player.grapple.ropeLength = Math.max(4.2, player.grapple.ropeLength - 5.2 * dt);
      }

      const toBall = v3Sub(player.pos, player.grapple.anchor);
      const dist = v3Len(toBall);
      const radial = dist > 1e-4 ? v3Scale(toBall, 1 / dist) : v3(0, -1, 0);

      // Apply gravity (slightly reduced during high-speed swings for juicy horizontal orbits)
      player.vel.y -= GRAVITY * 0.88 * dt;

      // Project WASD input onto tangent plane perpendicular to tether for effortless spin-to-win!
      if (wishLen > 1e-5) {
        const wish3 = { x: wishX, y: 0, z: wishZ };
        const dotR = v3Dot(wish3, radial);
        let tangent = v3Sub(wish3, v3Scale(radial, dotR));
        const tLen = v3Len(tangent);
        if (tLen > 0.05) {
          tangent = v3Scale(tangent, 1 / tLen);
          // Boost smoothly up to GRAPPLE_MAX_ORBIT_SPEED (amplified by Overdrive!)
          const currentAlong = v3Dot(player.vel, tangent);
          if (currentAlong < GRAPPLE_MAX_ORBIT_SPEED * (overdriveActive ? 1.2 : 1.0)) {
            const accel = GRAPPLE_TANGENT_ACCEL * accelBoost * dt;
            player.vel.x += tangent.x * accel;
            player.vel.y += tangent.y * accel * 0.45;
            player.vel.z += tangent.z * accel;
          }
        }
      } else {
        // Gentle automatic orbital assist if already swinging fast so rope stays taut
        const horizVel = Math.hypot(player.vel.x, player.vel.z);
        if (horizVel > 6 && horizVel < 24) {
          player.vel.x += (player.vel.x / horizVel) * 8.5 * dt;
          player.vel.z += (player.vel.z / horizVel) * 8.5 * dt;
        }
      }

      // Slight vertical tug toward anchor if anchor is above ball and player holds forward
      if (player.grapple.anchor.y > player.pos.y + 1.5 && wishLen > 0.1) {
        const pullDir = v3Scale(radial, -1);
        player.vel.x += pullDir.x * 7.5 * dt;
        player.vel.y += pullDir.y * 9.5 * dt;
        player.vel.z += pullDir.z * 7.5 * dt;
      }

      // Allow jumping out of ground while tethered to launch into aerial swing
      if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
        player.vel.y = JUMP_SPEED * 1.05;
        player.grounded = false;
        player.coyoteTimer = 0;
        player.jumpBufferTimer = 0;
        events.jumped = true;
      }
    } else {
      // Standard rolling + air physics
      player.vel.y -= GRAVITY * dt;

      if (player.grounded) {
        const hSpeed = Math.hypot(player.vel.x, player.vel.z);
        const effMaxRoll = MAX_ROLL_SPEED * speedBoost;
        if (wishLen > 1e-5) {
          // Responsive directional acceleration without robbing excess Fireball momentum
          const desiredDot = player.vel.x * wishX + player.vel.z * wishZ;
          if (desiredDot < effMaxRoll) {
            const add = Math.min(GROUND_ACCEL * accelBoost * dt, effMaxRoll - desiredDot);
            player.vel.x += wishX * add;
            player.vel.z += wishZ * add;
          }
          // Smooth steering when turning at high speed
          if (hSpeed > 2) {
            const steerRate = player.fireball ? 2.4 : 5.2;
            const targetVx = wishX * hSpeed;
            const targetVz = wishZ * hSpeed;
            const blend = Math.min(1, steerRate * dt);
            player.vel.x += (targetVx - player.vel.x) * blend;
            player.vel.z += (targetVz - player.vel.z) * blend;
          }
        } else {
          // Coasting friction (low in fireball so slingshots glide!)
          const drag = player.fireball ? 0.65 : 3.2;
          const factor = Math.max(0, 1 - drag * dt);
          player.vel.x *= factor;
          player.vel.z *= factor;
        }

        // Gentle cap decay if above normal max roll speed without grapple
        const newHSpeed = Math.hypot(player.vel.x, player.vel.z);
        if (newHSpeed > effMaxRoll) {
          const decay = player.fireball ? 2.1 : 5.0;
          const reduced = Math.max(effMaxRoll, newHSpeed - decay * dt);
          const scale = reduced / newHSpeed;
          player.vel.x *= scale;
          player.vel.z *= scale;
        }
      } else {
        // Air steering
        if (wishLen > 1e-5) {
          const desiredDot = player.vel.x * wishX + player.vel.z * wishZ;
          if (desiredDot < MAX_ROLL_SPEED * 1.1 * speedBoost) {
            player.vel.x += wishX * AIR_ACCEL * accelBoost * dt;
            player.vel.z += wishZ * AIR_ACCEL * accelBoost * dt;
          }
        }
        // Minimal air drag
        const airDrag = Math.max(0, 1 - 0.14 * dt);
        player.vel.x *= airDrag;
        player.vel.z *= airDrag;
      }

      // Jump with coyote time & buffer
      if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
        player.vel.y = JUMP_SPEED;
        player.grounded = false;
        player.coyoteTimer = 0;
        player.jumpBufferTimer = 0;
        events.jumped = true;
      }
    }
  }

  // Integrate position
  player.pos.x += player.vel.x * dt;
  player.pos.y += player.vel.y * dt;
  player.pos.z += player.vel.z * dt;

  // Enforce Grapple Pendulum / Circular-Orbit Constraint
  if (player.grapple.active) {
    const offset = v3Sub(player.pos, player.grapple.anchor);
    const dist = v3Len(offset);
    if (dist > player.grapple.ropeLength && dist > 1e-5) {
      const radial = v3Scale(offset, 1 / dist);
      // Pull sphere back onto tether arc
      player.pos.x = player.grapple.anchor.x + radial.x * player.grapple.ropeLength;
      player.pos.y = player.grapple.anchor.y + radial.y * player.grapple.ropeLength;
      player.pos.z = player.grapple.anchor.z + radial.z * player.grapple.ropeLength;

      // Remove outward radial velocity component -> pure swing!
      const vRadial = v3Dot(player.vel, radial);
      if (vRadial > 0) {
        player.vel.x -= radial.x * vRadial;
        player.vel.y -= radial.y * vRadial;
        player.vel.z -= radial.z * vRadial;
      }
    }
  }

  // Resolve World Collisions
  const wasGrounded = player.grounded;
  const colRes = resolveSphereWorldCollisions(player.pos, player.vel, player.radius, colliders);
  player.grounded = colRes.grounded;
  player.groundNormal = colRes.groundNormal;

  if (!wasGrounded && player.grounded && colRes.impactSpeed > 15 && player.piledriver.phase === 'idle') {
    events.landedHard = true;
  }

  // Complete Piledriver Slam on landing!
  if (player.piledriver.phase === 'slam' && player.grounded) {
    player.piledriver.phase = 'idle';
    player.piledriver.cooldown = options.zeroGrappleCooldown ? 1.2 : PILEDRIVER_COOLDOWN;
    player.vel.y = 0;
    events.piledriverSlammed = true;
    events.piledriverImpactPos = v3Clone(player.pos);
  }

  // Update speed & Fireball State (with hysteresis & grace window)
  const hSpeed = Math.hypot(player.vel.x, player.vel.z);
  const fullSpeed = v3Len(player.vel);
  player.horizontalSpeed = hSpeed;
  player.speed = fullSpeed;

  const wasFireball = player.fireball;
  // Don't trigger fireball from pure vertical falling/piledriver — require horizontal or grapple speed
  const fireballMetric = player.grapple.active ? fullSpeed : hSpeed;

  if (player.piledriver.phase !== 'idle') {
    player.fireball = false;
    player.fireballGrace = 0;
  } else if (fireballMetric >= FIREBALL_ENTER_SPEED) {
    player.fireball = true;
    player.fireballGrace = 0.22;
    if (!wasFireball) events.fireballIgnited = true;
  } else if (player.fireball) {
    if (fireballMetric >= FIREBALL_EXIT_SPEED) {
      player.fireballGrace = 0.22;
    } else {
      player.fireballGrace -= dt;
      if (player.fireballGrace <= 0) {
        player.fireball = false;
      }
    }
  }

  // Update visual ball rolling quaternion
  if (player.piledriver.phase === 'windup' || player.piledriver.phase === 'slam') {
    // High-RPM spin during piledriver!
    player.rollQuat = applyRollQuaternion(player.rollQuat, { x: 1, y: 0.4, z: 0 }, 24 * dt);
  } else if (hSpeed > 0.15) {
    const rollAxis = v3Norm({ x: player.vel.z, y: 0, z: -player.vel.x });
    const angularSpeed = hSpeed / player.radius;
    player.rollQuat = applyRollQuaternion(player.rollQuat, rollAxis, angularSpeed * dt);
  }

  return { events, grapplePreview };
}

export interface PowerUpCollectResult {
  collected: boolean;
  label: string;
  color: string;
}

/**
 * Checks proximity & applies collectible 3D Arena Power-Up Orb effects:
 * - mega-shield: +350 Adaptive Shield (9s) & +60 Hull repair
 * - overdrive: 8s Overdrive Speed boost (+32% max roll, +35% accel, instant velocity surge)
 * - grapple-reset: Instant Grapple & Piledriver cooldown reset + Shield CD reduction
 */
export function collectPowerUpOrb(player: PlayerState, orb: PowerUpOrb): PowerUpCollectResult {
  if (orb.collected) {
    return { collected: false, label: '', color: '#22D3EE' };
  }
  const dist = v3Len(v3Sub(player.pos, orb.pos));
  if (dist > player.radius + orb.radius + 0.55) {
    return { collected: false, label: '', color: '#22D3EE' };
  }

  orb.collected = true;

  if (orb.type === 'mega-shield') {
    const nextAmount = Math.min(550, player.shield.amount + 350);
    player.shield.amount = nextAmount;
    player.shield.maxAmount = Math.max(player.shield.maxAmount, nextAmount);
    player.shield.duration = Math.max(player.shield.duration, 9.0);
    player.hp = Math.min(player.maxHp, player.hp + 60);
    return {
      collected: true,
      label: 'MEGA SHIELD +350 & HULL REPAIR!',
      color: '#34D399',
    };
  }

  if (orb.type === 'overdrive') {
    player.overdriveTimer = Math.max(player.overdriveTimer, 8.0);
    const hSpeed = Math.hypot(player.vel.x, player.vel.z);
    if (hSpeed >= 4.0) {
      const surge = (hSpeed + 7.5) / hSpeed;
      player.vel.x *= surge;
      player.vel.z *= surge;
    } else {
      // At low / drifting speed, surge forward along camera yaw rather than multiplying lateral drift
      const fwdX = -Math.sin(player.yaw);
      const fwdZ = -Math.cos(player.yaw);
      player.vel.x += fwdX * 10;
      player.vel.z += fwdZ * 10;
    }
    return {
      collected: true,
      label: 'OVERDRIVE SPEED — 8.0s TURBO!',
      color: '#FACC15',
    };
  }

  // grapple-reset
  player.grapple.cooldown = 0;
  player.piledriver.cooldown = 0;
  player.shield.cooldown = Math.max(0, player.shield.cooldown - 4.0);
  return {
    collected: true,
    label: 'INSTANT GRAPPLE & SLAM RESET!',
    color: '#22D3EE',
  };
}
