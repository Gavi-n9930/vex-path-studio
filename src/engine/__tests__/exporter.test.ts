import { describe, expect, it } from 'vitest';
import {
  exportJarVexcode,
  exportLemLib,
  exportProjectJson,
  exportSimplifiedV5,
  exportTelemetryCsv,
  parseProjectJson,
} from '../exporter.ts';
import { DEFAULT_DRIVETRAIN, DEFAULT_ROUTINES } from '../presets.ts';
import { generateTrajectory } from '../profiler.ts';

const defaultOpts = {
  functionName: 'autonomousLeft',
  lookaheadIn: 12,
  timeoutMs: 4000,
  includeComments: true,
};

describe('code & project exporters', () => {
  const routine = DEFAULT_ROUTINES[0];
  const traj = generateTrajectory(routine.waypoints, DEFAULT_DRIVETRAIN);

  it('exports valid Simplified-V5-Templatee C++ API calls', () => {
    const code = exportSimplifiedV5(routine, traj, DEFAULT_DRIVETRAIN, defaultOpts);
    expect(code).toContain('#include "vex.h"');
    expect(code).toContain('#include "config.h"');
    expect(code).toContain('V5 Competition Base');
    expect(code).toContain('void autonomousLeft()');
    expect(code).toContain('resetOdometry(');
    expect(code).toContain('turnToHeading(');
    expect(code).toContain('driveDistance(');
    expect(code).toContain('stopDrivetrain();');
  });

  it('exports LemLib Pure Pursuit ASSET and follow snippet', () => {
    const code = exportLemLib(routine, traj, defaultOpts);
    expect(code).toContain('ASSET(');
    expect(code).toContain('chassis.setPose(');
    expect(code).toContain('chassis.follow(');
    expect(code).toContain('endData');
  });

  it('exports JAR-Template / VEXcode odometry calls', () => {
    const code = exportJarVexcode(routine, traj, defaultOpts);
    expect(code).toContain('chassis.set_coordinates(');
    expect(code).toContain('chassis.drive_to_point(');
    expect(code).toContain('chassis.turn_to_heading(');
  });

  it('exports telemetry CSV with expected columns and sample count', () => {
    const csv = exportTelemetryCsv(traj);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain('time_s,distance_in,x_in,y_in');
    expect(lines.length).toBe(traj.samples.length + 1);
  });

  it('round-trips project JSON and rejects malformed payloads', () => {
    const raw = exportProjectJson(routine, DEFAULT_DRIVETRAIN);
    const parsed = parseProjectJson(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.drivetrain.robotName).toBe('V5 Competition Base');
      expect(parsed.project.routine.waypoints.length).toBe(routine.waypoints.length);
    }

    expect(parseProjectJson('{bad json').ok).toBe(false);
    expect(parseProjectJson('{"version":2}').ok).toBe(false);
    expect(parseProjectJson('{"version":1,"drivetrain":{},"routine":{}}').ok).toBe(false);
  });
});
