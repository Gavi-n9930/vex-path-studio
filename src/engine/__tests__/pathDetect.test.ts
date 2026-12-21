import { describe, expect, it } from 'vitest';
import { exportProjectJson, exportSimplifiedV5, parseProjectJson } from '../exporter.ts';
import {
  detectPathFromStroke,
  detectedPathToWaypoints,
  snapPointFromAnchor,
} from '../pathDetect.ts';
import { DEFAULT_DRIVETRAIN } from '../presets.ts';
import { generateTrajectory } from '../profiler.ts';
import { samplePathArcLength } from '../spline.ts';

describe('auto line detection & angle snapping', () => {
  it('simplifies a wobbly near-horizontal stroke into a single dead-straight 90° segment', () => {
    const raw = Array.from({ length: 21 }, (_, i) => ({
      x: -40 + i * 3,
      y: -20 + Math.sin(i * 0.9) * 1.1 + (i / 20) * 2.5,
    }));

    const detected = detectPathFromStroke(raw, { angleSnapEnabled: true });
    expect(detected.points.length).toBe(2);
    expect(detected.segments.length).toBe(1);
    expect(detected.segments[0].headingDeg).toBe(90);
    expect(detected.segments[0].snapKind).toBe('cardinal');

    const wps = detectedPathToWaypoints(detected);
    const sampled = samplePathArcLength(wps, 0.5);
    for (const s of sampled.samples) {
      expect(Math.abs(s.curvature)).toBeLessThan(1e-4);
    }
  });

  it('snaps a hand-drawn L-shape with wobble into an exact 90° turn with zero Bézier bowing', () => {
    const raw = [
      ...Array.from({ length: 12 }, (_, i) => ({ x: -40 + i * 3, y: -30 + (i % 2) * 0.8 + i * 0.25 })),
      ...Array.from({ length: 12 }, (_, i) => ({ x: -7 - i * 0.22 + (i % 2) * 0.6, y: -27 + i * 3 })),
    ];

    const detected = detectPathFromStroke(raw, { angleSnapEnabled: true });
    expect(detected.points.length).toBe(3);
    expect(detected.segments[0].headingDeg).toBe(90);
    expect(detected.segments[1].headingDeg).toBe(0);
    expect(Math.abs(detected.segments[1].turnFromPrevDeg ?? 0)).toBe(90);

    const wps = detectedPathToWaypoints(detected);
    const sampled = samplePathArcLength(wps, 0.5);
    for (const s of sampled.samples) {
      expect(Math.abs(s.curvature)).toBeLessThan(1e-4);
    }
  });

  it('snaps a 45° diagonal leg to exact 45° with |dx| === |dy| and clean Simplified V5 C++ export', () => {
    const raw = [
      ...Array.from({ length: 10 }, (_, i) => ({ x: -50, y: -30 + i * 3 })),
      ...Array.from({ length: 12 }, (_, i) => ({ x: -50 + i * 2.8, y: -3 + i * 2.45 })),
    ];

    const detected = detectPathFromStroke(raw, { angleSnapEnabled: true });
    expect(detected.points.length).toBe(3);
    expect(detected.segments[0].headingDeg).toBe(0);
    expect(detected.segments[1].headingDeg).toBe(45);
    expect(detected.segments[1].snapKind).toBe('diagonal45');
    expect(detected.segments[1].turnFromPrevDeg).toBe(45);

    const seg1 = detected.segments[1];
    expect(Math.abs(seg1.to.x - seg1.from.x)).toBeCloseTo(Math.abs(seg1.to.y - seg1.from.y), 5);

    const wps = detectedPathToWaypoints(detected);
    const traj = generateTrajectory(wps, DEFAULT_DRIVETRAIN);
    const code = exportSimplifiedV5(
      { id: 'diag-test', name: 'Diag Test', mode: 'match', alliance: 'red', waypoints: wps },
      traj,
      DEFAULT_DRIVETRAIN,
      { functionName: 'diagAuton', lookaheadIn: 12, timeoutMs: 4000, includeComments: false },
    );
    expect(code).toContain('turnToHeading(45.0, 70);');
  });

  it('preserves custom off-axis headings when angleSnapEnabled is false', () => {
    const raw = Array.from({ length: 15 }, (_, i) => ({
      x: -40 + i * 2,
      y: -30 + i * 4.2,
    }));
    const detected = detectPathFromStroke(raw, { angleSnapEnabled: false });
    expect(detected.segments.length).toBe(1);
    const h = detected.segments[0].headingDeg;
    expect(h).toBeGreaterThan(20);
    expect(h).toBeLessThan(31);
    expect(detected.segments[0].snapKind).toBe('free');
  });

  it('keeps snapped single-point appendages inside field bounds and schema-compliant for Firestore', () => {
    const snapped = snapPointFromAnchor(
      { x: 50, y: 50 },
      { x: 78, y: 74 },
      { angleSnapEnabled: true, clampHalfIn: 66 },
    );
    expect(snapped.headingDeg).toBe(45);
    expect(snapped.point.x).toBeLessThanOrEqual(66);
    expect(snapped.point.y).toBeLessThanOrEqual(66);
    expect(snapped.point.x - 50).toBeCloseTo(snapped.point.y - 50, 5);

    const detected = detectPathFromStroke([
      { x: -60, y: -40 },
      { x: -30, y: -40 },
      { x: -30, y: -10 },
      { x: -10, y: 10 },
    ]);
    const wps = detectedPathToWaypoints(detected);
    expect(wps.length).toBeLessThanOrEqual(40);
    for (const wp of wps) {
      expect(wp.headingDeg).toBeGreaterThanOrEqual(0);
      expect(wp.headingDeg).toBeLessThan(360);
      expect(wp.tangentIn).toBeGreaterThanOrEqual(1);
      expect(wp.tangentIn).toBeLessThanOrEqual(60);
      expect(wp.tangentOut).toBeGreaterThanOrEqual(1);
      expect(wp.tangentOut).toBeLessThanOrEqual(60);
      expect(Math.abs(wp.x)).toBeLessThanOrEqual(72);
      expect(Math.abs(wp.y)).toBeLessThanOrEqual(72);
      expect(wp.label.length).toBeGreaterThanOrEqual(1);
      expect(wp.label.length).toBeLessThanOrEqual(60);
    }

    const rawJson = exportProjectJson(
      { id: 'draw-check', name: 'Draw Check', mode: 'match', alliance: 'red', waypoints: wps },
      DEFAULT_DRIVETRAIN,
    );
    expect(parseProjectJson(rawJson).ok).toBe(true);
  });
});
