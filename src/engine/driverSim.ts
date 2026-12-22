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
export type ToggleColorState = 'yellow' | 'red' | 'blue';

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
  flipClaw?: boolean;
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
  /** Top half color of a Pin when standing / placed. */
  pinColor?: PinHalfColor;
  /** Bottom half color of a Pin when standing / placed (SC2/SC3 two-half scoring). */
  pinBottomColor?: PinHalfColor;
  pinOuterColor?: 'red' | 'blue';
  horizontalAngleDeg?: 0 | 90 | 180 | 270;
  stackedOnGoalId: string | null;
  /** 1-based level in the Goal stack (1 = bottom Pin, 2 = Cup on Pin, 3 = Pin in Cup, ...). */
  stackLevel: number;
  /** If a standing floor Pin starts nested on top of a floor Cup, tracks that Cup's ID so they never clip inside each other. */
  restingOnCupId: string | null;
  heldByRobot: boolean;
}

export interface SimToggleState {
  id: string;
  x: number;
  y: number;
  orientation: 'horizontal' | 'vertical';
  allianceSide: 'red' | 'blue';
  lengthIn: number;
  state: ToggleColorState;
  /** True while the robot is physically touching this Toggle (SC4: invalidates ownership until released). */
  touchingRobot: boolean;
  /** Debounce timer so a single physical bump does not rapid-spin the passive toggle. */
  contactCooldownSec: number;
}

export interface MatchLoaderSupply {
  redPins: number;
  redCups: number;
  bluePins: number;
  blueCups: number;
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
  /** True when the motorized 180° flipping wrist is inverted (Pin on bottom / Cup on top). */
  clawFlipped: boolean;
  /** Smoothly interpolated wrist rotation angle in degrees (0° normal -> 180° inverted). */
  clawFlipAngleDeg: number;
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
  loaderSupply: MatchLoaderSupply;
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

const TOGGLE_CYCLE: ReadonlyArray<ToggleColorState> = ['yellow', 'red', 'blue'];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function nextToggleState(current: ToggleColorState, reverse = false): ToggleColorState {
  const idx = TOGGLE_CYCLE.indexOf(current);
  const delta = reverse ? -1 : 1;
  return TOGGLE_CYCLE[(idx + delta + TOGGLE_CYCLE.length) % TOGGLE_CYCLE.length];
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
    return Math.max(0.5, baseH - 1.9 + pairIdx * 6.3);
  }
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
 * Exact Oriented Bounding Box (OBB) vs Circle collision resolution.
 * Prevents the robot chassis from penetrating ANY part of a Goal or Match Loader
 * from the front, rear, sides, or 45° corners.
 */
function resolveObbCircleCollision(
  robot: SimRobotState,
  halfW: number,
  halfL: number,
  obsX: number,
  obsY: number,
  obsRadius: number,
): void {
  const rad = (robot.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const rx = Math.cos(rad);
  const ry = -Math.sin(rad);

  const dx = obsX - robot.x;
  const dy = obsY - robot.y;
  const localR = dx * rx + dy * ry;
  const localF = dx * fx + dy * fy;

  const clampedR = clamp(localR, -halfW, halfW);
  const clampedF = clamp(localF, -halfL, halfL);

  const offR = localR - clampedR;
  const offF = localF - clampedF;
  const dist = Math.hypot(offR, offF);

  if (dist >= obsRadius) return;

  let pushLocalR = 0;
  let pushLocalF = 0;
  let penetration = 0;

  if (dist > 1e-5) {
    // Obstacle center is outside the robot OBB; push robot away along shortest axis
    penetration = obsRadius - dist + 0.02;
    pushLocalR = -(offR / dist);
    pushLocalF = -(offF / dist);
  } else {
    // Obstacle center is inside the robot OBB; push out through nearest face
    const penR = halfW - Math.abs(localR) + obsRadius;
    const penF = halfL - Math.abs(localF) + obsRadius;
    if (penR < penF) {
      penetration = penR + 0.02;
      pushLocalR = localR >= 0 ? -1 : 1;
    } else {
      penetration = penF + 0.02;
      pushLocalF = localF >= 0 ? -1 : 1;
    }
  }

  const worldNx = rx * pushLocalR + fx * pushLocalF;
  const worldNy = ry * pushLocalR + fy * pushLocalF;
  robot.x += worldNx * penetration;
  robot.y += worldNy * penetration;

  const vn = robot.vx * worldNx + robot.vy * worldNy;
  if (vn < 0) {
    robot.vx -= vn * worldNx;
    robot.vy -= vn * worldNy;
  }
}

/**
 * Finds the nearest Goal directly in front of and right up against the robot's claw.
 * Requires close physical proximity AND facing alignment (strictly manual, no generous auto-snap).
 */
export function findTargetGoalForRobot(
  robot: SimRobotState,
  robotCfg: PracticeRobotConfig,
): (typeof OVERRIDE_GOALS)[number] | null {
  const rad = (robot.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const halfL = robotCfg.lengthIn / 2;
  const clawReach = robotCfg.mechanism === 'claw-cascade' ? halfL + 4.2 : halfL + 2.4;
  const frontX = robot.x + fx * clawReach;
  const frontY = robot.y + fy * clawReach;

  let bestGoal: (typeof OVERRIDE_GOALS)[number] | null = null;
  let bestDist = Infinity;

  for (const g of OVERRIDE_GOALS) {
    const dx = g.x - robot.x;
    const dy = g.y - robot.y;
    const distFromCenter = Math.hypot(dx, dy);
    if (distFromCenter < 1e-4) continue;
    const facingDot = (dx * fx + dy * fy) / distFromCenter;
    if (facingDot < 0.72) continue; // Must actually face the Goal (~44° cone)

    const distFromFront = Math.hypot(g.x - frontX, g.y - frontY);
    const maxCenterReach = halfL + g.widthIn * 0.56 + 5.5;
    if (distFromFront <= 7.8 && distFromCenter <= maxCenterReach) {
      if (distFromFront < bestDist) {
        bestDist = distFromFront;
        bestGoal = g;
      }
    }
  }
  return bestGoal;
}

/**
 * Finds an alliance Match Loader directly in front of and right up against the robot's claw.
 * In Skills mode (<RSC2>), only Red Loaders are active.
 */
export function findTargetLoaderForRobot(
  robot: SimRobotState,
  robotCfg: PracticeRobotConfig,
  timerMode: PracticeTimerMode,
): (typeof OVERRIDE_LOADERS)[number] | null {
  const rad = (robot.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const halfL = robotCfg.lengthIn / 2;
  const frontX = robot.x + fx * (halfL + 3.0);
  const frontY = robot.y + fy * (halfL + 3.0);

  let bestLoader: (typeof OVERRIDE_LOADERS)[number] | null = null;
  let bestDist = Infinity;

  for (const loader of OVERRIDE_LOADERS) {
    const allowedAlliance = timerMode === 'skills' ? 'red' : robotCfg.alliance;
    if (loader.alliance !== allowedAlliance) continue;
    const chuteX = loader.wall === 'left' ? loader.x + loader.depthIn : loader.x - loader.depthIn;
    const chuteY = loader.y;
    const dx = chuteX - robot.x;
    const dy = chuteY - robot.y;
    const distFromCenter = Math.hypot(dx, dy);
    if (distFromCenter < 1e-4) continue;
    const facingDot = (dx * fx + dy * fy) / distFromCenter;
    if (facingDot < 0.7) continue;

    const distFromFront = Math.hypot(chuteX - frontX, chuteY - frontY);
    if (distFromFront <= 8.5 && distFromCenter <= halfL + 7.5) {
      if (distFromFront < bestDist) {
        bestDist = distFromFront;
        bestLoader = loader;
      }
    }
  }
  return bestLoader;
}

/**
 * Computes live VEX V5RC Override score per Game Manual v2.2 rules <SC2>, <SC3>, <SC4>, <SC5>.
 */
export function computeOverrideScore(
  state: DriverSimState,
  robotCfg: PracticeRobotConfig,
): OverrideScoreBreakdown {
  const inMidfield = isPointInMidfield(state.robot.x, state.robot.y);
  const toggleMap = new Map(state.toggles.map((t) => [t.id, t]));
  const goalMap = new Map(OVERRIDE_GOALS.map((g) => [g.id, g]));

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

    let yellowOwner: 'red' | 'blue' | 'none' = 'none';
    const toggleId = goalIdToToggleId(goal.id, goal.x, goal.y);
    if (toggleId === null) {
      if (inMidfield) yellowOwner = robotCfg.alliance;
    } else {
      const toggle = toggleMap.get(toggleId);
      if (toggle && !toggle.touchingRobot && (toggle.state === 'red' || toggle.state === 'blue')) {
        yellowOwner = toggle.state;
      }
    }

    let expectKind: 'pin' | 'cup' = 'pin';
    for (let i = 0; i < stack.length; i++) {
      const piece = stack[i];
      if (piece.kind !== expectKind) break;
      expectKind = expectKind === 'pin' ? 'cup' : 'pin';

      if (piece.kind !== 'pin') continue;

      const topColor: PinHalfColor = piece.pinColor ?? 'yellow';
      const bottomColor: PinHalfColor = piece.pinBottomColor ?? topColor;

      if (i > 0) {
        const cupBelow = stack[i - 1];
        if (cupBelow.kind === 'cup' && cupBelow.cupOrientation === 'clear-up') {
          awardHalf(bottomColor, yellowOwner);
        }
      }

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
  const cupCoords = new Map<string, { id: string; x: number; y: number }>();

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
      restingOnCupId: null,
      heldByRobot: false,
    });
    cupCoords.set(`${cup.x.toFixed(1)},${cup.y.toFixed(1)}`, { id: cup.id, x: cup.x, y: cup.y });
  }

  for (const pin of OVERRIDE_PINS) {
    if (pin.matchOnly && timerMode === 'skills') continue;
    const goalMatch =
      pin.matchOnly && OVERRIDE_GOALS.find((g) => Math.hypot(g.x - pin.x, g.y - pin.y) < 0.5);
    // Check if this standing Pin starts nested ON TOP of a floor Cup (Appendix A)
    const cupBeneath =
      !goalMatch && pin.orientation.kind === 'standing'
        ? cupCoords.get(`${pin.x.toFixed(1)},${pin.y.toFixed(1)}`) ?? null
        : null;

    let pinTop: PinHalfColor = 'yellow';
    let pinBottom: PinHalfColor = 'yellow';
    if (pin.orientation.kind === 'standing') {
      pinTop = pin.orientation.topColor;
      if (pinTop === 'red') pinBottom = 'blue';
      else if (pinTop === 'blue') pinBottom = 'red';
      else pinBottom = 'yellow';
    } else {
      pinTop = pin.orientation.outerColor;
      pinBottom = pin.orientation.innerColor;
    }

    pieces.push({
      id: pin.id,
      kind: 'pin',
      x: pin.x,
      y: pin.y,
      // Elevate Pins that start nested on top of a floor Cup (z = 3.25) so they never clip inside the Cup!
      z: goalMatch ? computeGoalStackZ(goalMatch.kind, 1, 'pin') : cupBeneath ? 3.25 : 0,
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
      restingOnCupId: cupBeneath ? cupBeneath.id : null,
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

  // Official Game Manual v2.2 Match Load supply counts (<RSC4> for Skills, Field Overview for Match)
  const loaderSupply: MatchLoaderSupply =
    timerMode === 'skills'
      ? { redPins: 7, redCups: 7, bluePins: 0, blueCups: 0 }
      : { redPins: 11, redCups: 10, bluePins: 11, blueCups: 10 };

  const isRed = robotCfg.alliance === 'red';
  const startPose = isRed
    ? { x: -62, y: -36, headingDeg: 90 }
    : { x: 62, y: 36, headingDeg: 270 };

  // <SG5> & <RSC2>: Every Robot starts the Match with one alliance-colored/yellow Pin as a Preload
  const preloadColor: PinHalfColor = timerMode === 'skills' ? 'red' : robotCfg.alliance;
  const preloadId = `preload-pin-${preloadColor}`;
  const startRad = (startPose.headingDeg * Math.PI) / 180;
  const startFx = Math.sin(startRad);
  const startFy = Math.cos(startRad);
  const startOffset =
    robotCfg.mechanism === 'claw-cascade' ? robotCfg.lengthIn / 2 + 3.6 : robotCfg.lengthIn / 2 + 2.2;
  pieces.push({
    id: preloadId,
    kind: 'pin',
    x: startPose.x + startFx * startOffset,
    y: startPose.y + startFy * startOffset,
    z: 2.8,
    vx: 0,
    vy: 0,
    pinColor: preloadColor,
    pinBottomColor: 'yellow',
    stackedOnGoalId: null,
    stackLevel: 0,
    restingOnCupId: null,
    heldByRobot: true,
  });

  const duration = timerMode === 'match' ? 105 : timerMode === 'skills' ? 60 : 0;

  return {
    robot: {
      ...startPose,
      vx: 0,
      vy: 0,
      omegaDegPerSec: 0,
      liftHeightIn: 0,
      liftTargetLevel: 0,
      clawOpen: 0.08,
      clawFlipped: false,
      clawFlipAngleDeg: 0,
      intakeSpin: 0,
      heldPinId: preloadId,
      heldCupId: null,
      wheelSpinRad: 0,
    },
    pieces,
    toggles,
    loaderSupply,
    timerMode,
    timeRemainingSec: duration,
    elapsedSec: 0,
    timerRunning: false,
    lastActionNote: `Parked at ${isRed ? 'Red' : 'Blue'} Station with ${preloadColor}/yellow Preload Pin (<SG5>).`,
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
  const halfSpan = toggle.lengthIn / 2;
  if (toggle.orientation === 'horizontal') {
    const distToWall = Math.abs(toggle.y - robot.y) - extY;
    const alongWall = Math.abs(robot.x - toggle.x);
    return distToWall <= contactPadIn && alongWall <= halfSpan;
  }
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
  let loaderSupply = state.loaderSupply;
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
  const efficiency =
    robotCfg.wheelSetup === 'high-grip' ? 0.85 : robotCfg.wheelSetup === 'traction-mid' ? 0.83 : 0.8;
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

  // Save pre-clamp velocity for passive wall-toggle push detection
  const preWallVx = robot.vx;
  const preWallVy = robot.vy;

  robot.x += robot.vx * dt;
  robot.y += robot.vy * dt;
  robot.headingDeg = normalizeHeadingDeg(robot.headingDeg + robot.omegaDegPerSec * dt);
  robot.wheelSpinRad += (nextFwd / Math.max(1, robotCfg.wheelDiameterIn / 2)) * dt;

  const halfL = robotCfg.lengthIn / 2;
  const halfW = robotCfg.widthIn / 2;

  // Solid OBB collision against all 9 Goals & 4 Match Loaders (run 2 iterations for corner stability)
  for (let iter = 0; iter < 2; iter++) {
    for (const goal of OVERRIDE_GOALS) {
      // Hex/square goal outer corner radius = widthIn * 0.56 (3.14") — zero chassis clipping!
      resolveObbCircleCollision(robot, halfW, halfL, goal.x, goal.y, goal.widthIn * 0.56);
    }
    for (const loader of OVERRIDE_LOADERS) {
      const cx = loader.wall === 'left' ? loader.x + loader.depthIn / 2 : loader.x - loader.depthIn / 2;
      resolveObbCircleCollision(robot, halfW, halfL, cx, loader.y, Math.max(loader.widthIn, loader.depthIn) * 0.56);
    }

    // Perimeter wall clamp using rotated half-extents
    const cRad = (robot.headingDeg * Math.PI) / 180;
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
  }

  // Recompute final rotated half-extents for toggle contact checks
  const cRad = (robot.headingDeg * Math.PI) / 180;
  const extX = Math.abs(Math.sin(cRad)) * halfL + Math.abs(Math.cos(cRad)) * halfW;
  const extY = Math.abs(Math.cos(cRad)) * halfL + Math.abs(Math.sin(cRad)) * halfW;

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

  // Claw open/close & 180° flipping motor wrist animation
  const holdingAny = Boolean(robot.heldPinId || robot.heldCupId);
  const targetClawOpen = input.outtake ? 1.0 : holdingAny ? 0.08 : input.intake ? 0.95 : 0.65;
  robot.clawOpen += (targetClawOpen - robot.clawOpen) * (1 - Math.exp(-16 * dt));

  let piecesDirty = false;
  const clonePieces = () => {
    if (!piecesDirty) {
      pieces = pieces.map((p) => ({ ...p }));
      piecesDirty = true;
    }
  };

  if (input.flipClaw && cooldown <= 0) {
    robot.clawFlipped = !robot.clawFlipped;
    cooldown = 0.28;
    // Physically invert held Pin halves (top <-> bottom) and held Cup (gray-up <-> clear-up)
    if (robot.heldPinId || robot.heldCupId) {
      clonePieces();
      const heldPin = robot.heldPinId ? pieces.find((p) => p.id === robot.heldPinId) : null;
      const heldCup = robot.heldCupId ? pieces.find((p) => p.id === robot.heldCupId) : null;
      if (heldPin) {
        const prevTop = heldPin.pinColor ?? 'yellow';
        const prevBot = heldPin.pinBottomColor ?? prevTop;
        heldPin.pinColor = prevBot;
        heldPin.pinBottomColor = prevTop;
      }
      if (heldCup) {
        heldCup.cupOrientation = heldCup.cupOrientation === 'gray-up' ? 'clear-up' : 'gray-up';
      }
      if (heldPin && heldCup) {
        lastActionNote = robot.clawFlipped
          ? `Flipped claw 180° — Pin on bottom (${heldPin.pinColor}/${heldPin.pinBottomColor}), Cup on top (${heldCup.cupOrientation}).`
          : `Flipped claw 0° — Cup on bottom (${heldCup.cupOrientation}), Pin on top (${heldPin.pinColor}/${heldPin.pinBottomColor}).`;
      } else if (heldPin) {
        lastActionNote = `Flipped claw 180° — Pin now ${heldPin.pinColor} top / ${heldPin.pinBottomColor} bottom.`;
      } else if (heldCup) {
        lastActionNote = `Flipped claw 180° — Cup now ${heldCup.cupOrientation}.`;
      }
    } else {
      lastActionNote = robot.clawFlipped ? 'Claw wrist rotated to 180° (inverted).' : 'Claw wrist returned to 0° (normal).';
    }
  }
  const targetFlipDeg = robot.clawFlipped ? 180 : 0;
  robot.clawFlipAngleDeg += (targetFlipDeg - robot.clawFlipAngleDeg) * (1 - Math.exp(-14 * dt));

  // Updated forward unit vectors after heading step
  const nRad = (robot.headingDeg * Math.PI) / 180;
  const nfx = Math.sin(nRad);
  const nfy = Math.cos(nRad);
  const reachPad = robotCfg.mechanism === 'claw-cascade' ? 3.5 : 1.5;
  const frontX = robot.x + nfx * (halfL + reachPad);
  const frontY = robot.y + nfy * (halfL + reachPad);

  // Helper: place held Pin, Cup, or nested Pin+Cup pair onto a Goal stack in ONE press per <SC2>.
  // Strictly manual: respects clawFlipped orientation AND requires cascade height to clear the Goal/stack!
  const tryPlaceOnGoal = (targetGoal: (typeof OVERRIDE_GOALS)[number]): boolean => {
    const existingStack = pieces
      .filter((p) => p.stackedOnGoalId === targetGoal.id && !p.heldByRobot)
      .sort((a, b) => a.stackLevel - b.stackLevel);
    const topPiece = existingStack.length > 0 ? existingStack[existingStack.length - 1] : null;
    const neededKind: 'pin' | 'cup' = !topPiece || topPiece.kind === 'cup' ? 'pin' : 'cup';
    const firstId = neededKind === 'pin' ? robot.heldPinId : robot.heldCupId;

    if (!firstId) {
      cooldown = 0.25;
      lastActionNote =
        neededKind === 'cup'
          ? 'This Goal has a Pin on top — grab a Cup first to stack higher!'
          : 'Place a Pin into this Goal first before adding a Cup.';
      return false;
    }

    // Physical stacking check (<SC2>) respecting the 180° flipping motor claw:
    // - Normal (clawFlipped = false): Cup is on bottom, Pin is on top -> can stack on a Pin-topped Goal.
    // - Inverted (clawFlipped = true): Pin is on bottom, Cup is on top -> can stack on an empty / Cup-topped Goal!
    if (robot.heldCupId && robot.heldPinId) {
      if (neededKind === 'pin' && !robot.clawFlipped) {
        cooldown = 0.25;
        lastActionNote =
          'Cup is on the bottom — press X (or R3 / D-Up) to flip claw 180° so the Pin is on the bottom!';
        return false;
      }
      if (neededKind === 'cup' && robot.clawFlipped) {
        cooldown = 0.25;
        lastActionNote =
          'Pin is on the bottom — press X (or R3 / D-Up) to flip claw back so the Cup is on the bottom!';
        return false;
      }
    }

    // Check physical clearance height — NEVER auto-raise the lift for the driver!
    const nextLevel = existingStack.length + 1;
    const targetPlacementZ = computeGoalStackZ(targetGoal.kind, nextLevel, neededKind);
    const requiredLiftIn =
      targetGoal.kind === 'alliance-red' || targetGoal.kind === 'alliance-blue'
        ? nextLevel === 1
          ? 2.0
          : Math.max(2.0, targetPlacementZ - 2.5)
        : targetGoal.kind === 'neutral-short'
          ? nextLevel === 1
            ? 4.2
            : Math.max(4.2, targetPlacementZ - 2.5)
          : nextLevel === 1
            ? 7.5
            : Math.max(7.5, targetPlacementZ - 2.5);

    if (robot.liftHeightIn < requiredLiftIn) {
      cooldown = 0.25;
      lastActionNote = `Cascade too low (${robot.liftHeightIn.toFixed(1)}" < ${requiredLiftIn.toFixed(1)}") — raise lift (RB / Shift) manually to clear this Goal.`;
      return false;
    }

    clonePieces();
    const firstPiece = pieces.find((p) => p.id === firstId);
    if (!firstPiece) return false;

    // Place first piece onto Goal
    firstPiece.heldByRobot = false;
    firstPiece.stackedOnGoalId = targetGoal.id;
    firstPiece.stackLevel = nextLevel;
    firstPiece.restingOnCupId = null;
    firstPiece.x = targetGoal.x;
    firstPiece.y = targetGoal.y;
    firstPiece.z = targetPlacementZ;
    firstPiece.vx = 0;
    firstPiece.vy = 0;
    firstPiece.horizontalAngleDeg = undefined;

    if (firstPiece.id === robot.heldPinId) robot.heldPinId = null;
    if (firstPiece.id === robot.heldCupId) robot.heldCupId = null;

    // Seat the nested companion piece on top in the SAME press!
    const secondId = neededKind === 'pin' ? robot.heldCupId : robot.heldPinId;
    let placedPair = false;
    if (secondId) {
      const secondPiece = pieces.find((p) => p.id === secondId);
      if (secondPiece) {
        const secondLevel = nextLevel + 1;
        secondPiece.heldByRobot = false;
        secondPiece.stackedOnGoalId = targetGoal.id;
        secondPiece.stackLevel = secondLevel;
        secondPiece.restingOnCupId = null;
        secondPiece.x = targetGoal.x;
        secondPiece.y = targetGoal.y;
        secondPiece.z = computeGoalStackZ(targetGoal.kind, secondLevel, secondPiece.kind);
        secondPiece.vx = 0;
        secondPiece.vy = 0;
        secondPiece.horizontalAngleDeg = undefined;
        if (secondPiece.id === robot.heldPinId) robot.heldPinId = null;
        if (secondPiece.id === robot.heldCupId) robot.heldCupId = null;
        placedPair = true;
      }
    }

    robot.clawOpen = 0.95;
    cooldown = 0.3;

    const goalLabel =
      targetGoal.kind === 'neutral-tall'
        ? 'Tall Midfield Goal'
        : targetGoal.kind.startsWith('alliance')
          ? 'Alliance Goal'
          : 'Short Neutral Goal';
    lastActionNote = placedPair
      ? `Seated ${neededKind === 'pin' ? 'Pin + Cup' : 'Cup + Pin'} pair on ${goalLabel} (Levels ${nextLevel}–${nextLevel + 1}).`
      : `Seated ${
          firstPiece.kind === 'pin' ? `${firstPiece.pinColor ?? 'yellow'} Pin` : 'Cup'
        } on ${goalLabel} (Level ${nextLevel}).`;
    return true;
  };

  // 1. Intake / Claw Grab (STRICTLY requires cascade lowered to Floor <= 3.5" — cannot grab floor pieces from high stages!)
  if (input.intake) {
    robot.intakeSpin = (robot.intakeSpin + dt * 14) % (Math.PI * 2);
    if (!robot.heldPinId || !robot.heldCupId) {
      if (robot.liftHeightIn > 3.5) {
        if (cooldown <= 0) {
          cooldown = 0.35;
          lastActionNote = `Cascade is raised (${robot.liftHeightIn.toFixed(1)}") — lower to Floor (LB) to grab pieces.`;
        }
      } else {
        const targetLoader = findTargetLoaderForRobot(robot, robotCfg, state.timerMode);
        const loaderAlliance = targetLoader?.alliance ?? null;
        const availPins =
          loaderAlliance === 'red' ? loaderSupply.redPins : loaderAlliance === 'blue' ? loaderSupply.bluePins : 0;
        const availCups =
          loaderAlliance === 'red' ? loaderSupply.redCups : loaderAlliance === 'blue' ? loaderSupply.blueCups : 0;

        if (
          targetLoader &&
          cooldown <= 0 &&
          ((!robot.heldPinId && availPins > 0) || (!robot.heldCupId && availCups > 0))
        ) {
          clonePieces();
          loaderSupply = { ...loaderSupply };
          const isRedLoader = targetLoader.alliance === 'red';
          let loadedPin = false;
          let loadedCup = false;

          // Single-tap Match Load: dispense Pin AND Cup together if both slots & supplies are available!
          if (!robot.heldPinId && availPins > 0) {
            const newId = `ml-pin-${Math.round(elapsedSec * 1000)}-${pieces.length}`;
            let pinTop: PinHalfColor = isRedLoader ? 'red' : 'blue';
            if (state.timerMode === 'skills') {
              pinTop = loaderSupply.redPins <= 4 ? 'blue' : 'red';
            } else if (availPins === 1) {
              pinTop = 'yellow';
            }
            pieces.push({
              id: newId,
              kind: 'pin',
              x: frontX,
              y: frontY,
              z: robot.liftHeightIn + 3.2,
              vx: 0,
              vy: 0,
              pinColor: pinTop,
              pinBottomColor: 'yellow',
              stackedOnGoalId: null,
              stackLevel: 0,
              restingOnCupId: null,
              heldByRobot: true,
            });
            if (isRedLoader) loaderSupply.redPins--;
            else loaderSupply.bluePins--;
            robot.heldPinId = newId;
            loadedPin = true;
          }
          if (!robot.heldCupId && availCups > 0) {
            const newId = `ml-cup-${Math.round(elapsedSec * 1000)}-${pieces.length}`;
            const orientation: 'clear-up' | 'gray-up' = availCups % 2 === 0 ? 'clear-up' : 'gray-up';
            pieces.push({
              id: newId,
              kind: 'cup',
              x: frontX,
              y: frontY,
              z: robot.liftHeightIn + 1.2,
              vx: 0,
              vy: 0,
              cupOrientation: orientation,
              stackedOnGoalId: null,
              stackLevel: 0,
              restingOnCupId: null,
              heldByRobot: true,
            });
            if (isRedLoader) loaderSupply.redCups--;
            else loaderSupply.blueCups--;
            robot.heldCupId = newId;
            loadedCup = true;
          }

          cooldown = 0.35;
          const remP = isRedLoader ? loaderSupply.redPins : loaderSupply.bluePins;
          const remC = isRedLoader ? loaderSupply.redCups : loaderSupply.blueCups;
          lastActionNote =
            loadedPin && loadedCup
              ? `Match loaded Pin + Cup pair (${remP} pins, ${remC} cups left).`
              : loadedPin
                ? `Match loaded Pin (${remP} pins left).`
                : `Match loaded Cup (${remC} cups left).`;
        } else {
          // Pick up nearest loose floor piece within tight claw reach (10.5")
          let bestIdx = -1;
          let bestScore = 10.5;
          for (let i = 0; i < pieces.length; i++) {
            const p = pieces[i];
            if (p.heldByRobot || p.stackedOnGoalId) continue;
            if (p.kind === 'pin' && robot.heldPinId) continue;
            if (p.kind === 'cup' && robot.heldCupId) continue;
            const d = Math.hypot(p.x - frontX, p.y - frontY);
            if (d >= 10.5) continue;
            const priorityScore = p.restingOnCupId ? d - 0.5 : d;
            if (priorityScore < bestScore) {
              bestScore = priorityScore;
              bestIdx = i;
            }
          }
          if (bestIdx >= 0) {
            clonePieces();
            const picked = pieces[bestIdx];
            const companionCupId = picked.kind === 'pin' ? picked.restingOnCupId : null;
            const companionPin =
              picked.kind === 'cup'
                ? pieces.find((o) => o.restingOnCupId === picked.id && !o.heldByRobot && !o.stackedOnGoalId) ?? null
                : null;

            picked.heldByRobot = true;
            picked.restingOnCupId = null;
            picked.vx = 0;
            picked.vy = 0;
            picked.horizontalAngleDeg = undefined;

            if (picked.kind === 'pin') {
              robot.heldPinId = picked.id;
              // If this Pin was nested on a floor Cup and we don't hold a Cup yet, grab BOTH together in ONE press!
              if (companionCupId && !robot.heldCupId) {
                const cup = pieces.find((o) => o.id === companionCupId && !o.heldByRobot && !o.stackedOnGoalId);
                if (cup) {
                  cup.heldByRobot = true;
                  cup.vx = 0;
                  cup.vy = 0;
                  robot.heldCupId = cup.id;
                  lastActionNote = 'Claw grabbed nested Pin + Cup pair together.';
                } else {
                  lastActionNote = `Claw grabbed ${picked.pinColor ?? 'yellow'} Pin.`;
                }
              } else {
                const halvesLabel =
                  picked.pinBottomColor && picked.pinBottomColor !== picked.pinColor
                    ? `${picked.pinColor}/${picked.pinBottomColor}`
                    : (picked.pinColor ?? 'yellow');
                lastActionNote = `Claw grabbed ${halvesLabel} Pin.`;
              }
            } else {
              robot.heldCupId = picked.id;
              // If a Pin was nested on this floor Cup and we don't hold a Pin yet, grab BOTH together in ONE press!
              if (companionPin && !robot.heldPinId) {
                companionPin.heldByRobot = true;
                companionPin.restingOnCupId = null;
                companionPin.vx = 0;
                companionPin.vy = 0;
                robot.heldPinId = companionPin.id;
                lastActionNote = 'Claw grabbed nested Pin + Cup pair together.';
              } else {
                if (companionPin) {
                  companionPin.restingOnCupId = null;
                  companionPin.z = 0;
                }
                lastActionNote = `Claw grabbed ${picked.cupOrientation === 'clear-up' ? 'clear-up' : 'gray-up'} Cup.`;
              }
            }
          }
        }
      }
    }
  }

  // 2. Deactivate / Open Claw (LT/B/V) OR Stack Button (A/G):
  // If right up against and facing a Goal, seats held piece (or nested Pin+Cup pair) onto the Goal if lift clears it!
  if ((input.score || input.outtake) && cooldown <= 0 && (robot.heldPinId || robot.heldCupId)) {
    const targetGoal = findTargetGoalForRobot(robot, robotCfg);
    if (targetGoal) {
      tryPlaceOnGoal(targetGoal);
    } else if (input.outtake) {
      clonePieces();
      let offsetIdx = 0;
      for (const p of pieces) {
        if (p.id === robot.heldPinId || p.id === robot.heldCupId) {
          p.heldByRobot = false;
          p.restingOnCupId = null;
          const lateralShift = offsetIdx === 0 ? -1.8 : 1.8;
          p.x = clamp(frontX + nfx * 3.0 + rgtX * lateralShift, -69, 69);
          p.y = clamp(frontY + nfy * 3.0 + rgtY * lateralShift, -69, 69);
          p.z = 0;
          p.vx = nfx * 18 + robot.vx * 0.35;
          p.vy = nfy * 18 + robot.vy * 0.35;
          offsetIdx++;
        }
      }
      robot.heldPinId = null;
      robot.heldCupId = null;
      robot.clawOpen = 1.0;
      cooldown = 0.25;
      lastActionNote = 'Claw opened — released piece onto floor.';
    } else {
      clonePieces();
      const targetId = robot.heldPinId ?? robot.heldCupId;
      const piece = pieces.find((p) => p.id === targetId);
      if (piece) {
        piece.heldByRobot = false;
        piece.restingOnCupId = null;
        piece.x = clamp(frontX + nfx * 2.2, -69, 69);
        piece.y = clamp(frontY + nfy * 2.2, -69, 69);
        piece.z = 0;
        piece.vx = robot.vx * 0.2;
        piece.vy = robot.vy * 0.2;
        if (piece.id === robot.heldPinId) robot.heldPinId = null;
        if (piece.id === robot.heldCupId) robot.heldCupId = null;
        cooldown = 0.25;
        lastActionNote = 'Placed piece on floor (drive directly up to a Goal until it highlights green).';
      }
    }
  }

  // 3. Passive 3-State Wall Toggles (Yellow -> Red -> Blue -> Yellow) — STRICTLY tight wall contact, NEVER auto-flips!
  const contactPad = robotCfg.mechanism === 'toggle-arm' ? 1.8 : 1.2;
  let togglesDirty = false;
  const nextToggles = toggles.map((t) => {
    const prevTouching = t.touchingRobot;
    const nextCd = Math.max(0, t.contactCooldownSec - dt);
    const touching = isRobotTouchingToggle(robot, extX, extY, t, contactPad);
    let nextState = t.state;
    let appliedCd = nextCd;

    const pushIntoWall =
      t.orientation === 'horizontal'
        ? t.y > 0
          ? preWallVy
          : -preWallVy
        : t.x > 0
          ? preWallVx
          : -preWallVx;

    const physicalPushFlip = touching && !prevTouching && pushIntoWall > 5 && nextCd <= 0;
    const manualContactFlip = touching && input.flipToggle && cooldown <= 0 && nextCd <= 0;

    if (physicalPushFlip || manualContactFlip) {
      // Rotate the 3-sided triangular prism through ALL 3 faces: Yellow -> Red -> Blue -> Yellow
      // (Blue alliance reverses order so first push from yellow lands on Blue, second on Red, third on Yellow)
      nextState = nextToggleState(t.state, robotCfg.alliance === 'blue');
      appliedCd = 0.55;
      cooldown = Math.max(cooldown, 0.3);
      const sideLabel = t.id.replace('toggle-', '').toUpperCase();
      lastActionNote = `Rotated ${sideLabel} Toggle → ${nextState.toUpperCase()} (back off to score per <SC4>).`;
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

  // 4. Update held piece positions (cleanly nested without overlapping!) & loose floor physics
  const pushRadius = Math.max(halfL, halfW) * 0.88 + 1.6;
  const bothHeld = Boolean(robot.heldPinId && robot.heldCupId);
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.heldByRobot) {
      const heldOffset = robotCfg.mechanism === 'claw-cascade' ? halfL + 3.6 : halfL + 2.2;
      // When holding 1 Pin + 1 Cup together, stack order follows the 180° flipping motor claw:
      // Normal (0°): Cup on bottom, Pin on top. Flipped (180°): Pin on bottom, Cup on top!
      const heldZ = bothHeld
        ? robot.clawFlipped
          ? p.kind === 'pin'
            ? robot.liftHeightIn + 1.1
            : robot.liftHeightIn + 4.4
          : p.kind === 'cup'
            ? robot.liftHeightIn + 1.1
            : robot.liftHeightIn + 4.4
        : p.kind === 'cup'
          ? robot.liftHeightIn + 1.1
          : robot.liftHeightIn + 2.8;
      const tx = robot.x + nfx * heldOffset;
      const ty = robot.y + nfy * heldOffset;
      if (Math.abs(p.x - tx) > 0.01 || Math.abs(p.y - ty) > 0.01 || Math.abs(p.z - heldZ) > 0.01) {
        clonePieces();
        pieces[i].x = tx;
        pieces[i].y = ty;
        pieces[i].z = heldZ;
      }
      continue;
    }
    if (p.stackedOnGoalId) continue;

    // Bump loose floor pieces cleanly out of robot footprint
    const dx = p.x - robot.x;
    const dy = p.y - robot.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1e-4 && dist < pushRadius) {
      clonePieces();
      const nx = dx / dist;
      const ny = dy / dist;
      // If a floor Cup is bumped, any Pin resting on top of it drops off onto the floor beside it
      if (pieces[i].kind === 'cup') {
        for (const other of pieces) {
          if (other.restingOnCupId === pieces[i].id) {
            other.restingOnCupId = null;
            other.z = 0;
            other.x = clamp(pieces[i].x + nx * 3.4, -70, 70);
            other.y = clamp(pieces[i].y + ny * 3.4, -70, 70);
          }
        }
      } else if (pieces[i].restingOnCupId) {
        pieces[i].restingOnCupId = null;
        pieces[i].z = 0;
      }
      pieces[i].x = clamp(robot.x + nx * pushRadius, -70, 70);
      pieces[i].y = clamp(robot.y + ny * pushRadius, -70, 70);
      pieces[i].vx = nx * 16 + robot.vx * 0.55;
      pieces[i].vy = ny * 16 + robot.vy * 0.55;
    }

    if (Math.hypot(pieces[i].vx, pieces[i].vy) > 0.25) {
      clonePieces();
      const damp = Math.exp(-5.5 * dt);
      pieces[i].x = clamp(pieces[i].x + pieces[i].vx * dt, -70, 70);
      pieces[i].y = clamp(pieces[i].y + pieces[i].vy * dt, -70, 70);
      pieces[i].vx *= damp;
      pieces[i].vy *= damp;
      for (const g of OVERRIDE_GOALS) {
        const gdx = pieces[i].x - g.x;
        const gdy = pieces[i].y - g.y;
        const gd = Math.hypot(gdx, gdy);
        const minGd = g.widthIn * 0.56 + 1.65;
        if (gd > 1e-4 && gd < minGd) {
          pieces[i].x = g.x + (gdx / gd) * minGd;
          pieces[i].y = g.y + (gdy / gd) * minGd;
          pieces[i].vx *= -0.35;
          pieces[i].vy *= -0.35;
        }
      }
    }
  }

  // 5. Pairwise floor piece-to-piece separation so loose Pins and Cups NEVER sit inside each other
  const minPieceSep = 3.22; // real Pin/Cup flange diameter is 3.16"
  for (let i = 0; i < pieces.length; i++) {
    const a = pieces[i];
    if (a.heldByRobot || a.stackedOnGoalId || a.restingOnCupId) continue;
    for (let j = i + 1; j < pieces.length; j++) {
      const b = pieces[j];
      if (b.heldByRobot || b.stackedOnGoalId || b.restingOnCupId) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d < minPieceSep) {
        clonePieces();
        const nx = d > 1e-4 ? dx / d : 1;
        const ny = d > 1e-4 ? dy / d : 0;
        const push = (minPieceSep - d) * 0.52;
        pieces[i].x = clamp(pieces[i].x - nx * push, -70, 70);
        pieces[i].y = clamp(pieces[i].y - ny * push, -70, 70);
        pieces[j].x = clamp(pieces[j].x + nx * push, -70, 70);
        pieces[j].y = clamp(pieces[j].y + ny * push, -70, 70);
      }
    }
  }

  return {
    robot,
    pieces,
    toggles,
    loaderSupply,
    timerMode: state.timerMode,
    timeRemainingSec,
    elapsedSec,
    timerRunning,
    lastActionNote,
    actionCooldownSec: cooldown,
  };
}
