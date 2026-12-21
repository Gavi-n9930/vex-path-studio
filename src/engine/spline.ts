import type { ResolvedWaypoint, Waypoint } from './types.ts';

export interface Vec2 {
  x: number;
  y: number;
}

export interface CubicBezier {
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
}

export interface ArcSample {
  s: number;
  x: number;
  y: number;
  /** Unit travel tangent vector in field (+X East, +Y North) coordinates. */
  tx: number;
  ty: number;
  /** Travel compass heading in degrees (0 = +Y North, 90 = +X East, CW positive). */
  travelHeadingDeg: number;
  /** Robot chassis front heading in degrees (flipped 180° when reverse === true). */
  headingDeg: number;
  /** Signed curvature in 1/in in standard math coordinates (CCW left turn > 0). */
  curvature: number;
  segmentIndex: number;
  reverse: boolean;
  maxSpeedPct: number;
}

export interface SampledPath {
  samples: ArcSample[];
  waypointSampleIndices: number[];
  totalLengthIn: number;
  resolvedWaypoints: ResolvedWaypoint[];
  beziers: CubicBezier[];
}

export function normalizeHeadingDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  let diff = (toDeg - fromDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

export function lerpAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  return normalizeHeadingDeg(fromDeg + shortestAngleDeltaDeg(fromDeg, toDeg) * t);
}

/**
 * Converts a VEX compass heading (0° = +Y North, 90° = +X East, CW positive)
 * into a unit direction vector.
 */
export function compassToUnitVec(headingDeg: number): Vec2 {
  const rad = (headingDeg * Math.PI) / 180;
  return { x: Math.sin(rad), y: Math.cos(rad) };
}

/**
 * Converts a direction vector in field space (+X East, +Y North) into a
 * VEX compass heading in [0, 360).
 */
export function vecToCompassDeg(vx: number, vy: number): number {
  if (Math.hypot(vx, vy) < 1e-9) return 0;
  return normalizeHeadingDeg((Math.atan2(vx, vy) * 180) / Math.PI);
}

export function dist2D(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Computes smooth Catmull-Rom-inspired headings and proportional tangent handle
 * lengths for waypoints marked `autoHeading: true`.
 *
 * `resolvedHeadingDeg` represents the robot front direction.
 * Segment travel direction uses `resolvedHeadingDeg` when forward, or `+180°`
 * when traversing a segment in reverse.
 */
export function resolveWaypoints(waypoints: Waypoint[]): ResolvedWaypoint[] {
  const n = waypoints.length;
  if (n === 0) return [];

  return waypoints.map((wp, i) => {
    const prev = i > 0 ? waypoints[i - 1] : null;
    const next = i < n - 1 ? waypoints[i + 1] : null;
    const distIn = prev ? dist2D(prev, wp) : 0;
    const distOut = next ? dist2D(wp, next) : 0;

    let headingDeg = normalizeHeadingDeg(wp.headingDeg);
    let tangentIn = Math.max(1, wp.tangentIn);
    let tangentOut = Math.max(1, wp.tangentOut);

    if (wp.autoHeading) {
      let tx = 0;
      let ty = 1;
      if (prev && next) {
        // Compute travel chord across neighbors, respecting reversal on the outgoing leg
        const dxIn = wp.x - prev.x;
        const dyIn = wp.y - prev.y;
        const dxOut = next.x - wp.x;
        const dyOut = next.y - wp.y;
        const lenIn = Math.hypot(dxIn, dyIn) || 1;
        const lenOut = Math.hypot(dxOut, dyOut) || 1;

        const uInX = wp.reverse ? -dxIn / lenIn : dxIn / lenIn;
        const uInY = wp.reverse ? -dyIn / lenIn : dyIn / lenIn;
        const uOutX = next.reverse ? -dxOut / lenOut : dxOut / lenOut;
        const uOutY = next.reverse ? -dyOut / lenOut : dyOut / lenOut;

        if (wp.stopHere || wp.reverse !== next.reverse) {
          tx = uOutX;
          ty = uOutY;
        } else {
          tx = uInX + uOutX;
          ty = uInY + uOutY;
          if (Math.hypot(tx, ty) < 1e-6) {
            tx = uOutX;
            ty = uOutY;
          }
        }
      } else if (next) {
        const dx = next.x - wp.x;
        const dy = next.y - wp.y;
        tx = next.reverse ? -dx : dx;
        ty = next.reverse ? -dy : dy;
      } else if (prev) {
        const dx = wp.x - prev.x;
        const dy = wp.y - prev.y;
        tx = wp.reverse ? -dx : dx;
        ty = wp.reverse ? -dy : dy;
      }
      headingDeg = vecToCompassDeg(tx, ty);
      tangentIn = prev ? Math.max(2, Math.min(0.35 * distIn, 18)) : 6;
      tangentOut = next ? Math.max(2, Math.min(0.35 * distOut, 18)) : 6;
    }

    return {
      ...wp,
      resolvedHeadingDeg: headingDeg,
      resolvedTangentIn: tangentIn,
      resolvedTangentOut: tangentOut,
    };
  });
}

/**
 * Builds the cubic Bézier curve connecting resolved waypoint A to waypoint B.
 * Control handles align with the travel direction (`+180°` from robot front if reversing).
 */
export function getSegmentBezierPoints(
  wpA: ResolvedWaypoint,
  wpB: ResolvedWaypoint,
): CubicBezier {
  const segReverse = wpB.reverse;
  const dirA = compassToUnitVec(
    segReverse ? normalizeHeadingDeg(wpA.resolvedHeadingDeg + 180) : wpA.resolvedHeadingDeg,
  );
  const dirB = compassToUnitVec(
    segReverse ? normalizeHeadingDeg(wpB.resolvedHeadingDeg + 180) : wpB.resolvedHeadingDeg,
  );

  // Clamp handle length slightly on very short segments to prevent self-intersecting loops
  const segDist = dist2D(wpA, wpB);
  const maxHandle = segDist > 0.1 ? segDist * 0.6 : 1;
  const hOut = Math.min(wpA.resolvedTangentOut, maxHandle);
  const hIn = Math.min(wpB.resolvedTangentIn, maxHandle);

  // Align control handles along the chord for stop-and-pivot corners (e.g. straight 45°/90° legs)
  const useChordOut =
    segDist > 1e-3 && wpA.stopHere && (wpA.autoHeading || wpA.tangentOut <= 1.5);
  const useChordIn =
    segDist > 1e-3 && wpB.stopHere && !wpB.autoHeading && wpB.tangentIn <= 1.5;
  const chordDir =
    segDist > 1e-6 ? { x: (wpB.x - wpA.x) / segDist, y: (wpB.y - wpA.y) / segDist } : dirA;

  const outVec = useChordOut ? chordDir : dirA;
  const inVec = useChordIn ? chordDir : dirB;

  return {
    p0: { x: wpA.x, y: wpA.y },
    p1: { x: wpA.x + outVec.x * hOut, y: wpA.y + outVec.y * hOut },
    p2: { x: wpB.x - inVec.x * hIn, y: wpB.y - inVec.y * hIn },
    p3: { x: wpB.x, y: wpB.y },
  };
}

export function evalBezier(b: CubicBezier, u: number): Vec2 {
  const m = 1 - u;
  const m2 = m * m;
  const u2 = u * u;
  return {
    x: m2 * m * b.p0.x + 3 * m2 * u * b.p1.x + 3 * m * u2 * b.p2.x + u2 * u * b.p3.x,
    y: m2 * m * b.p0.y + 3 * m2 * u * b.p1.y + 3 * m * u2 * b.p2.y + u2 * u * b.p3.y,
  };
}

export function evalBezierD1(b: CubicBezier, u: number): Vec2 {
  const m = 1 - u;
  return {
    x:
      3 * m * m * (b.p1.x - b.p0.x) +
      6 * m * u * (b.p2.x - b.p1.x) +
      3 * u * u * (b.p3.x - b.p2.x),
    y:
      3 * m * m * (b.p1.y - b.p0.y) +
      6 * m * u * (b.p2.y - b.p1.y) +
      3 * u * u * (b.p3.y - b.p2.y),
  };
}

export function evalBezierD2(b: CubicBezier, u: number): Vec2 {
  const m = 1 - u;
  return {
    x:
      6 * m * (b.p2.x - 2 * b.p1.x + b.p0.x) +
      6 * u * (b.p3.x - 2 * b.p2.x + b.p1.x),
    y:
      6 * m * (b.p2.y - 2 * b.p1.y + b.p0.y) +
      6 * u * (b.p3.y - 2 * b.p2.y + b.p1.y),
  };
}

/**
 * Signed curvature in standard math coordinates (+X right, +Y up):
 * κ > 0 means CCW (left turn when facing forward), κ < 0 means CW (right turn).
 */
export function bezierCurvature(b: CubicBezier, u: number): number {
  const d1 = evalBezierD1(b, u);
  const d2 = evalBezierD2(b, u);
  const speedSq = d1.x * d1.x + d1.y * d1.y;
  if (speedSq < 1e-8) return 0;
  const cross = d1.x * d2.y - d1.y * d2.x;
  return cross / Math.pow(speedSq, 1.5);
}

/**
 * Evaluates a multi-segment cubic Bézier spline, tracks cumulative arc length,
 * and resamples uniformly every `stepIn` inches while preserving exact waypoint
 * junction indices in `waypointSampleIndices`.
 */
export function samplePathArcLength(waypoints: Waypoint[], stepIn = 0.5): SampledPath {
  const resolvedWaypoints = resolveWaypoints(waypoints);
  if (resolvedWaypoints.length < 2) {
    if (resolvedWaypoints.length === 1) {
      const wp = resolvedWaypoints[0];
      const unit = compassToUnitVec(wp.resolvedHeadingDeg);
      return {
        samples: [
          {
            s: 0,
            x: wp.x,
            y: wp.y,
            tx: unit.x,
            ty: unit.y,
            travelHeadingDeg: wp.resolvedHeadingDeg,
            headingDeg: wp.resolvedHeadingDeg,
            curvature: 0,
            segmentIndex: 0,
            reverse: wp.reverse,
            maxSpeedPct: wp.maxSpeedPct,
          },
        ],
        waypointSampleIndices: [0],
        totalLengthIn: 0,
        resolvedWaypoints,
        beziers: [],
      };
    }
    return {
      samples: [],
      waypointSampleIndices: [],
      totalLengthIn: 0,
      resolvedWaypoints: [],
      beziers: [],
    };
  }

  const beziers: CubicBezier[] = [];
  const samples: ArcSample[] = [];
  const waypointSampleIndices: number[] = [];
  const safeStep = Math.max(0.15, stepIn);
  const denseSteps = 80;
  let totalS = 0;

  for (let seg = 0; seg < resolvedWaypoints.length - 1; seg++) {
    const wpA = resolvedWaypoints[seg];
    const wpB = resolvedWaypoints[seg + 1];
    const b = getSegmentBezierPoints(wpA, wpB);
    beziers.push(b);

    const segReverse = wpB.reverse;
    const segMaxSpeedPct = Math.min(100, Math.max(20, wpB.maxSpeedPct));

    // Build dense arc-length table for this segment
    const tableU: number[] = [0];
    const tableS: number[] = [0];
    let prevPt = evalBezier(b, 0);
    let segLen = 0;
    for (let k = 1; k <= denseSteps; k++) {
      const u = k / denseSteps;
      const pt = evalBezier(b, u);
      segLen += Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y);
      tableU.push(u);
      tableS.push(segLen);
      prevPt = pt;
    }

    const pushAtU = (u: number, localS: number) => {
      const pt = evalBezier(b, u);
      const d1 = evalBezierD1(b, u);
      const d1Len = Math.hypot(d1.x, d1.y);
      const tx = d1Len > 1e-8 ? d1.x / d1Len : 0;
      const ty = d1Len > 1e-8 ? d1.y / d1Len : 1;
      const travelHeadingDeg = vecToCompassDeg(tx, ty);
      const headingDeg = segReverse
        ? normalizeHeadingDeg(travelHeadingDeg + 180)
        : travelHeadingDeg;
      const curvature = bezierCurvature(b, u);
      samples.push({
        s: totalS + localS,
        x: pt.x,
        y: pt.y,
        tx,
        ty,
        travelHeadingDeg,
        headingDeg,
        curvature,
        segmentIndex: seg,
        reverse: segReverse,
        maxSpeedPct: segMaxSpeedPct,
      });
    };

    const startIdx = samples.length;
    waypointSampleIndices.push(startIdx);
    pushAtU(0, 0);

    const numSub = Math.max(1, Math.round(segLen / safeStep));
    let ptr = 0;
    for (let j = 1; j < numSub; j++) {
      const targetS = (j / numSub) * segLen;
      while (ptr < denseSteps - 1 && tableS[ptr + 1] < targetS) {
        ptr++;
      }
      const span = tableS[ptr + 1] - tableS[ptr];
      const frac = span > 1e-9 ? (targetS - tableS[ptr]) / span : 0;
      const u = tableU[ptr] + (tableU[ptr + 1] - tableU[ptr]) * frac;
      pushAtU(u, targetS);
    }

    // Push exact endpoint sample for the last segment
    if (seg === resolvedWaypoints.length - 2) {
      waypointSampleIndices.push(samples.length);
      pushAtU(1, segLen);
    }
    totalS += segLen;
  }

  return {
    samples,
    waypointSampleIndices,
    totalLengthIn: totalS,
    resolvedWaypoints,
    beziers,
  };
}
