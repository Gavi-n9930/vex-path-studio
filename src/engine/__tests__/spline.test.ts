import { describe, expect, it } from 'vitest';
import {
  bezierCurvature,
  compassToUnitVec,
  samplePathArcLength,
  shortestAngleDeltaDeg,
  vecToCompassDeg,
} from '../spline.ts';
import type { Waypoint } from '../types.ts';

function wp(id: string, x: number, y: number, extra: Partial<Waypoint> = {}): Waypoint {
  return {
    id,
    label: id,
    x,
    y,
    headingDeg: 0,
    tangentIn: 10,
    tangentOut: 10,
    autoHeading: true,
    maxSpeedPct: 100,
    reverse: false,
    stopHere: false,
    ...extra,
  };
}

describe('spline geometry', () => {
  it('converts VEX compass headings accurately (0° = +Y North, 90° = +X East)', () => {
    const n = compassToUnitVec(0);
    const e = compassToUnitVec(90);
    const s = compassToUnitVec(180);
    const w = compassToUnitVec(270);

    expect(n.x).toBeCloseTo(0, 6);
    expect(n.y).toBeCloseTo(1, 6);
    expect(e.x).toBeCloseTo(1, 6);
    expect(e.y).toBeCloseTo(0, 6);
    expect(s.x).toBeCloseTo(0, 6);
    expect(s.y).toBeCloseTo(-1, 6);
    expect(w.x).toBeCloseTo(-1, 6);
    expect(w.y).toBeCloseTo(0, 6);

    expect(vecToCompassDeg(0, 1)).toBeCloseTo(0, 5);
    expect(vecToCompassDeg(1, 0)).toBeCloseTo(90, 5);
    expect(vecToCompassDeg(0, -1)).toBeCloseTo(180, 5);
    expect(vecToCompassDeg(-1, 0)).toBeCloseTo(270, 5);
    expect(shortestAngleDeltaDeg(350, 10)).toBeCloseTo(20, 5);
    expect(shortestAngleDeltaDeg(10, 350)).toBeCloseTo(-20, 5);
  });

  it('computes exact straight-line length and zero curvature', () => {
    const path = samplePathArcLength([wp('a', 0, -24), wp('b', 0, 24)], 1.0);
    expect(path.totalLengthIn).toBeCloseTo(48, 2);
    expect(path.waypointSampleIndices[0]).toBe(0);
    expect(path.waypointSampleIndices[1]).toBe(path.samples.length - 1);
    for (const s of path.samples) {
      expect(Math.abs(s.curvature)).toBeLessThan(1e-4);
      expect(s.headingDeg).toBeCloseTo(0, 2);
    }
  });

  it('matches quarter-circle Bézier curvature κ ≈ 1/R and preserves sign', () => {
    const R = 20;
    const k = 0.5522847498;
    // CCW quarter circle from (R, 0) heading North to (0, R) heading West
    const b = {
      p0: { x: R, y: 0 },
      p1: { x: R, y: R * k },
      p2: { x: R * k, y: R },
      p3: { x: 0, y: R },
    };
    expect(bezierCurvature(b, 0.5)).toBeCloseTo(1 / R, 2);
  });

  it('preserves junction indices across multi-segment paths', () => {
    const pts = [
      wp('p0', -40, -40),
      wp('p1', -10, 0),
      wp('p2', 30, 10),
      wp('p3', 40, 40),
    ];
    const path = samplePathArcLength(pts, 1.0);
    expect(path.waypointSampleIndices.length).toBe(4);
    path.waypointSampleIndices.forEach((idx, i) => {
      expect(path.samples[idx].x).toBeCloseTo(pts[i].x, 2);
      expect(path.samples[idx].y).toBeCloseTo(pts[i].y, 2);
    });
  });

  it('flips robot chassis heading by 180° on reverse segments', () => {
    const pts = [
      wp('p0', 0, 0, { headingDeg: 0, autoHeading: false }),
      wp('p1', 0, -24, { headingDeg: 0, autoHeading: false, reverse: true }),
    ];
    const path = samplePathArcLength(pts, 2.0);
    for (const s of path.samples) {
      expect(s.reverse).toBe(true);
      expect(s.travelHeadingDeg).toBeCloseTo(180, 1);
      expect(s.headingDeg).toBeCloseTo(0, 1);
    }
  });
});
