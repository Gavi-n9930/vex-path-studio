export type CartridgeRpm = 100 | 200 | 600;

export type MotorCount = 2 | 4 | 6 | 8;

export type WheelDiameterIn = 2.75 | 3.25 | 4.0 | 4.125;

export interface DrivetrainConfig {
  robotName: string;
  cartridgeRpm: CartridgeRpm;
  motorCount: MotorCount;
  drivingTeeth: number;
  drivenTeeth: number;
  wheelDiameterIn: WheelDiameterIn;
  trackWidthIn: number;
  robotLengthIn: number;
  robotWidthIn: number;
  robotMassLbs: number;
  /** Realistic efficiency factor under load (0.4 to 1.0, default 0.80 matching vex-speed-calc). */
  efficiency: number;
  /** Lateral & longitudinal tire-on-foam coefficient of friction. */
  lateralFrictionMu: number;
}

export interface DrivetrainMetrics {
  gearRatio: number;
  wheelRpm: number;
  wheelCircumferenceCm: number;
  freeSpeedInPerSec: number;
  freeSpeedFtPerSec: number;
  freeSpeedMps: number;
  freeSpeedKph: number;
  freeSpeedMph: number;
  realisticSpeedInPerSec: number;
  realisticSpeedKph: number;
  realisticSpeedMph: number;
  motorStallTorqueNm: number;
  wheelTorqueNm: number;
  wheelTorqueInLb: number;
  totalPushForceN: number;
  totalPushForceLbf: number;
  motorLimitedAccelInPerSec2: number;
  tractionLimitedAccelInPerSec2: number;
  maxLinearAccelInPerSec2: number;
  maxCentripetalAccelInPerSec2: number;
}

export interface Waypoint {
  id: string;
  label: string;
  /** Field X coordinate in inches (-72 = West wall, +72 = East wall). */
  x: number;
  /** Field Y coordinate in inches (-72 = South wall, +72 = North wall). */
  y: number;
  /** VEX compass heading in degrees (0 = +Y North, 90 = +X East, clockwise positive). */
  headingDeg: number;
  /** Incoming Bézier handle length in inches. */
  tangentIn: number;
  /** Outgoing Bézier handle length in inches. */
  tangentOut: number;
  /** When true, heading and handle lengths are computed smoothly from neighboring waypoints. */
  autoHeading: boolean;
  /** Maximum speed percentage along the segment ending at this waypoint (20..100). */
  maxSpeedPct: number;
  /** When true, the robot traverses the segment ending at this waypoint in reverse. */
  reverse: boolean;
  /** When true, the velocity profiler decelerates cleanly to 0 in/s at this waypoint. */
  stopHere: boolean;
}

export interface ResolvedWaypoint extends Waypoint {
  resolvedHeadingDeg: number;
  resolvedTangentIn: number;
  resolvedTangentOut: number;
}

export interface TrajectorySample {
  /** Cumulative arc length in inches. */
  s: number;
  /** Elapsed time in seconds. */
  t: number;
  x: number;
  y: number;
  /** Robot chassis front heading in VEX compass degrees (0 = +Y North, CW positive). */
  headingDeg: number;
  /** Signed path curvature in 1/in (positive = CCW left turn in standard +X/+Y math plane). */
  curvature: number;
  /** Signed linear velocity in in/s (negative while reversing). */
  linearVelocity: number;
  /** Non-negative chassis speed magnitude in in/s. */
  speed: number;
  /** Signed left-side wheel linear velocity in in/s. */
  leftWheelVel: number;
  /** Signed right-side wheel linear velocity in in/s. */
  rightWheelVel: number;
  /** Tangential acceleration in in/s². */
  acceleration: number;
  /** Lateral centripetal acceleration magnitude in Earth g's. */
  centripetalG: number;
  /** Index of the outgoing segment (0..waypoints.length - 2). */
  segmentIndex: number;
  reverse: boolean;
  wallCollision: boolean;
}

export interface TrajectoryResult {
  samples: TrajectorySample[];
  /** Arrival time in seconds at each waypoint index. */
  waypointTimes: number[];
  totalTimeSec: number;
  totalLengthIn: number;
  peakSpeedInPerSec: number;
  maxCurvature: number;
  collisionCount: number;
  firstCollisionTimeSec: number | null;
  withinMatchAuton: boolean;
  withinSkillsAuton: boolean;
  drivetrainMetrics: DrivetrainMetrics;
}

export type RoutineMode = 'match' | 'skills';
export type AllianceColor = 'red' | 'blue';

export interface Routine {
  id: string;
  name: string;
  mode: RoutineMode;
  alliance: AllianceColor;
  waypoints: Waypoint[];
}

export type ExportFormat = 'simplified-v5' | 'lemlib' | 'jar-vexcode' | 'json';

export interface ExportOptions {
  functionName: string;
  lookaheadIn: number;
  timeoutMs: number;
  includeComments: boolean;
}

export interface DrivetrainPreset {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  config: DrivetrainConfig;
}

export interface ProjectFile {
  version: 1;
  exportedAt: string;
  drivetrain: DrivetrainConfig;
  routine: Routine;
}
