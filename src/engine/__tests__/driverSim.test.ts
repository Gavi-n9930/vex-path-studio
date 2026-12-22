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
    const tankCfg = PRACTICE_ROBOT_PRESETS[0]; // red starts at (-62, -36) heading 90° (+X East)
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

    // Tank mode with leftY = 1, rightY = -1 turns CW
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

    // X-drive strafes right (-Y when heading 90° East) on leftX = 1
    const xCfg = PRACTICE_ROBOT_PRESETS.find((p) => p.driveBase === 'x-drive')!;
    let xState = createInitialDriverSimState(xCfg, 'free');
    const startY = xState.robot.y;
    for (let i = 0; i < 10; i++) {
      xState = stepDriverSim(xState, { ...IDLE_INPUT, leftX: 1 }, xCfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    expect(xState.robot.y).toBeLessThan(startY - 0.5);
  });

  it('clamps the robot cleanly inside the 144×144 in field perimeter', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0];
    let state = createInitialDriverSimState(cfg, 'free');
    state = { ...state, robot: { ...state.robot, x: -60, y: 0, headingDeg: 270 } };
    for (let i = 0; i < 60; i++) {
      state = stepDriverSim(state, { ...IDLE_INPUT, leftY: 1 }, cfg, DEFAULT_CONTROLLER_TUNING, 0.03);
    }
    expect(state.robot.x).toBeGreaterThanOrEqual(-72 + cfg.lengthIn / 2 - 0.05);
    expect(Math.abs(state.robot.x)).toBeLessThanOrEqual(72);
    expect(Math.abs(state.robot.y)).toBeLessThanOrEqual(72);
  });

  it('stacks Pin -> Cup -> Pin on a Goal and scores visible halves per <SC2>/<SC3>/<SC4>', () => {
    const cfg = PRACTICE_ROBOT_PRESETS[0]; // Claw + 3-Stage Cascade (red)
    let state = createInitialDriverSimState(cfg, 'skills'); // empty neutral goals for clean counting

    // 1. Grab a Cup and a yellow/yellow Pin at (-24, 70.4)
    const wallPin = state.pieces.find((p) => p.id === 'pin-wall-n-w')!;
    state = {
      ...state,
      robot: { ...state.robot, x: wallPin.x, y: wallPin.y - 12, headingDeg: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBe(wallPin.id);
    expect(state.robot.heldCupId).toBeTruthy();

    // 2. Drive to Red Alliance Goal (-48, -24) and place Pin (Level 1), then Cup (Level 2)
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: -48, y: -38, headingDeg: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, score: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldPinId).toBeNull();
    const placedPin1 = state.pieces.find((p) => p.id === wallPin.id)!;
    expect(placedPin1.stackedOnGoalId).toBe('goal-red-1');
    expect(placedPin1.stackLevel).toBe(1);
    expect(placedPin1.z).toBeCloseTo(computeGoalStackZ('alliance-red', 1, 'pin'), 3);

    // Place held Cup (gray-up) onto Level 1 Pin (clear bottom half keeps Pin 1 top half visible!)
    const heldCupId = state.robot.heldCupId!;
    state = { ...state, actionCooldownSec: 0 };
    state = stepDriverSim(state, { ...IDLE_INPUT, score: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    expect(state.robot.heldCupId).toBeNull();
    const placedCup = state.pieces.find((p) => p.id === heldCupId)!;
    expect(placedCup.stackedOnGoalId).toBe('goal-red-1');
    expect(placedCup.stackLevel).toBe(2);
    expect(placedCup.z).toBeGreaterThan(placedPin1.z);

    // 3. Grab a Red/Blue midfield Pin and stack it into the Cup (Level 3)
    const redPin = state.pieces.find((p) => p.id === 'pin-mid-w')!; // top red, bottom blue
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: redPin.x, y: redPin.y - 12, headingDeg: 0 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, intake: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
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

    // Verify SC3 visibility:
    // - Pin 1 (yellow/yellow) bottom is in opaque Goal (hidden), top is in gray-up Cup's CLEAR bottom (visible!)
    // - Pin 2 (top red, bottom blue) bottom is in gray-up Cup's OPAQUE top (hidden!), top red is exposed (visible = 5 pts Red!)
    const scoreBeforeToggle = computeOverrideScore(state, cfg);
    expect(scoreBeforeToggle.redPins).toBe(1);
    expect(scoreBeforeToggle.bluePins).toBe(0); // Blue bottom half hidden inside opaque gray cup top!
    expect(scoreBeforeToggle.redOwnedYellow).toBe(0); // West Toggle still yellow
    expect(scoreBeforeToggle.redTotal).toBe(5);

    // 4. Touch West Toggle at x = -72 + halfL and flip it to Red, then back off so <SC4> counts it!
    const halfL = cfg.lengthIn / 2;
    state = {
      ...state,
      actionCooldownSec: 0,
      robot: { ...state.robot, x: -72 + halfL + 0.5, y: 0, headingDeg: 270 },
    };
    state = stepDriverSim(state, { ...IDLE_INPUT, flipToggle: true }, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    const westToggleTouching = state.toggles.find((t) => t.id === 'toggle-west')!;
    expect(westToggleTouching.state).toBe('red');
    expect(westToggleTouching.touchingRobot).toBe(true);
    // While still touching the Toggle, <SC4> says it does not own yellow pins yet
    expect(computeOverrideScore(state, cfg).redOwnedYellow).toBe(0);

    // Back off from wall so robot is no longer touching the Toggle
    state = {
      ...state,
      robot: { ...state.robot, x: -45, y: 0, headingDeg: 270 },
    };
    state = stepDriverSim(state, IDLE_INPUT, cfg, DEFAULT_CONTROLLER_TUNING, 0.02);
    const scoreAfterBackoff = computeOverrideScore(state, cfg);
    expect(scoreAfterBackoff.redOwnedYellow).toBe(1);
    expect(scoreAfterBackoff.redTotal).toBe(15); // 5 (red half) + 10 (owned yellow half)

    // Midfield diamond check
    expect(isPointInMidfield(10, 10)).toBe(true);
    expect(isPointInMidfield(20, 20)).toBe(false);
  });

  it('keeps wall toggles strictly passive (never auto-flips when driving nearby)', () => {
    const toggleBot = PRACTICE_ROBOT_PRESETS.find((p) => p.mechanism === 'toggle-arm')!;
    let state = createInitialDriverSimState(toggleBot, 'match');
    // Drive fast right next to West Toggle (10" away from wall, NOT touching)
    state = {
      ...state,
      robot: { ...state.robot, x: -52, y: -10, headingDeg: 0, vx: 0, vy: 30 },
    };
    for (let i = 0; i < 20; i++) {
      state = stepDriverSim(state, { ...IDLE_INPUT, leftY: 1 }, toggleBot, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    const westToggle = state.toggles.find((t) => t.id === 'toggle-west')!;
    expect(westToggle.state).toBe('yellow');
    expect(westToggle.touchingRobot).toBe(false);

    // Now drive directly into the West Toggle wall to physically push it
    state = {
      ...state,
      robot: { ...state.robot, x: -60, y: 0, headingDeg: 270, vx: -25, vy: 0 },
    };
    for (let i = 0; i < 25; i++) {
      state = stepDriverSim(state, { ...IDLE_INPUT, leftY: 1 }, toggleBot, DEFAULT_CONTROLLER_TUNING, 0.02);
    }
    const westToggleAfterPush = state.toggles.find((t) => t.id === 'toggle-west')!;
    expect(westToggleAfterPush.state).toBe(toggleBot.alliance);
  });

  it('supports 3-stage cascade lift levels and claw clamp animation on the detailed preset', () => {
    const cascadeCfg = PRACTICE_ROBOT_PRESETS[0];
    expect(cascadeCfg.mechanism).toBe('claw-cascade');
    let state = createInitialDriverSimState(cascadeCfg, 'free');
    expect(state.robot.liftTargetLevel).toBe(0);

    // Step through all 3 cascade stages
    for (let lvl = 1; lvl <= 3; lvl++) {
      state = { ...state, actionCooldownSec: 0 };
      state = stepDriverSim(state, { ...IDLE_INPUT, liftUp: true }, cascadeCfg, DEFAULT_CONTROLLER_TUNING, 0.02);
      expect(state.robot.liftTargetLevel).toBe(lvl);
    }
    for (let i = 0; i < 30; i++) {
      state = stepDriverSim(state, IDLE_INPUT, cascadeCfg, DEFAULT_CONTROLLER_TUNING, 0.03);
    }
    expect(state.robot.liftHeightIn).toBeGreaterThan(20);
  });

  it('projects all 4 field corners inside viewport from all 3 fixed human driver stations', () => {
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
