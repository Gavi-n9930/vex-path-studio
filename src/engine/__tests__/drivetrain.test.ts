import { describe, expect, it } from 'vitest';
import { computeDrivetrainMetrics } from '../drivetrain.ts';
import { DRIVETRAIN_PRESETS, TEAM_29295C_DRIVETRAIN } from '../presets.ts';

describe('computeDrivetrainMetrics', () => {
  it('matches vex-speed-calc for Simplified V5 200 RPM 3.25" 1:1 4M build', () => {
    const simplified = DRIVETRAIN_PRESETS.find((p) => p.id === 'simplified-200-325')!.config;
    const m = computeDrivetrainMetrics(simplified);

    expect(m.gearRatio).toBeCloseTo(1.0, 5);
    expect(m.wheelRpm).toBeCloseTo(200, 5);

    const expectedCircM = Math.PI * 3.25 * 0.0254;
    const expectedMps = (200 * expectedCircM) / 60;
    expect(m.freeSpeedMps).toBeCloseTo(expectedMps, 4);
    expect(m.freeSpeedKph).toBeCloseTo(expectedMps * 3.6, 4);
    expect(m.realisticSpeedKph).toBeCloseTo(expectedMps * 3.6 * 0.8, 4);

    // 210 / 200 = 1.05 N·m per motor stall torque
    expect(m.motorStallTorqueNm).toBeCloseTo(1.05, 5);
    expect(m.wheelTorqueNm).toBeCloseTo(1.05, 5);

    const expectedRadiusM = (3.25 * 0.0254) / 2;
    expect(m.totalPushForceN).toBeCloseTo((4 * 1.05) / expectedRadiusM, 3);
  });

  it('matches Team 29295C 600 RPM 36:60 (360 RPM) 3.25" 6M physical robot baseline', () => {
    const m = computeDrivetrainMetrics(TEAM_29295C_DRIVETRAIN);
    expect(m.gearRatio).toBeCloseTo(0.6, 5);
    expect(m.wheelRpm).toBeCloseTo(360, 5);
    expect(m.freeSpeedInPerSec).toBeCloseTo(360 * Math.PI * 3.25 / 60, 3);
    expect(m.realisticSpeedInPerSec).toBeCloseTo(m.freeSpeedInPerSec * 0.8, 3);
    // Motor stall torque for Blue 600 RPM is 210/600 = 0.35 N·m; wheel torque = 0.35 / 0.6
    expect(m.motorStallTorqueNm).toBeCloseTo(0.35, 5);
    expect(m.wheelTorqueNm).toBeCloseTo(0.35 / 0.6, 4);
    expect(m.maxLinearAccelInPerSec2).toBeLessThanOrEqual(m.tractionLimitedAccelInPerSec2 + 1e-6);
    expect(m.maxLinearAccelInPerSec2).toBeLessThanOrEqual(m.motorLimitedAccelInPerSec2 + 1e-6);
  });

  it('handles 600 RPM 2.75" 36:48 6M Meta ratio accurately', () => {
    const meta = DRIVETRAIN_PRESETS.find((p) => p.id === 'meta-450-275')!.config;
    const m = computeDrivetrainMetrics(meta);
    expect(m.wheelRpm).toBeCloseTo(450, 4);
    expect(m.freeSpeedFtPerSec).toBeCloseTo((450 * Math.PI * 2.75) / (60 * 12), 3);
  });

  it('caps linear acceleration by traction when lateral friction is low', () => {
    const lowGrip = computeDrivetrainMetrics({
      ...TEAM_29295C_DRIVETRAIN,
      lateralFrictionMu: 0.25,
    });
    expect(lowGrip.maxLinearAccelInPerSec2).toBeCloseTo(lowGrip.tractionLimitedAccelInPerSec2, 3);
  });
});
