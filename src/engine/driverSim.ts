import {
  OVERRIDE_CUPS,
  OVERRIDE_GOALS,
  OVERRIDE_LOADERS,
  OVERRIDE_PINS,
  OVERRIDE_TOGGLES,
} from './fieldLayout.ts';
import { normalizeHeadingDeg } from './spline.ts';
import type { DrivetrainConfig } from './types.ts';

export type DriveBaseKind = 'tank' | 'x-drive';
export type WheelSetupKind = 'all-omni' | 'traction-mid' | 'high-grip';
export type MechanismKind = 'claw-cascade' | 'stacker' | 'toggle-arm' | 'midfield-wedge';
export type ChassisFinish = 'silver' | 'graphite' | 'blue' | 'red' | 'violet' | 'gold';
export type ControlScheme = 'split-arcade' | 'tank' | 'single-arcade';
export type DriveCurveKind = 'linear' | 'cubic' | 'vex-expo';
export type BrakeMode = 'coast' | 'brake' | 'hold';
export type CameraStation = 'red-station' | 'blue-station' | 'audience';
export type EyeHeightPreset = 'standard' | 'tall' | 'bleacher';
export type PracticeTimerMode = 'free' | 'match' | 'skills';
export type PinHalfColor = 'yellow' | 'red' | 'blue';

export interface PracticeRobotConfig {
  id: string;
  name: string;
  description: string;
  driveBase: DriveBaseKind;
  wheelRpm: 200 | 300 | 360 | 450 | 600;
  wheelDiameterIn: 2.75 | 3.25 | 4.0;
  wheelSetup: WheelSetupKind;
  mechanism: MechanismKind;
  widthIn: number;
  lengthIn: number;
  massLbs: number;
  finish: ChassisFinish;
  alliance: 'red' | 'blue';
}

export interface ControllerTuning {
  controlScheme: ControlScheme;
  deadzone: number;
  turnSensitivity: number;
  driveCurve: DriveCurveKind;
  brakeMode: BrakeMode;
}

export interface DriverInput {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  intake: boolean;
  outtake: boolean;
  score: boolean;
  flipToggle: boolean;
  liftUp: boolean;
  liftDown: boolean;
}

export interface SimPiece {
  id: string;
  kind: 'cup' | 'pin';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  cupOrientation?: 'gray-up' | 'clear-up';
  /** Top half color of a Pin when standing / placed (legacy alias: pinColor). */
  pinColor?: PinHalfColor;
  /** Bottom half color of a Pin when standing / placed (SC2/SC3 two-half scoring). */
  pinBottomColor?: PinHalfColor;
  pinOuterColor?: 'red' | 'blue';
  horizontalAngleDeg?: 0 | 90 | 180 | 270;
  stackedOnGoalId: string | null;
  /** 1-based level in the Goal stack (1 = bottom Pin, 2 = Cup on Pin, 3 = Pin in Cup, ...). */
  stackLevel: number;
  heldByRobot: boolean;
}

export interface SimToggleState {
  id: string;
  x: number;
  y: number;
  orientation: 'horizontal' | 'vertical';
  allianceSide: 'red' | 'blue';
  lengthIn: number;
  state: 'yellow' | 'red' | 'blue';
  /** True while the robot is physically touching this Toggle (SC4: invalidates ownership until released). */
  touchingRobot: boolean;
  /** Debounce timer so a single physical bump does not oscillate the passive toggle. */
  contactCooldownSec: number;
}

export interface SimRobotState {
  x: number;
  y: number;
  headingDeg: number;
  vx: number;
  vy: number;
  omegaDegPerSec: number;
  liftHeightIn: number;
  /** 0 = Floor, 1 = Alliance Goal / Stage 1, 2 = Short Neutral / Stage 2, 3 = Tall / High Stack Stage 3. */
  liftTargetLevel: 0 | 1 | 2 | 3;
  /** 0 = clamped closed, 1 = wide open (used by the real claw mechanism). */
  clawOpen: number;
  intakeSpin: number;
  heldPinId: string | null;
  heldCupId: string | null;
  wheelSpinRad: number;
}

export interface OverrideScoreBreakdown {
  redTotal: number;
  blueTotal: number;
  /** Count of visible Scored Red Pin Halves (5 pts each). */
  redPins: number;
  /** Count of visible Scored Blue Pin Halves (5 pts each). */
  bluePins: number;
  /** Count of visible Scored Yellow Pin Halves owned by Red (10 pts each). */
  redOwnedYellow: number;
  /** Count of visible Scored Yellow Pin Halves owned by Blue (10 pts each). */
  blueOwnedYellow: number;
  redMidfieldBonus: number;
  blueMidfieldBonus: number;
  inMidfield: boolean;
  /** Total Placed pieces (Pins + Cups) currently stacked on Goals. */
  totalStackedPieces: number;
}

export interface DriverSimState {
  robot: SimRobotState;
  pieces: SimPiece[];
  toggles: SimToggleState[];
  timerMode: PracticeTimerMode;
  timeRemainingSec: number;
  elapsedSec: number;
  timerRunning: boolean;
  lastActionNote: string;
  actionCooldownSec: number;
}

export const PRACTICE_ROBOT_PRESETS: ReadonlyArray<PracticeRobotConfig> = [
  {
    id: 'claw-cascade-pro',
    name: 'Claw + 3-Stage Cascade',
    description:
      'Detailed 360 RPM competition build with a dual-jaw claw, 3-stage telescoping cascade lift, and passive wall-toggle bumpers.',
    driveBase: 'tank',
    wheelRpm: 360,
    wheelDiameterIn: 3.25,
    wheelSetup: 'traction-mid',
    mechanism: 'claw-cascade',
    widthIn: 16.0,
    lengthIn: 16.5,
    massLbs: 15.5,
    finish: 'silver',
    alliance: 'red',
  },
  {
    id: 'all-around-stacker',
    name: 'All-Around Stacker',
    description: 'Balanced 360 RPM 3.25" all-omni build with a twin-tower pin & cup lift.',
    driveBase: 'tank',
    wheelRpm: 360,
    wheelDiameterIn: 3.25,
    wheelSetup: 'all-omni',
    mechanism: 'stacker',
    widthIn: 15.5,
    lengthIn: 15.5,
    massLbs: 14.5,
    finish: 'graphite',
    alliance: 'red',
  },
  {
    id: 'speed-rush',
    name: 'Speed Rush Bot',
    description: 'Nimble 450 RPM 2.75" chassis with a front toggle bumper bar.',
    driveBase: 'tank',
    wheelRpm: 450,
    wheelDiameterIn: 2.75,
    wheelSetup: 'all-omni',
    mechanism: 'toggle-arm',
    widthIn: 14.5,
    lengthIn: 15.0,
    massLbs: 12.5,
    finish: 'blue',
    alliance: 'blue',
  },
  {
    id: 'midfield-tank',
    name: 'Midfield Heavy Tank',
    description: 'Low-CG 300 RPM traction-center tank built to hold the Midfield.',
    driveBase: 'tank',
    wheelRpm: 300,
    wheelDiameterIn: 3.25,
    wheelSetup: 'traction-mid',
    mechanism: 'midfield-wedge',
    widthIn: 17.5,
    lengthIn: 17.5,
    massLbs: 17.5,
    finish: 'red',
    alliance: 'red',
  },
  {
    id: 'x-drive-holonomic',
    name: 'X-Drive Holonomic',
    description: '45° omni X-drive with a 3-stage cascade claw for instant lateral alignment.',
    driveBase: 'x-drive',
    wheelRpm: 360,
    wheelDiameterIn: 3.25,
    wheelSetup: 'high-grip',
    mechanism: 'claw-cascade',
    widthIn: 16.0,
    lengthIn: 16.0,
    massLbs: 14.5,
    finish: 'violet',
    alliance: 'red',
  },
];

export const DEFAULT_CONTROLLER_TUNING: ControllerTuning = {
  controlScheme: 'split-arcade',
  deadzone: 0.08,
  turnSensitivity: 0.9,
  driveCurve: 'vex-expo',
  brakeMode: 'brake',
};

const LIFT_LEVEL_HEIGHTS: Record<0 | 1 | 2 | 3, number> = {
  0: 0,
  1: 5.5,
  2: 12.5,
  3: 22.0,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function nearestWheelRpm(raw: number): 200 | 300 | 360 | 450 | 600 {
  const options: ReadonlyArray<200 | 300 | 360 | 450 | 600> = [200, 300, 360, 450, 600];
  let best = options[0];
  let bestErr = Math.abs(raw - best);
  for (const opt of options) {
    const err = Math.abs(raw - opt);
    if (err < bestErr) {
      bestErr = err;
      best = opt;
    }
  }
  return best;
}

export function robotFromDrivetrainConfig(
  dt: DrivetrainConfig,
  alliance: 'red' | 'blue',
): PracticeRobotConfig {
  const wheelRpm = nearestWheelRpm(dt.cartridgeRpm * (dt.drivingTeeth / Math.max(1, dt.drivenTeeth)));
  const wheelDiameterIn: 2.75 | 3.25 | 4.0 =
    dt.wheelDiameterIn <= 2.9 ? 2.75 : dt.wheelDiameterIn <= 3.5 ? 3.25 : 4.0;
  return {
    id: 'custom-drivetrain',
    name: dt.robotName || 'Custom Build',
    description: `Synced from Drivetrain tab (${Math.round(wheelRpm)} RPM, ${wheelDiameterIn}" wheels).`,
    driveBase: 'tank',
    wheelRpm,
    wheelDiameterIn,
    wheelSetup: dt.lateralFrictionMu >= 0.95 ? 'high-grip' : 'all-omni',
    mechanism: 'claw-cascade',
    widthIn: clamp(Math.round(dt.robotWidthIn * 2) / 2, 13, 18),
    lengthIn: clamp(Math.round(dt.robotLengthIn * 2) / 2, 13, 18),
    massLbs: clamp(dt.robotMassLbs, 9, 22),
    finish: alliance === 'blue' ? 'blue' : 'red',
    alliance,
  };
}

export function applyDeadzoneAndCurve(
  raw: number,
  deadzone: number,
  curve: DriveCurveKind,
): number {
  const clamped = clamp(raw, -1, 1);
  const dz = clamp(deadzone, 0, 0.35);
  const abs = Math.abs(clamped);
  if (abs <= dz) return 0;

  const sign = clamped >= 0 ? 1 : -1;
  const norm = (abs - dz) / Math.max(1e-6, 1 - dz);

  if (curve === 'linear') {
    return sign * norm;
  }
  if (curve === 'cubic') {
    return sign * (norm * norm * norm);
  }
  // Smooth VEX-style exponential response curve preserving low-speed precision
  const expo = 0.25 * norm + 0.75 * norm * norm * norm;
  return sign * expo;
}

export function isPointInMidfield(x: number, y: number): boolean {
  return Math.abs(x) + Math.abs(y) <= 24;
}

export function goalHeightIn(kind: string): number {
  if (kind === 'neutral-tall') return 8.77;
  if (kind === 'neutral-short') return 5.77;
  return 3.25;
}

/**
 * Computes the physical Z base height for a piece at a 1-based stack level on a Goal.
 * Level 1 = Pin nested into Goal opening; Level 2 = Cup nested over Pin 1;
 * Level 3 = Pin nested into Cup 2; Level 4 = Cup nested over Pin 3; etc.
 */
export function computeGoalStackZ(goalKind: string, stackLevel: number, pieceKind: 'pin' | 'cup'): number {
  const baseH = goalHeightIn(goalKind);
  const pairIdx = Math.floor((Math.max(1, stackLevel) - 1) / 2);
  if (pieceKind === 'pin') {
    // Bottom half nests ~1.9" inside the Goal or Cup below, exposing the upper half cleanly above
    return Math.max(0.5, baseH - 1.9 + pairIdx * 6.3);
  }
  // Cup nests over the Pin directly below it
  return baseH + 1.25 + pairIdx * 6.3;
}

function goalIdToToggleId(goalId: string, gx: number, gy: number): string | null {
  if (goalId === 'goal-neutral-center') return null;
  if (gy > Math.abs(gx)) return 'toggle-north';
  if (gy < -Math.abs(gx)) return 'toggle-south';
  if (gx < -Math.abs(gy)) return 'toggle-west';
  return 'toggle-east';
}

/**
 * Finds the nearest Goal within scoring reach of the robot's front claw / intake.
 * Shared by both simulation scoring and 3D target ring rendering.
 */
export function findTargetGoalForRobot(
  robot: SimRobotState,
  robotCfg: PracticeRobotConfig,
): (typeof OVERRIDE_GOALS)[number] | null {
  const rad = (robot.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const halfL = robotCfg.lengthIn / 2;
  const clawReach = robotCfg.mechanism === 'claw-cascade' ? halfL + 4.5 : halfL + 2.5;
  const frontX = robot.x + fx * clawReach;
  const frontY = robot.y + fy * clawReach;

  let bestGoal: (typeof OVERRIDE_GOALS)[number] | null = null;
  let bestScore = Infinity;

  for (const g of OVERRIDE_GOALS) {
    const distFromFront = Math.hypot(g.x - frontX, g.y - frontY);
    const distFromCenter = Math.hypot(g.x - robot.x, g.y - robot.y);
    const maxCenterReach = halfL + g.widthIn * 0.5 + 13.5;
    if (distFromFront <= 18.5 && distFromCenter <= maxCenterReach) {
      if (distFromFront < bestScore) {
        bestScore = distFromFront;
        bestGoal = g;
      }
    }
  }
  return bestGoal;
}

/**
 * Computes live VEX V5RC Override score per Game Manual v2.2 rules <SC2>, <SC3>, <SC4>, <SC5>:
 * - A Pin is Placed when nested in a Goal, or in a Cup nested on another Placed Pin (Pin→Cup→Pin→Cup).
 * - Each VISIBLE half of a Placed Pin scores:
 *   - Bottom half of Level 1 Pin is nested inside the opaque Goal → hidden.
 *   - Pin half inside a Cup's opaque (gray) half → hidden; inside a Cup's transparent (clear) half → visible.
 *   - Exposed top half of the topmost Pin → visible.
 * - Alliance-colored visible half = 5 pts.
 * - Yellow visible half = 10 pts if Owned (Quadrant Toggle set to alliance color & NOT touched by robot,
 *   or Midfield Goal owned by alliance with more robots in Midfield).
 * - Robot in Midfield = 8 pts.
 */
export function computeOverrideScore(
  state: DriverSimState,
  robotCfg: PracticeRobotConfig,
): OverrideScoreBreakdown {
  const inMidfield = isPointInMidfield(state.robot.x, state.robot.y);
  const toggleMap = new Map(state.toggles.map((t) => [t.id, t]));
  const goalMap = new Map(OVERRIDE_GOALS.map((g) => [g.id, g]));

  // Group stacked pieces per goal in ascending stackLevel order
  const stacksByGoal = new Map<string, SimPiece[]>();
  let totalStackedPieces = 0;

  for (const piece of state.pieces) {
    if (!piece.stackedOnGoalId || piece.heldByRobot) continue;
    totalStackedPieces++;
    const arr = stacksByGoal.get(piece.stackedOnGoalId);
    if (arr) arr.push(piece);
    else stacksByGoal.set(piece.stackedOnGoalId, [piece]);
  }

  let redPins = 0;
  let bluePins = 0;
  let redOwnedYellow = 0;
  let blueOwnedYellow = 0;

  const awardHalf = (color: PinHalfColor, owner: 'red' | 'blue' | 'none') => {
    if (color === 'red') redPins++;
    else if (color === 'blue') bluePins++;
    else if (color === 'yellow') {
      if (owner === 'red') redOwnedYellow++;
      else if (owner === 'blue') blueOwnedYellow++;
    }
  };

  for (const [goalId, stack] of stacksByGoal.entries()) {
    const goal = goalMap.get(goalId);
    if (!goal) continue;
    stack.sort((a, b) => a.stackLevel - b.stackLevel);

    // Determine yellow ownership for this goal per <SC4>/<SC5>
    let yellowOwner: 'red' | 'blue' | 'none' = 'none';
    const toggleId = goalIdToToggleId(goal.id, goal.x, goal.y);
    if (toggleId === null) {
      if (inMidfield) yellowOwner = robotCfg.alliance;
    } else {
      const toggle = toggleMap.get(toggleId);
      // <SC4>: Toggle only counts as Set when not touched by a robot
      if (toggle && !toggle.touchingRobot && (toggle.state === 'red' || toggle.state === 'blue')) {
        yellowOwner = toggle.state;
      }
    }

    // Walk valid alternating chain: Pin -> Cup -> Pin -> Cup...
    let expectKind: 'pin' | 'cup' = 'pin';
    for (let i = 0; i < stack.length; i++) {
      const piece = stack[i];
      if (piece.kind !== expectKind) break;
      expectKind = expectKind === 'pin' ? 'cup' : 'pin';

      if (piece.kind !== 'pin') continue;

      const topColor: PinHalfColor = piece.pinColor ?? 'yellow';
      const bottomColor: PinHalfColor = piece.pinBottomColor ?? topColor;

      // Bottom half visibility:
      // - i === 0: nested inside Goal (opaque) -> NOT visible
      // - i > 0: nested in top half of Cup at stack[i - 1] -> visible iff cup is 'clear-up'
      if (i > 0) {
        const cupBelow = stack[i - 1];
        if (cupBelow.kind === 'cup' && cupBelow.cupOrientation === 'clear-up') {
          awardHalf(bottomColor, yellowOwner);
        }
      }

      // Top half visibility:
      // - No piece above: exposed -> visible
      // - Cup above at stack[i + 1]: nested in bottom half of that Cup -> visible iff cup is 'gray-up' (clear half is on bottom)
      const pieceAbove = i + 1 < stack.length ? stack[i + 1] : null;
      if (!pieceAbove) {
        awardHalf(topColor, yellowOwner);
      } else if (pieceAbove.kind === 'cup' && pieceAbove.cupOrientation === 'gray-up') {
        awardHalf(topColor, yellowOwner);
      }
    }
  }

  const redMidfieldBonus = inMidfield && robotCfg.alliance === 'red' ? 8 : 0;
  const blueMidfieldBonus = inMidfield && robotCfg.alliance === 'blue' ? 8 : 0;

  return {
    redPins,
    bluePins,
    redOwnedYellow,
    blueOwnedYellow,
    redMidfieldBonus,
    blueMidfieldBonus,
    redTotal: redPins * 5 + redOwnedYellow * 10 + redMidfieldBonus,
    blueTotal: bluePins * 5 + blueOwnedYellow * 10 + blueMidfieldBonus,
    inMidfield,
    totalStackedPieces,
  };
}

export function createInitialDriverSimState(
  robotCfg: PracticeRobotConfig,
  timerMode: PracticeTimerMode = 'free',
): DriverSimState {
  const pieces: SimPiece[] = [];

  for (const cup of OVERRIDE_CUPS) {
    pieces.push({
      id: cup.id,
      kind: 'cup',
      x: cup.x,
      y: cup.y,
      z: 0,
      vx: 0,
      vy: 0,
      cupOrientation: cup.orientation,
      stackedOnGoalId: null,
      stackLevel: 0,
      heldByRobot: false,
    });
  }

  for (const pin of OVERRIDE_PINS) {
    if (pin.matchOnly && timerMode === 'skills') continue;
    const goalMatch =
      pin.matchOnly && OVERRIDE_GOALS.find((g) => Math.hypot(g.x - pin.x, g.y - pin.y) < 0.5);

    let pinTop: PinHalfColor = 'yellow';
    let pinBottom: PinHalfColor = 'yellow';
    if (pin.orientation.kind === 'standing') {
      pinTop = pin.orientation.topColor;
      // Midfield diamond vertices are two-tone Red/Blue pins
      if (pinTop === 'red') pinBottom = 'blue';
      else if (pinTop === 'blue') pinBottom = 'red';
      else pinBottom = 'yellow';
    } else {
      // Cross-cluster horizontal pins have one alliance half + one yellow half
      pinTop = pin.orientation.outerColor;
      pinBottom = pin.orientation.innerColor;
    }

    pieces.push({
      id: pin.id,
      kind: 'pin',
      x: pin.x,
      y: pin.y,
      z: goalMatch ? computeGoalStackZ(goalMatch.kind, 1, 'pin') : 0,
      vx: 0,
      vy: 0,
      pinColor: pinTop,
      pinBottomColor: pinBottom,
      pinOuterColor:
        pin.orientation.kind === 'horizontal' ? pin.orientation.outerColor : undefined,
      horizontalAngleDeg:
        pin.orientation.kind === 'horizontal' ? pin.orientation.angleDeg : undefined,
      stackedOnGoalId: goalMatch ? goalMatch.id : null,
      stackLevel: goalMatch ? 1 : 0,
      heldByRobot: false,
    });
  }

  const toggles: SimToggleState[] = OVERRIDE_TOGGLES.map((t) => ({
    id: t.id,
    x: t.x,
    y: t.y,
    orientation: t.orientation,
    allianceSide: t.allianceSide,
    lengthIn: t.lengthIn,
    state: 'yellow',
    touchingRobot: false,
    contactCooldownSec: 0,
  }));

  const isRed = robotCfg.alliance === 'red';
  const startPose = isRed
    ? { x: -62, y: -36, headingDeg: 90 }
    : { x: 62, y: 36, headingDeg: 270 };

  const duration = timerMode === 'match' ? 105 : timerMode === 'skills' ? 60 : 0;

  return {
    robot: {
      ...startPose,
      vx: 0,
      vy: 0,
      omegaDegPerSec: 0,
      liftHeightIn: 0,
      liftTargetLevel: 0,
      clawOpen: 0.75,
      intakeSpin: 0,
      heldPinId: null,
      heldCupId: null,
      wheelSpinRad: 0,
    },
    pieces,
    toggles,
    timerMode,
    timeRemainingSec: duration,
    elapsedSec: 0,
    timerRunning: false,
    lastActionNote: `Parked at ${isRed ? 'Red' : 'Blue'} Station. Grab a Pin & Cup and stack them on a Goal!`,
    actionCooldownSec: 0,
  };
}

function isRobotTouchingToggle(
  robot: SimRobotState,
  extX: number,
  extY: number,
  toggle: SimToggleState,
  contactPadIn: number,
): boolean {
  const halfSpan = toggle.lengthIn / 2 + 1.5;
  if (toggle.orientation === 'horizontal') {
    // North (y = +72) or South (y = -72) wall
    const distToWall = Math.abs(toggle.y - robot.y) - extY;
    const alongWall = Math.abs(robot.x - toggle.x);
    return distToWall <= contactPadIn && alongWall <= halfSpan;
  }
  // West (x = -72) or East (x = +72) wall
  const distToWall = Math.abs(toggle.x - robot.x) - extX;
  const alongWall = Math.abs(robot.y - toggle.y);
  return distToWall <= contactPadIn && alongWall <= halfSpan;
}

export function stepDriverSim(
  state: DriverSimState,
  input: DriverInput,
  robotCfg: PracticeRobotConfig,
  tuning: ControllerTuning,
  rawDtSec: number,
): DriverSimState {
  const dt = clamp(rawDtSec, 0.001, 0.05);
  const robot = { ...state.robot };
  let pieces = state.pieces;
  let toggles = state.toggles;
  let lastActionNote = state.lastActionNote;
  let cooldown = Math.max(0, state.actionCooldownSec - dt);
  let timerRunning = state.timerRunning;
  let timeRemainingSec = state.timeRemainingSec;
  const elapsedSec = state.elapsedSec + dt;

  if (timerRunning && state.timerMode !== 'free') {
    timeRemainingSec = Math.max(0, timeRemainingSec - dt);
    if (timeRemainingSec <= 0) {
      timerRunning = false;
      lastActionNote = 'Timer ended — check your final score!';
    }
  }

  // Compute physical speed ceilings from wheel RPM & diameter
  const efficiency = robotCfg.wheelSetup === 'high-grip' ? 0.85 : robotCfg.wheelSetup === 'traction-mid' ? 0.83 : 0.8;
  const massFactor = clamp(15 / Math.max(9, robotCfg.massLbs), 0.78, 1.15);
  const maxLinSpeed = ((robotCfg.wheelRpm * Math.PI * robotCfg.wheelDiameterIn) / 60) * efficiency;
  const maxTurnDegPerSec = (165 + (robotCfg.wheelRpm - 200) * 0.34) * tuning.turnSensitivity * massFactor;

  const lx = applyDeadzoneAndCurve(input.leftX, tuning.deadzone, tuning.driveCurve);
  const ly = applyDeadzoneAndCurve(input.leftY, tuning.deadzone, tuning.driveCurve);
  const rx = applyDeadzoneAndCurve(input.rightX, tuning.deadzone, tuning.driveCurve);
  const ry = applyDeadzoneAndCurve(input.rightY, tuning.deadzone, tuning.driveCurve);

  let fwdCmd = 0;
  let strafeCmd = 0;
  let turnCmd = 0;

  if (tuning.controlScheme === 'split-arcade') {
    fwdCmd = ly;
    turnCmd = rx;
    strafeCmd = robotCfg.driveBase === 'x-drive' ? lx : 0;
  } else if (tuning.controlScheme === 'tank') {
    fwdCmd = (ly + ry) / 2;
    turnCmd = (ly - ry) / 2;
    strafeCmd = 0;
  } else {
    fwdCmd = ly;
    turnCmd = lx;
    strafeCmd = 0;
  }

  const rad = (robot.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const rgtX = Math.cos(rad);
  const rgtY = -Math.sin(rad);

  const mag = Math.hypot(fwdCmd, strafeCmd);
  const scaledFwd = mag > 1 ? fwdCmd / mag : fwdCmd;
  const scaledStrafe = mag > 1 ? strafeCmd / mag : strafeCmd;

  const targetVx = (fx * scaledFwd + rgtX * scaledStrafe * 0.88) * maxLinSpeed;
  const targetVy = (fy * scaledFwd + rgtY * scaledStrafe * 0.88) * maxLinSpeed;
  const targetOmega = turnCmd * maxTurnDegPerSec;

  const hasMoveInput = mag > 0.01 || Math.abs(turnCmd) > 0.01;
  const brakeResp =
    tuning.brakeMode === 'hold'
      ? 18
      : tuning.brakeMode === 'brake'
        ? 11
        : 3.8;
  const driveResp = (robotCfg.wheelSetup === 'all-omni' ? 7.5 : 10.5) * massFactor;
  const resp = hasMoveInput ? driveResp : brakeResp;
  const alpha = 1 - Math.exp(-resp * dt);

  const vFwd = robot.vx * fx + robot.vy * fy;
  const vLat = robot.vx * rgtX + robot.vy * rgtY;
  const latGrip =
    robotCfg.driveBase === 'x-drive'
      ? alpha
      : 1 - Math.exp(-(robotCfg.wheelSetup === 'all-omni' ? 5.5 : 13.0) * dt);
  const tFwd = targetVx * fx + targetVy * fy;
  const tLat = targetVx * rgtX + targetVy * rgtY;
  const nextFwd = vFwd + (tFwd - vFwd) * alpha;
  const nextLat = vLat + (tLat - vLat) * latGrip;

  robot.vx = fx * nextFwd + rgtX * nextLat;
  robot.vy = fy * nextFwd + rgtY * nextLat;
  robot.omegaDegPerSec +=
    (targetOmega - robot.omegaDegPerSec) *
    (1 - Math.exp(-(hasMoveInput ? 12 : brakeResp * 1.2) * dt));

  if (Math.hypot(robot.vx, robot.vy) < 0.05 && !hasMoveInput) {
    robot.vx = 0;
    robot.vy = 0;
  }
  if (Math.abs(robot.omegaDegPerSec) < 0.1 && Math.abs(turnCmd) < 0.01) {
    robot.omegaDegPerSec = 0;
  }

  // Save pre-clamp velocity so passive wall-toggle push detection knows if the robot is pushing into the wall
  const preWallVx = robot.vx;
  const preWallVy = robot.vy;

  robot.x += robot.vx * dt;
  robot.y += robot.vy * dt;
  robot.headingDeg = normalizeHeadingDeg(robot.headingDeg + robot.omegaDegPerSec * dt);
  robot.wheelSpinRad += (nextFwd / Math.max(1, robotCfg.wheelDiameterIn / 2)) * dt;

  // Perimeter wall collision using rotated half-extents
  const cRad = (robot.headingDeg * Math.PI) / 180;
  const halfL = robotCfg.lengthIn / 2;
  const halfW = robotCfg.widthIn / 2;
  const extX = Math.abs(Math.sin(cRad)) * halfL + Math.abs(Math.cos(cRad)) * halfW;
  const extY = Math.abs(Math.cos(cRad)) * halfL + Math.abs(Math.sin(cRad)) * halfW;
  const limitX = 72 - extX;
  const limitY = 72 - extY;
  if (robot.x < -limitX) {
    robot.x = -limitX;
    if (robot.vx < 0) robot.vx = 0;
  } else if (robot.x > limitX) {
    robot.x = limitX;
    if (robot.vx > 0) robot.vx = 0;
  }
  if (robot.y < -limitY) {
    robot.y = -limitY;
    if (robot.vy < 0) robot.vy = 0;
  } else if (robot.y > limitY) {
    robot.y = limitY;
    if (robot.vy > 0) robot.vy = 0;
  }

  // Push robot cleanly outside all 9 Goals
  const chassisRadius = Math.max(halfL, halfW) * 0.84;
  for (const goal of OVERRIDE_GOALS) {
    const dx = robot.x - goal.x;
    const dy = robot.y - goal.y;
    const dist = Math.hypot(dx, dy);
    const minDist = chassisRadius + goal.widthIn * 0.44;
    if (dist > 1e-4 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      robot.x = goal.x + nx * minDist;
      robot.y = goal.y + ny * minDist;
      const vn = robot.vx * nx + robot.vy * ny;
      if (vn < 0) {
        robot.vx -= vn * nx;
        robot.vy -= vn * ny;
      }
    }
  }

  // Push robot outside the 4 Match Loaders
  for (const loader of OVERRIDE_LOADERS) {
    const cx = loader.wall === 'left' ? loader.x + loader.depthIn / 2 : loader.x - loader.depthIn / 2;
    const dx = robot.x - cx;
    const dy = robot.y - loader.y;
    const dist = Math.hypot(dx, dy);
    const minDist = chassisRadius + loader.widthIn * 0.45;
    if (dist > 1e-4 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      robot.x = cx + nx * minDist;
      robot.y = loader.y + ny * minDist;
    }
  }

  // Lift / 3-Stage Cascade height control
  const maxLiftLevel: 2 | 3 = robotCfg.mechanism === 'claw-cascade' ? 3 : 2;
  if (input.liftUp && cooldown <= 0) {
    robot.liftTargetLevel = Math.min(maxLiftLevel, robot.liftTargetLevel + 1) as 0 | 1 | 2 | 3;
    cooldown = 0.2;
    const labels =
      robotCfg.mechanism === 'claw-cascade'
        ? ['Floor', 'Stage 1 (Alliance Goal)', 'Stage 2 (Short Goal)', 'Stage 3 (Tall / High Stack)']
        : ['Floor', 'Short Goal', 'Tall Midfield Goal', 'Tall Midfield Goal'];
    lastActionNote = `Cascade set to ${labels[robot.liftTargetLevel]}.`;
  } else if (input.liftDown && cooldown <= 0) {
    robot.liftTargetLevel = Math.max(0, robot.liftTargetLevel - 1) as 0 | 1 | 2 | 3;
    cooldown = 0.2;
    const labels =
      robotCfg.mechanism === 'claw-cascade'
        ? ['Floor', 'Stage 1 (Alliance Goal)', 'Stage 2 (Short Goal)', 'Stage 3 (Tall / High Stack)']
        : ['Floor', 'Short Goal', 'Tall Midfield Goal', 'Tall Midfield Goal'];
    lastActionNote = `Cascade set to ${labels[robot.liftTargetLevel]}.`;
  }
  const targetZ = LIFT_LEVEL_HEIGHTS[robot.liftTargetLevel];
  const liftSpeed = robotCfg.mechanism === 'claw-cascade' ? 11.5 : 9.0;
  robot.liftHeightIn += (targetZ - robot.liftHeightIn) * (1 - Math.exp(-liftSpeed * dt));

  // Claw open/close animation
  const holdingAny = Boolean(robot.heldPinId || robot.heldCupId);
  const targetClawOpen = input.outtake ? 1.0 : holdingAny ? 0.08 : input.intake ? 0.95 : 0.65;
  robot.clawOpen += (targetClawOpen - robot.clawOpen) * (1 - Math.exp(-16 * dt));

  // Updated forward unit vectors after heading step
  const nRad = (robot.headingDeg * Math.PI) / 180;
  const nfx = Math.sin(nRad);
  const nfy = Math.cos(nRad);
  const reachPad = robotCfg.mechanism === 'claw-cascade' ? 3.5 : 1.5;
  const frontX = robot.x + nfx * (halfL + reachPad);
  const frontY = robot.y + nfy * (halfL + reachPad);

  let piecesDirty = false;
  const clonePieces = () => {
    if (!piecesDirty) {
      pieces = pieces.map((p) => ({ ...p }));
      piecesDirty = true;
    }
  };

  // Intake / Claw grab (respects <SG6>: max 1 Pin + 1 Cup)
  if (input.intake) {
    robot.intakeSpin = (robot.intakeSpin + dt * 14) % (Math.PI * 2);
    if (!robot.heldPinId || !robot.heldCupId) {
      let bestIdx = -1;
      let bestDist = 15.5;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        if (p.heldByRobot || p.stackedOnGoalId) continue;
        if (p.kind === 'pin' && robot.heldPinId) continue;
        if (p.kind === 'cup' && robot.heldCupId) continue;
        const d = Math.hypot(p.x - frontX, p.y - frontY);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        clonePieces();
        const picked = pieces[bestIdx];
        picked.heldByRobot = true;
        picked.vx = 0;
        picked.vy = 0;
        picked.horizontalAngleDeg = undefined;
        if (picked.kind === 'pin') {
          robot.heldPinId = picked.id;
          const halvesLabel =
            picked.pinBottomColor && picked.pinBottomColor !== picked.pinColor
              ? `${picked.pinColor}/${picked.pinBottomColor}`
              : (picked.pinColor ?? 'yellow');
          lastActionNote = `Claw grabbed ${halvesLabel} Pin.`;
        } else {
          robot.heldCupId = picked.id;
          lastActionNote = `Claw grabbed ${picked.cupOrientation === 'clear-up' ? 'clear-up' : 'gray-up'} Cup.`;
        }
      } else if (cooldown <= 0) {
        // Check if near own alliance Match Loader to grab a match load Pin
        const nearOwnLoader = OVERRIDE_LOADERS.find(
          (l) => l.alliance === robotCfg.alliance && Math.hypot(l.x - robot.x, l.y - robot.y) < 22,
        );
        if (nearOwnLoader && !robot.heldPinId) {
          clonePieces();
          const newId = `ml-pin-${Math.round(elapsedSec * 1000)}`;
          pieces.push({
            id: newId,
            kind: 'pin',
            x: frontX,
            y: frontY,
            z: robot.liftHeightIn + 2.5,
            vx: 0,
            vy: 0,
            pinColor: robotCfg.alliance,
            pinBottomColor: 'yellow',
            stackedOnGoalId: null,
            stackLevel: 0,
            heldByRobot: true,
          });
          robot.heldPinId = newId;
          cooldown = 0.45;
          lastActionNote = `Match loaded ${robotCfg.alliance}/yellow Pin from Loader.`;
        }
      }
    }
  } else if (input.outtake && cooldown <= 0) {
    if (robot.heldPinId || robot.heldCupId) {
      clonePieces();
      for (const p of pieces) {
        if (p.id === robot.heldPinId || p.id === robot.heldCupId) {
          p.heldByRobot = false;
          p.x = clamp(frontX + nfx * 3.5, -69, 69);
          p.y = clamp(frontY + nfy * 3.5, -69, 69);
          p.z = 0;
          p.vx = nfx * 24 + robot.vx * 0.4;
          p.vy = nfy * 24 + robot.vy * 0.4;
        }
      }
      robot.heldPinId = null;
      robot.heldCupId = null;
      cooldown = 0.25;
      lastActionNote = 'Claw opened — released held piece.';
    }
  }

  // Score onto nearest Goal using official Override Pin -> Cup -> Pin -> Cup stacking (<SC2>)
  if (input.score && cooldown <= 0 && (robot.heldPinId || robot.heldCupId)) {
    const targetGoal = findTargetGoalForRobot(robot, robotCfg);
    if (targetGoal) {
      const existingStack = pieces
        .filter((p) => p.stackedOnGoalId === targetGoal.id && !p.heldByRobot)
        .sort((a, b) => a.stackLevel - b.stackLevel);
      const topPiece = existingStack.length > 0 ? existingStack[existingStack.length - 1] : null;
      // Empty goal needs a Pin; Goal with a Pin on top needs a Cup; Goal with a Cup on top needs a Pin
      const neededKind: 'pin' | 'cup' = !topPiece || topPiece.kind === 'cup' ? 'pin' : 'cup';
      const chosenId = neededKind === 'pin' ? robot.heldPinId : robot.heldCupId;

      if (chosenId) {
        clonePieces();
        const piece = pieces.find((p) => p.id === chosenId);
        if (piece) {
          const nextLevel = existingStack.length + 1;
          piece.heldByRobot = false;
          piece.stackedOnGoalId = targetGoal.id;
          piece.stackLevel = nextLevel;
          piece.x = targetGoal.x;
          piece.y = targetGoal.y;
          piece.z = computeGoalStackZ(targetGoal.kind, nextLevel, piece.kind);
          piece.vx = 0;
          piece.vy = 0;
          piece.horizontalAngleDeg = undefined;

          // Auto-match cascade stage height to the stack placement height
          const desiredLevel: 0 | 1 | 2 | 3 =
            piece.z >= 14
              ? maxLiftLevel
              : targetGoal.kind === 'neutral-tall' || piece.z >= 7
                ? (Math.min(maxLiftLevel, 2) as 2)
                : 1;
          robot.liftTargetLevel = desiredLevel;
          robot.clawOpen = 0.95;

          if (piece.id === robot.heldPinId) robot.heldPinId = null;
          if (piece.id === robot.heldCupId) robot.heldCupId = null;
          cooldown = 0.3;

          const goalLabel =
            targetGoal.kind === 'neutral-tall'
              ? 'Tall Midfield Goal'
              : targetGoal.kind.startsWith('alliance')
                ? 'Alliance Goal'
                : 'Short Neutral Goal';
          lastActionNote = `Placed ${
            piece.kind === 'pin' ? `${piece.pinColor ?? 'yellow'} Pin` : 'Cup'
          } on ${goalLabel} (Level ${nextLevel}).`;
        }
      } else {
        cooldown = 0.25;
        lastActionNote =
          neededKind === 'cup'
            ? 'This Goal already has a Pin on top — grab a Cup to stack higher!'
            : 'Place a Pin into this Goal first before adding a Cup.';
      }
    } else {
      // Gently set down in front of robot if not near any goal
      clonePieces();
      const targetId = robot.heldPinId ?? robot.heldCupId;
      const piece = pieces.find((p) => p.id === targetId);
      if (piece) {
        piece.heldByRobot = false;
        piece.x = clamp(frontX + nfx * 2, -69, 69);
        piece.y = clamp(frontY + nfy * 2, -69, 69);
        piece.z = 0;
        piece.vx = robot.vx * 0.2;
        piece.vy = robot.vy * 0.2;
        if (piece.id === robot.heldPinId) robot.heldPinId = null;
        if (piece.id === robot.heldCupId) robot.heldCupId = null;
        cooldown = 0.25;
        lastActionNote = 'Placed piece on floor (drive closer to a Goal to stack).';
      }
    }
  }

  // Passive Wall Toggles — NEVER auto-flip from proximity!
  // A Toggle only changes when the robot is physically touching the wall-mounted toggle
  // and either physically pushes into it or presses the Toggle action while in contact.
  const contactPad = robotCfg.mechanism === 'toggle-arm' ? 3.0 : 2.2;
  let togglesDirty = false;
  const nextToggles = toggles.map((t) => {
    const prevTouching = t.touchingRobot;
    const nextCd = Math.max(0, t.contactCooldownSec - dt);
    const touching = isRobotTouchingToggle(robot, extX, extY, t, contactPad);
    let nextState = t.state;
    let appliedCd = nextCd;

    // Velocity component pushing directly into this toggle's wall
    const pushIntoWall =
      t.orientation === 'horizontal'
        ? t.y > 0
          ? preWallVy
          : -preWallVy
        : t.x > 0
          ? preWallVx
          : -preWallVx;

    const physicalPushFlip = touching && !prevTouching && pushIntoWall > 6 && nextCd <= 0;
    const manualContactFlip = touching && input.flipToggle && cooldown <= 0 && nextCd <= 0;

    if (physicalPushFlip || manualContactFlip) {
      nextState = t.state === robotCfg.alliance ? 'yellow' : robotCfg.alliance;
      appliedCd = 0.65;
      cooldown = Math.max(cooldown, 0.35);
      const sideLabel = t.id.replace('toggle-', '').toUpperCase();
      lastActionNote = `Pushed ${sideLabel} Toggle → ${nextState.toUpperCase()} (back off to score per <SC4>).`;
    }

    if (
      touching !== prevTouching ||
      nextState !== t.state ||
      Math.abs(appliedCd - t.contactCooldownSec) > 1e-4
    ) {
      togglesDirty = true;
      return {
        ...t,
        state: nextState,
        touchingRobot: touching,
        contactCooldownSec: appliedCd,
      };
    }
    return t;
  });
  if (togglesDirty) {
    toggles = nextToggles;
  }

  // Update held piece positions & loose floor physics / chassis bumping
  const pushRadius = Math.max(halfL, halfW) * 0.78 + 1.4;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.heldByRobot) {
      const heldOffset =
        robotCfg.mechanism === 'claw-cascade'
          ? p.kind === 'cup'
            ? halfL + 3.2
            : halfL + 4.2
          : p.kind === 'cup'
            ? halfL + 1.2
            : halfL + 2.6;
      const heldZ = robot.liftHeightIn + (p.kind === 'pin' ? 3.2 : 1.4);
      if (
        Math.abs(p.x - (robot.x + nfx * heldOffset)) > 0.01 ||
        Math.abs(p.y - (robot.y + nfy * heldOffset)) > 0.01 ||
        Math.abs(p.z - heldZ) > 0.01
      ) {
        clonePieces();
        pieces[i].x = robot.x + nfx * heldOffset;
        pieces[i].y = robot.y + nfy * heldOffset;
        pieces[i].z = heldZ;
      }
      continue;
    }
    if (p.stackedOnGoalId) continue;

    // Bump loose floor pieces gently out of robot footprint
    const dx = p.x - robot.x;
    const dy = p.y - robot.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1e-4 && dist < pushRadius) {
      clonePieces();
      const nx = dx / dist;
      const ny = dy / dist;
      pieces[i].x = clamp(robot.x + nx * pushRadius, -70, 70);
      pieces[i].y = clamp(robot.y + ny * pushRadius, -70, 70);
      pieces[i].vx = nx * 16 + robot.vx * 0.55;
      pieces[i].vy = ny * 16 + robot.vy * 0.55;
    }

    if (Math.hypot(pieces[i].vx, pieces[i].vy) > 0.25) {
      clonePieces();
      const damp = Math.exp(-5.0 * dt);
      pieces[i].x = clamp(pieces[i].x + pieces[i].vx * dt, -70, 70);
      pieces[i].y = clamp(pieces[i].y + pieces[i].vy * dt, -70, 70);
      pieces[i].vx *= damp;
      pieces[i].vy *= damp;
      for (const g of OVERRIDE_GOALS) {
        const gdx = pieces[i].x - g.x;
        const gdy = pieces[i].y - g.y;
        const gd = Math.hypot(gdx, gdy);
        const minGd = g.widthIn * 0.5 + 1.5;
        if (gd > 1e-4 && gd < minGd) {
          pieces[i].x = g.x + (gdx / gd) * minGd;
          pieces[i].y = g.y + (gdy / gd) * minGd;
          pieces[i].vx *= -0.35;
          pieces[i].vy *= -0.35;
        }
      }
    }
  }

  return {
    robot,
    pieces,
    toggles,
    timerMode: state.timerMode,
    timeRemainingSec,
    elapsedSec,
    timerRunning,
    lastActionNote,
    actionCooldownSec: cooldown,
  };
}
