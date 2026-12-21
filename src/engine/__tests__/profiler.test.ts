import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTINES, TEAM_29295C_DRIVETRAIN } from '../presets.ts';
import { checkWallCollision, generateTrajectory, sampleAtTime } from '../profiler.ts';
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

describe('trajectory profiler', () => {
  it('produces zero endpoint velocities, finite non-decreasing timestamps, and respects wheel saturation', () => {
    for (const routine of DEFAULT_ROUTINES) {
      const traj = generateTrajectory(routine.waypoints, TEAM_29295C_DRIVETRAIN);
      const vMax = traj.drivetrainMetrics.realisticSpeedInPerSec;

      expect(traj.samples.length).toBeGreaterThan(10);
      expect(traj.samples[0].speed).toBe(0);
      expect(traj.samples[traj.samples.length - 1].speed).toBe(0);
      expect(traj.collisionCount).toBe(0);
      expect(Number.isFinite(traj.totalTimeSec)).toBe(true);
      expect(traj.totalTimeSec).toBeGreaterThan(0);

      for (let i = 0; i < traj.samples.length; i++) {
        const s = traj.samples[i];
        expect(Number.isFinite(s.t)).toBe(true);
        expect(Number.isFinite(s.speed)).toBe(true);
        expect(Math.abs(s.leftWheelVel)).toBeLessThanOrEqual(vMax + 0.05);
        expect(Math.abs(s.rightWheelVel)).toBeLessThanOrEqual(vMax + 0.05);
        if (i > 0) {
          expect(s.t).toBeGreaterThanOrEqual(traj.samples[i - 1].t);
        }
      }
    }
  });

  it('forces full stops at stopHere waypoints and direction reversals', () => {
    const pts = [
      wp('start', -30, -30),
      wp('mid', -30, 10, { stopHere: true }),
      wp('end', -30, -10, { reverse: true, stopHere: true }),
    ];
    const traj = generateTrajectory(pts, TEAM_29295C_DRIVETRAIN);
    expect(traj.waypointTimes.length).toBe(3);

    const midSample = sampleAtTime(traj, traj.waypointTimes[1]);
    expect(midSample.speed).toBeLessThan(0.2);

    const revMid = sampleAtTime(
      traj,
      (traj.waypointTimes[1] + traj.waypointTimes[2]) / 2,
    );
    expect(revMid.reverse).toBe(true);
    expect(revMid.linearVelocity).toBeLessThan(0);
  });

  it('assigns faster right wheel on forward CCW left turn and faster reverse left wheel when backing CCW', () => {
    const fwdLeftTurn = [
      wp('a', 0, -24, { headingDeg: 0, autoHeading: false, tangentOut: 14 }),
      wp('b', -24, 0, { headingDeg: 270, autoHeading: false, tangentIn: 14 }),
    ];
    const tFwd = generateTrajectory(fwdLeftTurn, TEAM_29295C_DRIVETRAIN);
    const midFwd = tFwd.samples[Math.floor(tFwd.samples.length / 2)];
    expect(midFwd.curvature).toBeGreaterThan(0);
    expect(midFwd.rightWheelVel).toBeGreaterThan(midFwd.leftWheelVel);

    // Facing North (0°), backing up toward East (+X) curves CCW in travel vector (κ > 0)
    const revTurn = [
      wp('a', 0, 24, { headingDeg: 0, autoHeading: false, tangentOut: 14 }),
      wp('b', 24, 0, { headingDeg: 90, autoHeading: false, tangentIn: 14, reverse: true }),
    ];
    const tRev = generateTrajectory(revTurn, TEAM_29295C_DRIVETRAIN);
    const midRev = tRev.samples[Math.floor(tRev.samples.length / 2)];
    expect(midRev.reverse).toBe(true);
    expect(Math.abs(midRev.leftWheelVel)).toBeGreaterThan(Math.abs(midRev.rightWheelVel));
  });

  it('detects perimeter wall collisions for rotated chassis footprints', () => {
    expect(checkWallCollision(0, 0, 0, 15.5, 15.0)).toBe(false);
    expect(checkWallCollision(65, 0, 0, 15.5, 15.0)).toBe(true);
    // Corner diagonally extends further at 45°
    const diagHalf = Math.hypot(15.5 / 2, 15.0 / 2);
    expect(checkWallCollision(72 - diagHalf + 0.5, 0, 45, 15.5, 15.0)).toBe(true);
    expect(checkWallCollision(72 - diagHalf - 0.5, 0, 45, 15.5, 15.0)).toBe(false);
  });

  it('interpolates poses smoothly via sampleAtTime', () => {
    const traj = generateTrajectory(DEFAULT_ROUTINES[0].waypoints, TEAM_29295C_DRIVETRAIN);
    const tHalf = traj.totalTimeSec / 2;
    const s = sampleAtTime(traj, tHalf);
    expect(s.t).toBeCloseTo(tHalf, 5);
    expect(s.s).toBeGreaterThan(0);
    expect(s.s).toBeLessThan(traj.totalLengthIn);
    expect(sampleAtTime(traj, -5).t).toBe(0);
    expect(sampleAtTime(traj, 999).t).toBeCloseTo(traj.totalTimeSec, 5);
  });
});
