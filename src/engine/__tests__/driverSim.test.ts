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

  it('keeps Pins and Cups separated (starting cup-nested pins elevated, loose floor pieces separated, held Pin above Cup)', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0];
    let state = createInitialDriverSimState(cfg, 'match');

    // Starting standing pin on wall cup must be elevated above z = 0 (not clipped inside the cup!)
    const wallPin = state.pieces.find((p) => p.id === 'pin-wall-n-w')!;
    const wallCup = state.pieces.find((p) => p.id === 'cup-n-w-2')!;
    expect(wallCup.z).toBe(0);
    expect(wallPin.z).toBeGreaterThan(2.5);
    expect(wallPin.restingOnCupId).toBe(wallCup.id);

    // Grab both Pin and Cup -> held Pin must sit visibly above held Cup
    state = {
      ...state,
      robot: { ...state.robot, x: wallPin.x, y: wallPin.y - 12, headingDeg: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    state = stepDriverSim(state, IDLE_INPUT, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    const heldPin = state.pieces.find((p) => p.id === state.robot.heldPinId)!;
    const heldCup = state.pieces.find((p) => p.id === state.robot.heldCupId)!;
    expect(heldPin.z - heldCup.z).toBeGreaterThan(2.5);

    // Release both away from any Goal -> floor separation pushes them apart (never inside each other)
    state = { ...state, actionCooldownSec: 0, robot: { ...state.robot, x: 0, y: -45, headingDeg: 0 } };
    state = stepDriverSim(state, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    for (let i = 0; i < 5; i++) {
      state = stepDriverSim(state, IDLE_INPUT, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    const relPin = state.pieces.find((p) => p.id === wallPin.id)!;
    const relCup = state.pieces.find((p) => p.id === wallCup.id)!;
    expect(Math.hypot(relPin.x - relCup.x, relPin.y - relCup.y)).toBeGreaterThanOrEqual(3.15);
  });

  it('seats pieces onto Goals when releasing claw (outtake) OR pressing score, and computes <SC2>-<SC4> scores', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0];
    let state = createInitialDriverSimState(cfg, 'skills');

    // Grab a yellow/yellow Pin + gray-up Cup
    const wallPin = state.pieces.find((p) => p.id === 'pin-wall-n-w')!;
    state = {
      ...state,
      robot: { ...state.robot, x: wallPin.x, y: wallPin.y - 12, headingDeg: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBe(wallPin.id);
    expect(state.robot.heldCupId).toBeTruthy();

    // Drive to Red Alliance Goal (-48, -24) and press DEACTIVATE/RELEASE CLAW (outtake: true)!
    // It must seat Level 1 Pin onto the Goal instead of dropping it on the floor!
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: -48, y: -38, headingDeg: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBeNull();
    const placedPin1 = state.pieces.find((p) => p.id === wallPin.id)!;
    expect(placedPin1.stackedOnGoalId).toBe('goal-red-1');
    expect(placedPin1.stackLevel).toBe(1);
    expect(placedPin1.z).toBeCloseTo(computeGoalStackZ('alliance-red', 1, 'pin'), 3);

    // Press outtake again to seat the held Cup (Level 2) onto Pin 1
    const heldCupId = state.robot.heldCupId!;
    state = { ...state, actionCooldownSec: 0 };
    state = stepDriverSim(state, { ...IDLE_INPUT, outtake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldCupId).toBeNull();
    const placedCup = state.pieces.find((p) => p.id === heldCupId)!;
    expect(placedCup.stackedOnGoalId).toBe('goal-red-1');
    expect(placedCup.stackLevel).toBe(2);

    // Grab a Red/Blue midfield Pin and stack it into the Cup (Level 3) using score: true
    const redPin = state.pieces.find((p) => p.id === 'pin-mid-w')!;
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: redPin.x, y: redPin.y - 12, headingDeg: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBe(redPin.id);

    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: -48, y: -38, headingDeg: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, score: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    const placedPin2 = state.pieces.find((p) => p.id === redPin.id)!;
    expect(placedPin2.stackedOnGoalId).toBe('goal-red-1');
    expect(placedPin2.stackLevel).toBe(3);

    const scoreBeforeToggle = computeOverrideScore(state, cfg);
    expect(scoreBeforeToggle.redPins).toBe(1);
    expect(scoreBeforeToggle.bluePins).toBe(0);
    expect(scoreBeforeToggle.redTotal).toBe(5);

    expect(isPointInMidfield(10, 10)).toBe(true);
    expect(isPointInMidfield(20, 20)).toBe(false);
  });

  it('cycles passive wall toggles through ALL 3 states (Yellow -> Red -> Blue -> Yellow) and never auto-flips nearby', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0]; // red alliance
    let state = createInitialDriverSimState(cfg, 'match');

    // Driving fast near West Toggle (10" off wall) must NOT auto-flip it
    state = { ...state, robot: { ...state.robot, x: -52, y: -10, headingDeg: 0, vx: 0, vy: 30 } };
    for (let i = 0; i < 15; i++) {
      state = stepDriverSim(state, { ...IDLE_INPUT, leftY: 1 }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    expect(state.toggles.find((t) => t.id === 'toggle-west')!.state).toBe('yellow');

    // Touch West Toggle and rotate through all 3 discrete faces: yellow -> red -> blue -> yellow
    const halfL = cfg.lengthIn / 2;
    const expectedOrder: Array<'red' | 'blue' | 'yellow'> = ['red', 'blue', 'yellow'];
    for (const expected of expectedOrder) {
      state = {
        ...state,
        actionCooldownSec: 0,
        toggles: state.toggles.map((t) => ({ ...t, contactCooldownSec: 0 })),
        robot: { ...state.robot, x: -72 + halfL + 0.5, y: 0, headingDeg: 270 },
      };
      state = stepDriverSim(state, { ...IDLE_INPUT, flipToggle: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
      const wt = state.toggles.find((t) => t.id === 'toggle-west')!;
      expect(wt.state).toBe(expected);
      expect(wt.touchingRobot).toBe(true);
    }
  });

  it('dispenses both Match Load Pins and Cups from own-alliance Match Loaders', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0]; // red alliance
    let state = createInitialDriverSimState(cfg, 'match');
    expect(state.loaderSupply.redPins).toBe(11);
    expect(state.loaderSupply.redCups).toBe(10);

    // Park right in front of Red SW Loader (-72, -60) facing West (270°)
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: -57, y: -60, headingDeg: 270 },
    };
    // First intake pulls a Match Load Pin
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBeTruthy();
    expect(state.loaderSupply.redPins).toBe(10);

    // Second intake pulls a Match Load Cup
    state = { ...state, actionCooldownSec: 0 };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldCupId).toBeTruthy();
    expect(state.loaderSupply.redCups).toBe(9);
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
