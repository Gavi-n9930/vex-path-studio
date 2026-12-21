import type { DrivetrainConfig, DrivetrainMetrics } from './types.ts';

export const INCHES_TO_METERS = 0.0254;
export const METERS_TO_INCHES = 1 / INCHES_TO_METERS;
export const METERS_TO_FEET = 3.28084;
export const KPH_PER_MPS = 3.6;
export const MPH_PER_KPH = 1 / 1.609344;
export const LBS_TO_KG = 0.45359237;
export const NM_TO_IN_LB = 8.85075;
export const NEWTONS_TO_LBF = 0.224809;
export const GRAVITY_MPS2 = 9.80665;
export const FIELD_HALF_IN = 72;
export const FIELD_SIZE_IN = 144;
export const MATCH_AUTON_LIMIT_SEC = 15.0;
export const SKILLS_AUTON_LIMIT_SEC = 60.0;

/**
 * Computes VEX V5 drivetrain performance metrics using the same speed, torque,
 * and pushing force equations as Gavi-n9930/vex-speed-calc, extended with
 * mass- and traction-bounded acceleration limits for trajectory profiling.
 */
export function computeDrivetrainMetrics(config: DrivetrainConfig): DrivetrainMetrics {
  const driving = Math.max(1, config.drivingTeeth);
  const driven = Math.max(1, config.drivenTeeth);
  const wheelDiameterIn = Math.max(0.5, config.wheelDiameterIn);
  const motorCount = Math.max(1, config.motorCount);
  const massLbs = Math.max(1, config.robotMassLbs);
  const efficiency = Math.min(1, Math.max(0.2, config.efficiency));
  const mu = Math.min(1.8, Math.max(0.1, config.lateralFrictionMu));

  const gearRatio = driving / driven;
  const wheelRpm = config.cartridgeRpm * gearRatio;

  const wheelRadiusMeters = (wheelDiameterIn * INCHES_TO_METERS) / 2;
  const wheelCircMeters = 2 * Math.PI * wheelRadiusMeters;

  const freeSpeedMps = (wheelRpm * wheelCircMeters) / 60;
  const freeSpeedInPerSec = freeSpeedMps * METERS_TO_INCHES;
  const freeSpeedFtPerSec = freeSpeedMps * METERS_TO_FEET;
  const freeSpeedKph = freeSpeedMps * KPH_PER_MPS;
  const freeSpeedMph = freeSpeedKph * MPH_PER_KPH;

  const realisticSpeedInPerSec = freeSpeedInPerSec * efficiency;
  const realisticSpeedKph = freeSpeedKph * efficiency;
  const realisticSpeedMph = freeSpeedMph * efficiency;

  // V5 11W Smart Motor stall torque model: 210 / cartridgeRPM N·m (matches vex-speed-calc)
  const motorStallTorqueNm = 210 / config.cartridgeRpm;
  const wheelTorqueNm = motorStallTorqueNm / gearRatio;
  const wheelTorqueInLb = wheelTorqueNm * NM_TO_IN_LB;

  const totalPushForceN = (motorCount * wheelTorqueNm) / wheelRadiusMeters;
  const totalPushForceLbf = totalPushForceN * NEWTONS_TO_LBF;

  const massKg = massLbs * LBS_TO_KG;
  const motorAccelMps2 = (totalPushForceN * efficiency) / massKg;
  const tractionLimitMps2 = mu * GRAVITY_MPS2;

  const motorLimitedAccelInPerSec2 = motorAccelMps2 * METERS_TO_INCHES;
  const tractionLimitedAccelInPerSec2 = tractionLimitMps2 * METERS_TO_INCHES;
  const maxLinearAccelInPerSec2 = Math.min(
    motorLimitedAccelInPerSec2,
    tractionLimitedAccelInPerSec2,
  );

  return {
    gearRatio,
    wheelRpm,
    wheelCircumferenceCm: wheelCircMeters * 100,
    freeSpeedInPerSec,
    freeSpeedFtPerSec,
    freeSpeedMps,
    freeSpeedKph,
    freeSpeedMph,
    realisticSpeedInPerSec,
    realisticSpeedKph,
    realisticSpeedMph,
    motorStallTorqueNm,
    wheelTorqueNm,
    wheelTorqueInLb,
    totalPushForceN,
    totalPushForceLbf,
    motorLimitedAccelInPerSec2,
    tractionLimitedAccelInPerSec2,
    maxLinearAccelInPerSec2,
    maxCentripetalAccelInPerSec2: tractionLimitedAccelInPerSec2,
  };
}
