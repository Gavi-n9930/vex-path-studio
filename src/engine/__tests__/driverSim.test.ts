import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTROLLER_TUNING,
  PRACTICE_ROBOT_PRESETS,
  applyDeadzoneAndCurve,
  computeGoalStackZ,
  computeOverrideScore,
  createInitialDriverSimState,
  isPointInMidfield,
  stepDriverSim,
  type DriverInput,
} from '../driverSim.ts';
import { OVERRIDE_GOALS } from '../fieldLayout.ts';
import { createStationCamera, projectPoint3D } from '../practiceRenderer3d.ts';

const IDLE_INPUT: DriverInput = {
  leftX: 0,
  leftY: 0,
  rightX: 0,
  rightY: 0,
  intake: false,
  outtake: false,
  score: false,
  flipToggle: false,
  liftUp: false,
  liftDown: false,
};

describe('Driver Practice simulation engine', () => {
  it('applies deadzone and response curves cleanly across linear, cubic, and vex-expo', () => {
    for (const curve of ['linear', 'cubic', 'vex-expo'] as const) {
      expect(applyDeadzoneAndCurve(0.05, 0.08, curve)).toBe(0);
      expect(applyDeadzoneAndCurve(-0.05, 0.08, curve)).toBe(0);
      expect(applyDeadzoneAndCurve(1, 0.08, curve)).toBeCloseTo(1, 5);
      expect(applyDeadzoneAndCurve(-1, 0.08, curve)).toBeCloseTo(-1, 5);
      expect(applyDeadzoneAndCurve(0.5, 0.08, curve)).toBeGreaterThan(0);
    }
    expect(applyDeadzoneAndCurve(0.5, 0, 'cubic')).toBeLessThan(
      applyDeadzoneAndCurve(0.5, 0, 'linear'),
    );
  });

  it('drives forward, turns CW, supports tank drive, and strafes laterally on X-Drive', () => {
    const tankCfg = PRACTICE_ROBOT_PRESETS[0];
    let state = createInitialDriverSimState(tankCfg, 'free');
    for (let i = 0; i < 10; i++) {
      state = stepDriverSim(state, { ...IDLE_INPUT, leftY: 1 }, tankCfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    expect(state.robot.x).toBeGreaterThan(-62);

    const startH = state.robot.headingDeg;
    for (let i = 0; i < 10; i++) {
      state = stepDriverSim(state, { ...IDLE_INPUT, rightX: 1 }, tankCfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    expect(state.robot.headingDeg).toBeGreaterThan(startH);

    let tankModeState = createInitialDriverSimState(tankCfg, 'free');
    for (let i = 0; i < 10; i++) {
      tankModeState = stepDriverSim(
        tankModeState,
        { ...IDLE_INPUT, leftY: 1, rightY: -1 },
        tankCfg,
        { ...DEFAULT_CONTROLLER_TUNING, controlScheme: 'tank' },
        0.02,
      );
    }
    expect(tankModeState.robot.headingDeg).toBeGreaterThan(90);

    const xCfg = PRACTICE_ROBOT_PRESETS.find((p) => p.driveBase === 'x-drive')!;
    let xState = createInitialDriverSimState(xCfg, 'free');
    const startY = xState.robot.y;
    for (let i = 0; i < 10; i++) {
      xState = stepDriverSim(xState, { ...IDLE_INPUT, leftX: 1 }, xCfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    expect(xState.robot.y).toBeLessThan(startY - 0.5);
  });

  it('prevents robot chassis from penetrating ANY part of a Goal (solid OBB collision)', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0];
    const goal = OVERRIDE_GOALS.find((g) => g.id === 'goal-red-1')!; // (-48, -24)
    const halfL = cfg.lengthIn / 2;
    const goalRadius = goal.widthIn * 0.56;

    // Drive straight head-on into Goal from South
    let state = createInitialDriverSimState(cfg, 'free');
    state = { ...state, robot: { ...state.robot, x: goal.x, y: goal.y - 20, headingDeg: 0 } };
    for (let i = 0; i < 60; i++) {
      state = stepDriverSim(state, { ...IDLE_INPUT, leftY: 1 }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    // Front bumper (robot.y + halfL) must NEVER penetrate past goal.y - goalRadius
    expect(state.robot.y + halfL).toBeLessThanOrEqual(goal.y - goalRadius + 0.1);

    // Drive diagonally at 45° into Goal from SW
    let diagState = createInitialDriverSimState(cfg, 'free');
    diagState = { ...diagState, robot: { ...diagState.robot, x: goal.x - 18, y: goal.y - 18, headingDeg: 45 } };
    for (let i = 0; i < 60; i++) {
      diagState = stepDriverSim(diagState, { ...IDLE_INPUT, leftY: 1 }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    const dDiag = Math.hypot(diagState.robot.x - goal.x, diagState.robot.y - goal.y);
    expect(dDiag).toBeGreaterThanOrEqual(halfL + goalRadius - 0.1);
  });

  it('starts every match with an <SG5> alliance Preload Pin and blocks grabbing floor pieces when cascade is raised', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0];
    let state = createInitialDriverSimState(cfg, 'match');
    expect(state.robot.heldPinId).toBe('preload-pin-red');
    expect(state.robot.heldCupId).toBeNull();
    const preload = state.pieces.find((p) => p.id === 'preload-pin-red')!;
    expect(preload.pinColor).toBe('red');
    expect(preload.pinBottomColor).toBe('yellow');

    // Starting standing pin on wall cup must be elevated above z = 0
    const wallPin = state.pieces.find((p) => p.id === 'pin-wall-n-w')!;
    const wallCup = state.pieces.find((p) => p.id === 'cup-n-w-2')!;
    expect(wallCup.z).toBe(0);
    expect(wallPin.z).toBeGreaterThan(2.5);
    expect(wallPin.restingOnCupId).toBe(wallCup.id);

    // Clear preload and raise cascade to Stage 3 (22") -> MUST NOT be able to grab floor pieces!
    state = {
      ...state,
      pieces: state.pieces.filter((p) => p.id !== 'preload-pin-red'),
      robot: { ...state.robot, heldPinId: null, x: wallPin.x, y: wallPin.y - 12, headingDeg: 0, liftHeightIn: 22, liftTargetLevel: 3 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBeNull();
    expect(state.robot.heldCupId).toBeNull();

    // Lower cascade to Floor (0") -> ONE press grabs BOTH the nested Pin + Cup pair together!
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, liftHeightIn: 0, liftTargetLevel: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    state = stepDriverSim(state, IDLE_INPUT, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBe(wallPin.id);
    expect(state.robot.heldCupId).toBe(wallCup.id);
    const heldPin = state.pieces.find((p) => p.id === state.robot.heldPinId)!;
    const heldCup = state.pieces.find((p) => p.id === state.robot.heldCupId)!;
    expect(heldPin.z - heldCup.z).toBeGreaterThan(2.5);

    // Release both away from any Goal -> floor separation pushes them apart
    state = { ...state, actionCooldownSec: 0, robot: { ...state.robot, x: 0, y: -45, headingDeg: 0 } };
    state = stepDriverSim(state, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    for (let i = 0; i < 5; i++) {
      state = stepDriverSim(state, IDLE_INPUT, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    const relPin = state.pieces.find((p) => p.id === wallPin.id)!;
    const relCup = state.pieces.find((p) => p.id === wallCup.id)!;
    expect(Math.hypot(relPin.x - relCup.x, relPin.y - relCup.y)).toBeGreaterThanOrEqual(3.15);
  });

  it('prevents flipping a Cup-on-bottom pair onto an empty Goal, and seats Preload Pin + Cup/Pin stack in ONE press', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0];
    let state = createInitialDriverSimState(cfg, 'skills');

    // 1. Place the starting <SG5> Preload Pin onto empty Red Alliance Goal (-48, -24)
    // At Floor (0") -> too low to clear Goal
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: -48, y: -36.5, headingDeg: 0, liftHeightIn: 0, liftTargetLevel: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBe('preload-pin-red');

    // Manually raise to Stage 1 (5.5") -> seats Level 1 Preload Pin cleanly!
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, liftHeightIn: 5.5, liftTargetLevel: 1 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBeNull();
    const placedPin1 = state.pieces.find((p) => p.id === 'preload-pin-red')!;
    expect(placedPin1.stackedOnGoalId).toBe('goal-red-1');
    expect(placedPin1.stackLevel).toBe(1);
    expect(placedPin1.z).toBeCloseTo(computeGoalStackZ('alliance-red', 1, 'pin'), 3);

    // 2. Grab nested Cup (bottom) + Pin (top) pair in ONE press at Floor
    const pairPin = state.pieces.find((p) => p.id === 'pin-wall-n-w')!;
    const pairCup = state.pieces.find((p) => p.id === 'cup-n-w-2')!;
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: pairPin.x, y: pairPin.y - 12, headingDeg: 0, liftHeightIn: 0, liftTargetLevel: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBe(pairPin.id);
    expect(state.robot.heldCupId).toBe(pairCup.id);

    // Try to place Cup-on-bottom + Pin-on-top onto an EMPTY Goal (-24, -48) -> MUST REJECT!
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: -24, y: -60.5, headingDeg: 0, liftHeightIn: 5.5, liftTargetLevel: 1 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBe(pairPin.id);
    expect(state.robot.heldCupId).toBe(pairCup.id);

    // 3. Stack that Cup (bottom) + Pin (top) pair onto goal-red-1 (which has Pin 1) at Stage 2 -> seats Levels 2 & 3 in ONE press!
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: -48, y: -36.5, headingDeg: 0, liftHeightIn: 12.5, liftTargetLevel: 2 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldCupId).toBeNull();
    expect(state.robot.heldPinId).toBeNull();
    expect(state.pieces.find((p) => p.id === pairCup.id)!.stackLevel).toBe(2);
    expect(state.pieces.find((p) => p.id === pairPin.id)!.stackLevel).toBe(3);

    // Preload Pin 1 (red top) is inside gray-up Cup's CLEAR bottom half -> visible = 5 pts Red!
    const score = computeOverrideScore(state, cfg);
    expect(score.redPins).toBe(1);
    expect(score.redTotal).toBe(5);
    expect(isPointInMidfield(10, 10)).toBe(true);
    expect(isPointInMidfield(20, 20)).toBe(false);
  });

  it('cycles passive wall toggles through ALL 3 states (Yellow -> Red -> Blue -> Yellow) and never auto-flips nearby', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0]; // red alliance
    let state = createInitialDriverSimState(cfg, 'match');

    state = { ...state, robot: { ...state.robot, x: -52, y: -10, headingDeg: 0, vx: 0, vy: 30 } };
    for (let i = 0; i < 15; i++) {
      state = stepDriverSim(state, { ...IDLE_INPUT, leftY: 1 }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    expect(state.toggles.find((t) => t.id === 'toggle-west')!.state).toBe('yellow');

    const halfL = cfg.lengthIn / 2;
    const expectedOrder: Array<'red' | 'blue' | 'yellow'> = ['red', 'blue', 'yellow'];
    for (const expected of expectedOrder) {
      state = {
        ...state,
        actionCooldownSec: 0,
        toggles: state.toggles.map((t) => ({ ...t, contactCooldownSec: 0 })),
        robot: { ...state.robot, x: -72 + halfL + 0.4, y: 0, headingDeg: 270 },
      };
      state = stepDriverSim(state, { ...IDLE_INPUT, flipToggle: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
      const wt = state.toggles.find((t) => t.id === 'toggle-west')!;
      expect(wt.state).toBe(expected);
      expect(wt.touchingRobot).toBe(true);
    }
  });

  it('dispenses BOTH a Match Load Pin and Cup in ONE single tap from own-alliance Match Loaders', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0]; // red alliance
    let state = createInitialDriverSimState(cfg, 'match');
    expect(state.loaderSupply.redPins).toBe(11);
    expect(state.loaderSupply.redCups).toBe(10);

    // Park empty-handed right in front of Red SW Loader (-72, -60) facing West (270°) with cascade on Floor
    state = {
      ...state,
      actionCooldownSec: 0,
      pieces: state.pieces.filter((p) => p.id !== 'preload-pin-red'),
      robot: { ...state.robot, heldPinId: null, x: -56.5, y: -60, headingDeg: 270, liftHeightIn: 0, liftTargetLevel: 0 },
    };
    // ONE single intake press loads BOTH Pin and Cup!
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBeTruthy();
    expect(state.robot.heldCupId).toBeTruthy();
    expect(state.loaderSupply.redPins).toBe(10);
    expect(state.loaderSupply.redCups).toBe(9);
  });

  it('flips held Pin halves, Cup orientation, and stack order 180° via the flipping motor claw', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0];
    let state = createInitialDriverSimState(cfg, 'skills');
    // Starts with red/yellow Preload Pin -> flip claw swaps top/bottom to yellow/red!
    state = stepDriverSim(state, { ...IDLE_INPUT, flipClaw: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.clawFlipped).toBe(true);
    const preload = state.pieces.find((p) => p.id === 'preload-pin-red')!;
    expect(preload.pinColor).toBe('yellow');
    expect(preload.pinBottomColor).toBe('red');

    // Clear preload, grab a Cup (gray-up) + Pin pair at Floor, then flip claw 180°
    let s2 = createInitialDriverSimState(cfg, 'skills');
    const wallPin = s2.pieces.find((p) => p.id === 'pin-wall-n-w')!;
    const wallCup = s2.pieces.find((p) => p.id === 'cup-n-w-2')!;
    s2 = {
      ...s2,
      pieces: s2.pieces.filter((p) => p.id !== 'preload-pin-red'),
      robot: { ...s2.robot, heldPinId: null, x: wallPin.x, y: wallPin.y - 12, headingDeg: 0, liftHeightIn: 0, liftTargetLevel: 0 },
    };
    s2 = stepDriverSim(s2, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(s2.pieces.find((p) => p.id === wallCup.id)!.cupOrientation).toBe('gray-up');

    // Flip claw 180° -> Cup becomes clear-up AND sits on TOP of the Pin!
    s2 = { ...s2, actionCooldownSec: 0 };
    s2 = stepDriverSim(s2, { ...IDLE_INPUT, flipClaw: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    s2 = stepDriverSim(s2, IDLE_INPUT, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(s2.robot.clawFlipped).toBe(true);
    expect(s2.pieces.find((p) => p.id === wallCup.id)!.cupOrientation).toBe('clear-up');
    expect(s2.pieces.find((p) => p.id === wallCup.id)!.z).toBeGreaterThan(
      s2.pieces.find((p) => p.id === wallPin.id)!.z,
    );

    // Now that Pin is on the bottom, we CAN seat the pair directly onto an EMPTY Goal (-48, -24) at Stage 1!
    s2 = {
      ...s2,
      actionCooldownSec: 0,
      robot: { ...s2.robot, x: -48, y: -36.5, headingDeg: 0, liftHeightIn: 5.5, liftTargetLevel: 1 },
    };
    s2 = stepDriverSim(s2, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(s2.robot.heldPinId).toBeNull();
    expect(s2.robot.heldCupId).toBeNull();
    expect(s2.pieces.find((p) => p.id === wallPin.id)!.stackLevel).toBe(1);
    expect(s2.pieces.find((p) => p.id === wallCup.id)!.stackLevel).toBe(2);
  });

  it('supports 3-stage cascade lift levels and projects all 4 field corners inside viewport', () => {
    const cascadeCfg = PRACTICE_ROBOT_PRESETS[0];
    let state = createInitialDriverSimState(cascadeCfg, 'free');
    for (let lvl = 1; lvl <= 3; lvl++) {
      state = { ...state, actionCooldownSec: 0 };
      state = stepDriverSim(state, { ...IDLE_INPUT, liftUp: true }, cascadeCfg, DEFAULT_CONTROLLER_TUNING, 0.02);
      expect(state.robot.liftTargetLevel).toBe(lvl);
    }
    for (let i = 0; i < 30; i++) {
      state = stepDriverSim(state, IDLE_INPUT, cascadeCfg, DEFAULT_CONTROLLER_TUNING, 0.03);
    }
    expect(state.robot.liftHeightIn).toBeGreaterThan(20);

    const corners: Array<[number, number, number]> = [
      [-72, -72, 0],
      [72, -72, 0],
      [72, 72, 0],
      [-72, 72, 0],
    ];
    for (const station of ['red-station', 'blue-station', 'audience'] as const) {
      const cam = createStationCamera(station, 'standard', 960, 600);
      for (const [x, y, z] of corners) {
        const pt = projectPoint3D(cam, x, y, z);
        expect(pt).not.toBeNull();
        expect(pt!.sx).toBeGreaterThanOrEqual(0);
        expect(pt!.sx).toBeLessThanOrEqual(960);
        expect(pt!.sy).toBeGreaterThanOrEqual(0);
        expect(pt!.sy).toBeLessThanOrEqual(600);
      }
    }
  });
});
