import {
  compassToUnitVec,
  normalizeHeadingDeg,
  shortestAngleDeltaDeg,
  vecToCompassDeg,
  type Vec2,
} from './spline.ts';
import type { Waypoint } from './types.ts';

export type SnapKind = 'cardinal' | 'diagonal45' | 'free';

export interface DetectedSegment {
  from: Vec2;
  to: Vec2;
  headingDeg: number;
  lengthIn: number;
  snapKind: SnapKind;
  turnFromPrevDeg: number | null;
}

export interface DetectedPath {
  points: Vec2[];
  segments: DetectedSegment[];
}

export interface PathDetectOptions {
  angleSnapEnabled?: boolean;
  angleToleranceDeg?: number;
  rdpEpsilonIn?: number;
  minSegmentIn?: number;
  maxWaypoints?: number;
  clampHalfIn?: number;
}

export interface SnapPointOptions {
  angleSnapEnabled?: boolean;
  angleToleranceDeg?: number;
  prevHeadingDeg?: number | null;
  gridSnap?: boolean;
  clampHalfIn?: number;
}

export interface SnappedPointResult {
  point: Vec2;
  headingDeg: number;
  snapKind: SnapKind;
  turnFromPrevDeg: number | null;
  lengthIn: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function roundTo(v: number, step: number): number {
  return Math.round(v / step) * step;
}

function cleanHeading(deg: number): number {
  const n = normalizeHeadingDeg(deg);
  const rounded = Math.round(n * 10) / 10;
  return rounded >= 360 || rounded < 0 ? 0 : rounded;
}

function classifyHeading(headingDeg: number): SnapKind {
  const h = normalizeHeadingDeg(headingDeg);
  const mod90 = Math.abs(shortestAngleDeltaDeg(h, Math.round(h / 90) * 90));
  if (mod90 < 0.5) return 'cardinal';
  const mod45 = Math.abs(shortestAngleDeltaDeg(h, Math.round(h / 45) * 45));
  if (mod45 < 0.5) return 'diagonal45';
  return 'free';
}

function snapRelativeHeading(
  rawHeading: number,
  prevHeadingDeg: number | null | undefined,
  relToleranceDeg = 16,
): number | null {
  if (prevHeadingDeg === null || prevHeadingDeg === undefined || !Number.isFinite(prevHeadingDeg)) {
    return null;
  }
  const deltas = [0, 45, -45, 90, -90];
  let bestTarget: number | null = null;
  let bestErr = relToleranceDeg + 1e-6;
  for (const d of deltas) {
    const candidate = normalizeHeadingDeg(prevHeadingDeg + d);
    const err = Math.abs(shortestAngleDeltaDeg(rawHeading, candidate));
    if (err <= bestErr) {
      bestErr = err;
      bestTarget = candidate;
    }
  }
  return bestTarget;
}

/**
 * Snaps a raw target coordinate relative to `anchor` to exact straight (0°/90°/180°/270°)
 * or 45° diagonal (45°/135°/225°/315°) headings while preserving exact segment geometry
 * inside the field perimeter bounds.
 */
export function snapPointFromAnchor(
  anchor: Vec2,
  rawTarget: Vec2,
  options?: SnapPointOptions,
): SnappedPointResult {
  const angleSnapEnabled = options?.angleSnapEnabled ?? true;
  const angleToleranceDeg = options?.angleToleranceDeg ?? 18;
  const prevHeadingDeg = options?.prevHeadingDeg ?? null;
  const gridSnap = options?.gridSnap ?? false;
  const clampHalfIn = options?.clampHalfIn ?? 66;

  const dx = rawTarget.x - anchor.x;
  const dy = rawTarget.y - anchor.y;
  const rawDist = Math.hypot(dx, dy);

  if (rawDist < 1e-4) {
    const fallbackH = prevHeadingDeg !== null ? cleanHeading(prevHeadingDeg) : 0;
    return {
      point: { x: anchor.x, y: anchor.y },
      headingDeg: fallbackH,
      snapKind: angleSnapEnabled ? classifyHeading(fallbackH) : 'free',
      turnFromPrevDeg: prevHeadingDeg !== null ? 0 : null,
      lengthIn: 0,
    };
  }

  const rawHeading = vecToCompassDeg(dx, dy);
  let targetHeading = rawHeading;
  let snapKind: SnapKind = 'free';

  if (angleSnapEnabled) {
    const nearest45 = normalizeHeadingDeg(Math.round(rawHeading / 45) * 45);
    const err45 = Math.abs(shortestAngleDeltaDeg(rawHeading, nearest45));
    if (err45 <= angleToleranceDeg) {
      targetHeading = nearest45;
      snapKind = Math.round(nearest45) % 90 === 0 ? 'cardinal' : 'diagonal45';
    } else {
      const rel = snapRelativeHeading(rawHeading, prevHeadingDeg, 16);
      if (rel !== null) {
        targetHeading = rel;
        snapKind = classifyHeading(rel);
      }
    }
  }

  let outX = anchor.x;
  let outY = anchor.y;

  if (snapKind === 'cardinal') {
    const hInt = Math.round(normalizeHeadingDeg(targetHeading)) % 360;
    const stepUnit = gridSnap ? 2 : 0.5;
    if (hInt === 0 || hInt === 180) {
      outX = anchor.x;
      const sign = hInt === 0 ? 1 : -1;
      const proj = Math.max(0, dy * sign);
      const roundedProj = roundTo(proj, stepUnit);
      outY = clamp(anchor.y + sign * roundedProj, -clampHalfIn, clampHalfIn);
    } else {
      outY = anchor.y;
      const sign = hInt === 90 ? 1 : -1;
      const proj = Math.max(0, dx * sign);
      const roundedProj = roundTo(proj, stepUnit);
      outX = clamp(anchor.x + sign * roundedProj, -clampHalfIn, clampHalfIn);
    }
  } else if (snapKind === 'diagonal45') {
    const unit = compassToUnitVec(targetHeading);
    const sx = unit.x >= 0 ? 1 : -1;
    const sy = unit.y >= 0 ? 1 : -1;
    const projLen = Math.max(0, dx * unit.x + dy * unit.y);
    const stepUnit = gridSnap ? 1 : 0.5;
    const rawStep = roundTo(projLen / Math.SQRT2, stepUnit);
    const maxStepX = sx > 0 ? clampHalfIn - anchor.x : anchor.x + clampHalfIn;
    const maxStepY = sy > 0 ? clampHalfIn - anchor.y : anchor.y + clampHalfIn;
    const maxStep = Math.max(0, Math.min(maxStepX, maxStepY));
    const flooredMax = maxStep >= rawStep ? maxStep : Math.floor(maxStep / stepUnit) * stepUnit;
    const step = Math.min(rawStep, Math.max(0, flooredMax));
    outX = anchor.x + sx * step;
    outY = anchor.y + sy * step;
  } else {
    const stepUnit = gridSnap ? 2 : 0.5;
    outX = clamp(roundTo(rawTarget.x, stepUnit), -clampHalfIn, clampHalfIn);
    outY = clamp(roundTo(rawTarget.y, stepUnit), -clampHalfIn, clampHalfIn);
    // Preserve relative snap direction if triggered with non-45° previous heading
    if (angleSnapEnabled && Math.abs(shortestAngleDeltaDeg(rawHeading, targetHeading)) > 0.1) {
      const unit = compassToUnitVec(targetHeading);
      const projLen = Math.max(0, dx * unit.x + dy * unit.y);
      let maxLen = projLen;
      if (Math.abs(unit.x) > 1e-6) {
        const boundX = unit.x > 0 ? clampHalfIn - anchor.x : anchor.x + clampHalfIn;
        maxLen = Math.min(maxLen, Math.max(0, boundX / Math.abs(unit.x)));
      }
      if (Math.abs(unit.y) > 1e-6) {
        const boundY = unit.y > 0 ? clampHalfIn - anchor.y : anchor.y + clampHalfIn;
        maxLen = Math.min(maxLen, Math.max(0, boundY / Math.abs(unit.y)));
      }
      outX = anchor.x + unit.x * maxLen;
      outY = anchor.y + unit.y * maxLen;
    }
  }

  const finalDx = outX - anchor.x;
  const finalDy = outY - anchor.y;
  const lengthIn = Math.hypot(finalDx, finalDy);
  const headingDeg = lengthIn > 1e-4 ? cleanHeading(vecToCompassDeg(finalDx, finalDy)) : cleanHeading(targetHeading);
  const turnFromPrevDeg =
    prevHeadingDeg !== null
      ? Math.round(shortestAngleDeltaDeg(prevHeadingDeg, headingDeg) * 10) / 10
      : null;

  return {
    point: { x: outX, y: outY },
    headingDeg,
    snapKind: angleSnapEnabled ? (snapKind !== 'free' ? snapKind : classifyHeading(headingDeg)) : 'free',
    turnFromPrevDeg,
    lengthIn,
  };
}

function perpendicularDistance(pt: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = clamp(((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq, 0, 1);
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

function rdpSimplify(points: Vec2[], epsilon: number): Vec2[] {
  if (points.length <= 2) return points.slice();
  const first = points[0];
  const last = points[points.length - 1];
  let maxDist = -1;
  let splitIdx = 0;

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, splitIdx + 1), epsilon);
    const right = rdpSimplify(points.slice(splitIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function filterMinSpacing(points: Vec2[], minDist: number): Vec2[] {
  if (points.length <= 2) return points.slice();
  const out: Vec2[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(points[i].x - prev.x, points[i].y - prev.y) >= minDist) {
      out.push(points[i]);
    }
  }
  const end = points[points.length - 1];
  const last = out[out.length - 1];
  if (Math.hypot(end.x - last.x, end.y - last.y) >= 0.05) {
    out.push(end);
  }
  return out;
}

function smoothInterior(points: Vec2[]): Vec2[] {
  if (points.length <= 2) return points.slice();
  const out: Vec2[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    out.push({
      x: (points[i - 1].x + 2 * points[i].x + points[i + 1].x) / 4,
      y: (points[i - 1].y + 2 * points[i].y + points[i + 1].y) / 4,
    });
  }
  out.push(points[points.length - 1]);
  return out;
}

function removeShortSpurs(points: Vec2[], minSegmentIn: number): Vec2[] {
  if (points.length <= 2) return points.slice();
  const out: Vec2[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(points[i].x - prev.x, points[i].y - prev.y) >= minSegmentIn) {
      out.push(points[i]);
    }
  }
  const end = points[points.length - 1];
  while (
    out.length > 2 &&
    Math.hypot(end.x - out[out.length - 1].x, end.y - out[out.length - 1].y) < minSegmentIn
  ) {
    out.pop();
  }
  if (Math.hypot(end.x - out[out.length - 1].x, end.y - out[out.length - 1].y) >= 0.5) {
    out.push(end);
  }
  return out;
}

function mergeCollinear(points: Vec2[], maxAngleDiffDeg: number): Vec2[] {
  if (points.length <= 2) return points.slice();
  const out = points.slice();
  let changed = true;
  while (changed && out.length > 2) {
    changed = false;
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1];
      const b = out[i];
      const c = out[i + 1];
      const h1 = vecToCompassDeg(b.x - a.x, b.y - a.y);
      const h2 = vecToCompassDeg(c.x - b.x, c.y - b.y);
      if (Math.abs(shortestAngleDeltaDeg(h1, h2)) < maxAngleDiffDeg) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

function buildSegments(points: Vec2[], angleSnapEnabled: boolean): DetectedSegment[] {
  const segments: DetectedSegment[] = [];
  let prevHeading: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1];
    const to = points[i];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthIn = Math.hypot(dx, dy);
    if (lengthIn < 1e-4) continue;
    const headingDeg = cleanHeading(vecToCompassDeg(dx, dy));
    const snapKind = angleSnapEnabled ? classifyHeading(headingDeg) : 'free';
    const turnFromPrevDeg =
      prevHeading !== null
        ? Math.round(shortestAngleDeltaDeg(prevHeading, headingDeg) * 10) / 10
        : null;
    segments.push({ from, to, headingDeg, lengthIn, snapKind, turnFromPrevDeg });
    prevHeading = headingDeg;
  }
  return segments;
}

/**
 * Converts a raw freehand pointer stroke into clean, straight-line segments
 * with automatic cardinal (0°/90°/180°/270°) and 45° diagonal angle detection.
 */
export function detectPathFromStroke(
  rawPoints: Vec2[],
  options?: PathDetectOptions,
): DetectedPath {
  const angleSnapEnabled = options?.angleSnapEnabled ?? true;
  const angleToleranceDeg = options?.angleToleranceDeg ?? 18;
  const minSegmentIn = options?.minSegmentIn ?? 3.5;
  const maxWaypoints = Math.min(40, Math.max(2, options?.maxWaypoints ?? 32));
  const clampHalfIn = options?.clampHalfIn ?? 66;

  const filtered = filterMinSpacing(rawPoints, 0.5);
  if (filtered.length < 2) {
    return { points: [], segments: [] };
  }

  let totalArcLen = 0;
  for (let i = 1; i < filtered.length; i++) {
    totalArcLen += Math.hypot(
      filtered[i].x - filtered[i - 1].x,
      filtered[i].y - filtered[i - 1].y,
    );
  }
  if (totalArcLen < minSegmentIn) {
    return { points: [], segments: [] };
  }

  const smoothed = smoothInterior(filtered);
  const rdpEps =
    options?.rdpEpsilonIn ?? Math.max(1.5, Math.min(2.8, totalArcLen * 0.035));
  const simplified = rdpSimplify(smoothed, rdpEps);
  const despured = removeShortSpurs(simplified, minSegmentIn);
  const merged = mergeCollinear(despured, angleSnapEnabled ? 18 : 8);

  if (merged.length < 2) {
    return { points: [], segments: [] };
  }

  // Reconstruct snapped polyline sequentially so exact 0°/45°/90° legs never drift
  const startPt: Vec2 = {
    x: clamp(roundTo(merged[0].x, 0.5), -clampHalfIn, clampHalfIn),
    y: clamp(roundTo(merged[0].y, 0.5), -clampHalfIn, clampHalfIn),
  };
  const reconstructed: Vec2[] = [startPt];
  let prevHeading: number | null = null;

  for (let i = 1; i < merged.length; i++) {
    const anchor = reconstructed[reconstructed.length - 1];
    const desiredDx = merged[i].x - merged[i - 1].x;
    const desiredDy = merged[i].y - merged[i - 1].y;
    const snapped = snapPointFromAnchor(
      anchor,
      { x: anchor.x + desiredDx, y: anchor.y + desiredDy },
      {
        angleSnapEnabled,
        angleToleranceDeg,
        prevHeadingDeg: prevHeading,
        clampHalfIn,
      },
    );
    if (snapped.lengthIn >= 0.5) {
      reconstructed.push(snapped.point);
      prevHeading = snapped.headingDeg;
    }
  }

  // Merge consecutive legs that snapped to virtually identical headings
  let finalPts = mergeCollinear(reconstructed, angleSnapEnabled ? 1.0 : 0.5);

  if (finalPts.length > maxWaypoints) {
    // Increase tolerance progressively until within waypoint cap
    let eps = rdpEps * 1.4;
    while (finalPts.length > maxWaypoints && eps < 40) {
      finalPts = rdpSimplify(finalPts, eps);
      eps *= 1.35;
    }
    if (finalPts.length > maxWaypoints) {
      finalPts = [...finalPts.slice(0, maxWaypoints - 1), finalPts[finalPts.length - 1]];
    }
  }

  if (finalPts.length < 2) {
    return { points: [], segments: [] };
  }

  const segments = buildSegments(finalPts, angleSnapEnabled);
  return { points: finalPts, segments };
}

function makeTurnLabel(index: number, total: number, turnDeg: number | null): string {
  if (index === 0) return 'Start';
  if (index === total - 1) return 'Finish';
  if (turnDeg !== null && Math.abs(turnDeg) >= 2) {
    const rounded = Math.round(turnDeg);
    if ([45, -45, 90, -90, 135, -135, 180, -180].includes(rounded)) {
      const sign = rounded > 0 ? '+' : '';
      return `Turn ${sign}${rounded}°`.slice(0, 60);
    }
    const sign = rounded > 0 ? '+' : '';
    return `Turn ${sign}${rounded}°`.slice(0, 60);
  }
  return `Waypoint ${index + 1}`.slice(0, 60);
}

/**
 * Converts a detected polyline into schema-compliant `Waypoint[]` objects using
 * tight chord-aligned tangent handles and `stopHere: true` so legs stay dead-straight.
 */
export function detectedPathToWaypoints(
  detected: DetectedPath,
  options?: { idPrefix?: string; maxSpeedPct?: number },
): Waypoint[] {
  const { points, segments } = detected;
  if (points.length === 0) return [];

  const stamp = Date.now().toString(36);
  const idPrefix = options?.idPrefix ?? `draw-${stamp}`;
  const maxSpeedPct = Math.min(100, Math.max(20, Math.round(options?.maxSpeedPct ?? 90)));

  return points.map((pt, i) => {
    const headingRaw =
      i < segments.length
        ? segments[i].headingDeg
        : segments[segments.length - 1]?.headingDeg ?? 0;
    const turnDeg = i > 0 ? segments[i]?.turnFromPrevDeg ?? null : null;
    const label = makeTurnLabel(i, points.length, turnDeg);

    return {
      id: `${idPrefix}-${i + 1}-${Math.random().toString(36).slice(2, 5)}`.slice(0, 64),
      label,
      x: Math.round(clamp(pt.x, -68, 68) * 10) / 10,
      y: Math.round(clamp(pt.y, -68, 68) * 10) / 10,
      headingDeg: cleanHeading(headingRaw),
      tangentIn: 1,
      tangentOut: 1,
      autoHeading: false,
      maxSpeedPct,
      reverse: false,
      stopHere: true,
    };
  });
}
