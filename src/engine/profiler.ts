import {
  FIELD_HALF_IN,
  GRAVITY_MPS2,
  MATCH_AUTON_LIMIT_SEC,
  METERS_TO_INCHES,
  SKILLS_AUTON_LIMIT_SEC,
  computeDrivetrainMetrics,
} from './drivetrain.ts';
import { lerpAngleDeg, samplePathArcLength } from './spline.ts';
import type {
  DrivetrainConfig,
  TrajectoryResult,
  TrajectorySample,
  Waypoint,
} from './types.ts';

const GRAVITY_IN_S2 = GRAVITY_MPS2 * METERS_TO_INCHES;

/**
 * Checks whether any corner of the rotated robot footprint exceeds the
 * 144×144 in VEX field perimeter walls (|x| > 72 or |y| > 72).
 */
export function checkWallCollision(
  x: number,
  y: number,
  headingDeg: number,
  robotLengthIn: number,
  robotWidthIn: number,
  wallHalfIn = FIELD_HALF_IN,
): boolean {
  const rad = (headingDeg * Math.PI) / 180;
  // Front unit vector (0° = +Y North, 90° = +X East)
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  // Right unit vector (90° CW from front)
  const rx = Math.cos(rad);
  const ry = -Math.sin(rad);

  const halfL = robotLengthIn / 2;
  const halfW = robotWidthIn / 2;
  const eps = 1e-4;

  const signs: readonly [number, number][] = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  for (const [sf, sr] of signs) {
    const cx = x + sf * halfL * fx + sr * halfW * rx;
    const cy = y + sf * halfL * fy + sr * halfW * ry;
    if (Math.abs(cx) > wallHalfIn + eps || Math.abs(cy) > wallHalfIn + eps) {
      return true;
    }
  }
  return false;
}

/**
 * Generates a 3-pass kinematic and curvature-constrained trajectory:
 * 1. Curvature / outer-wheel saturation / centripetal traction / segment speed cap
 * 2. Forward acceleration pass (v² = v₀² + 2·a·ds)
 * 3. Backward deceleration pass (v² = v₁² + 2·a·ds)
 */
export function generateTrajectory(
  waypoints: Waypoint[],
  drivetrain: DrivetrainConfig,
  sampleStepIn = 0.5,
): TrajectoryResult {
  const metrics = computeDrivetrainMetrics(drivetrain);
  const sampled = samplePathArcLength(waypoints, sampleStepIn);
  const arcSamples = sampled.samples;
  const n = arcSamples.length;

  if (n === 0) {
    return {
      samples: [],
      waypointTimes: [],
      totalTimeSec: 0,
      totalLengthIn: 0,
      peakSpeedInPerSec: 0,
      maxCurvature: 0,
      collisionCount: 0,
      firstCollisionTimeSec: null,
      withinMatchAuton: true,
      withinSkillsAuton: true,
      drivetrainMetrics: metrics,
    };
  }

  if (n === 1) {
    const s0 = arcSamples[0];
    const hit = checkWallCollision(
      s0.x,
      s0.y,
      s0.headingDeg,
      drivetrain.robotLengthIn,
      drivetrain.robotWidthIn,
    );
    return {
      samples: [
        {
          s: 0,
          t: 0,
          x: s0.x,
          y: s0.y,
          headingDeg: s0.headingDeg,
          curvature: 0,
          linearVelocity: 0,
          speed: 0,
          leftWheelVel: 0,
          rightWheelVel: 0,
          acceleration: 0,
          centripetalG: 0,
          segmentIndex: 0,
          reverse: s0.reverse,
          wallCollision: hit,
        },
      ],
      waypointTimes: [0],
      totalTimeSec: 0,
      totalLengthIn: 0,
      peakSpeedInPerSec: 0,
      maxCurvature: 0,
      collisionCount: hit ? 1 : 0,
      firstCollisionTimeSec: hit ? 0 : null,
      withinMatchAuton: true,
      withinSkillsAuton: true,
      drivetrainMetrics: metrics,
    };
  }

  const vMax = Math.max(1, metrics.realisticSpeedInPerSec);
  const aMax = Math.max(5, metrics.maxLinearAccelInPerSec2);
  const aLatMax = Math.max(5, metrics.maxCentripetalAccelInPerSec2);
  const halfTrack = Math.max(0.5, drivetrain.trackWidthIn / 2);

  // Pass 1: pointwise maximum permissible speed
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = arcSamples[i];
    const absK = Math.abs(p.curvature);
    const vSeg = vMax * (p.maxSpeedPct / 100);
    // Differential drive saturation: outer wheel v*(1 + (W/2)|κ|) <= vMax
    const vKin = vMax / (1 + halfTrack * absK);
    // Lateral centripetal traction limit: v²·|κ| <= μ·g
    const vLat = absK > 1e-5 ? Math.sqrt(aLatMax / absK) : Number.POSITIVE_INFINITY;
    v[i] = Math.min(vSeg, vKin, vLat);
  }

  // Force complete stops at endpoints, stopHere waypoints, and direction reversals
  v[0] = 0;
  v[n - 1] = 0;
  for (let wi = 1; wi < waypoints.length - 1; wi++) {
    const wp = waypoints[wi];
    const nextWp = waypoints[wi + 1];
    const reversesHere = wp.reverse !== nextWp.reverse;
    if (wp.stopHere || reversesHere) {
      const idx = sampled.waypointSampleIndices[wi];
      if (idx !== undefined && idx >= 0 && idx < n) {
        v[idx] = 0;
      }
    }
  }

  // Pass 2: Forward acceleration constraint
  for (let i = 1; i < n; i++) {
    const ds = Math.max(0, arcSamples[i].s - arcSamples[i - 1].s);
    const vReachable = Math.sqrt(v[i - 1] * v[i - 1] + 2 * aMax * ds);
    if (vReachable < v[i]) {
      v[i] = vReachable;
    }
  }

  // Pass 3: Backward deceleration constraint
  for (let i = n - 2; i >= 0; i--) {
    const ds = Math.max(0, arcSamples[i + 1].s - arcSamples[i].s);
    const vReachable = Math.sqrt(v[i + 1] * v[i + 1] + 2 * aMax * ds);
    if (vReachable < v[i]) {
      v[i] = vReachable;
    }
  }

  // Integrate timestamps, accelerations, wheel velocities, and wall collisions
  const samples: TrajectorySample[] = [];
  let t = 0;
  let peakSpeed = 0;
  let maxCurvature = 0;
  let collisionCount = 0;
  let firstCollisionTimeSec: number | null = null;

  for (let i = 0; i < n; i++) {
    const p = arcSamples[i];
    const speed = v[i];
    let accel = 0;

    if (i > 0) {
      const ds = Math.max(0, p.s - arcSamples[i - 1].s);
      const vPrev = v[i - 1];
      if (ds > 1e-9) {
        const vSum = speed + vPrev;
        const dt = vSum < 1e-5 ? Math.sqrt((2 * ds) / aMax) : (2 * ds) / vSum;
        t += dt;
        accel = (speed * speed - vPrev * vPrev) / (2 * ds);
      }
    }

    const linearVelocity = p.reverse ? -speed : speed;
    // Angular velocity ω = v_travel * κ_travel (CCW positive in standard math plane)
    const omega = speed * p.curvature;
    const leftWheelVel = linearVelocity - omega * halfTrack;
    const rightWheelVel = linearVelocity + omega * halfTrack;
    const centripetalG = (speed * speed * Math.abs(p.curvature)) / GRAVITY_IN_S2;

    const hit = checkWallCollision(
      p.x,
      p.y,
      p.headingDeg,
      drivetrain.robotLengthIn,
      drivetrain.robotWidthIn,
    );
    if (hit) {
      collisionCount++;
      if (firstCollisionTimeSec === null) {
        firstCollisionTimeSec = t;
      }
    }

    if (speed > peakSpeed) peakSpeed = speed;
    if (Math.abs(p.curvature) > maxCurvature) maxCurvature = Math.abs(p.curvature);

    samples.push({
      s: p.s,
      t,
      x: p.x,
      y: p.y,
      headingDeg: p.headingDeg,
      curvature: p.curvature,
      linearVelocity,
      speed,
      leftWheelVel,
      rightWheelVel,
      acceleration: accel,
      centripetalG,
      segmentIndex: p.segmentIndex,
      reverse: p.reverse,
      wallCollision: hit,
    });
  }

  const waypointTimes = sampled.waypointSampleIndices.map((idx) =>
    samples[Math.min(Math.max(0, idx), samples.length - 1)]?.t ?? 0,
  );

  return {
    samples,
    waypointTimes,
    totalTimeSec: t,
    totalLengthIn: sampled.totalLengthIn,
    peakSpeedInPerSec: peakSpeed,
    maxCurvature,
    collisionCount,
    firstCollisionTimeSec,
    withinMatchAuton: t <= MATCH_AUTON_LIMIT_SEC,
    withinSkillsAuton: t <= SKILLS_AUTON_LIMIT_SEC,
    drivetrainMetrics: metrics,
  };
}

/**
 * Binary-searches and linearly interpolates a trajectory at arbitrary timestamp `timeSec`
 * (using shortest-angle interpolation for chassis heading).
 */
export function sampleAtTime(
  trajectory: TrajectoryResult,
  timeSec: number,
): TrajectorySample {
  const { samples } = trajectory;
  if (samples.length === 0) {
    return {
      s: 0,
      t: 0,
      x: 0,
      y: 0,
      headingDeg: 0,
      curvature: 0,
      linearVelocity: 0,
      speed: 0,
      leftWheelVel: 0,
      rightWheelVel: 0,
      acceleration: 0,
      centripetalG: 0,
      segmentIndex: 0,
      reverse: false,
      wallCollision: false,
    };
  }
  if (timeSec <= samples[0].t || samples.length === 1) {
    return samples[0];
  }
  const last = samples[samples.length - 1];
  if (timeSec >= last.t) {
    return last;
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= timeSec) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = b.t - a.t;
  const f = span > 1e-9 ? (timeSec - a.t) / span : 0;

  return {
    s: a.s + (b.s - a.s) * f,
    t: timeSec,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    headingDeg: lerpAngleDeg(a.headingDeg, b.headingDeg, f),
    curvature: a.curvature + (b.curvature - a.curvature) * f,
    linearVelocity: a.linearVelocity + (b.linearVelocity - a.linearVelocity) * f,
    speed: a.speed + (b.speed - a.speed) * f,
    leftWheelVel: a.leftWheelVel + (b.leftWheelVel - a.leftWheelVel) * f,
    rightWheelVel: a.rightWheelVel + (b.rightWheelVel - a.rightWheelVel) * f,
    acceleration: a.acceleration + (b.acceleration - a.acceleration) * f,
    centripetalG: a.centripetalG + (b.centripetalG - a.centripetalG) * f,
    segmentIndex: a.segmentIndex,
    reverse: f < 0.5 ? a.reverse : b.reverse,
    wallCollision: a.wallCollision || b.wallCollision,
  };
}
