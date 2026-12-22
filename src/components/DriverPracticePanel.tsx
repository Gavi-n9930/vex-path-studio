import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PauseIcon, PlayIcon, ResetIcon } from './Icons.tsx';
import {
  DEFAULT_CONTROLLER_TUNING,
  PRACTICE_ROBOT_PRESETS,
  computeOverrideScore,
  createInitialDriverSimState,
  robotFromDrivetrainConfig,
  stepDriverSim,
  type BrakeMode,
  type CameraStation,
  type ChassisFinish,
  type ControlScheme,
  type ControllerTuning,
  type DriveBaseKind,
  type DriveCurveKind,
  type DriverSimState,
  type EyeHeightPreset,
  type MechanismKind,
  type PracticeRobotConfig,
  type PracticeTimerMode,
  type WheelSetupKind,
} from '../engine/driverSim.ts';
import { renderDriverPracticeFrame } from '../engine/practiceRenderer3d.ts';
import type { DrivetrainConfig } from '../engine/types.ts';
import { useGamepad } from '../hooks/useGamepad.ts';

interface DriverPracticePanelProps {
  drivetrain: DrivetrainConfig;
}

const FINISH_OPTIONS: ReadonlyArray<{ id: ChassisFinish; label: string; swatch: string }> = [
  { id: 'silver', label: 'Silver', swatch: '#c7ccd4' },
  { id: 'graphite', label: 'Graphite', swatch: '#3f444d' },
  { id: 'blue', label: 'Blue', swatch: '#1c7ed6' },
  { id: 'red', label: 'Red', swatch: '#d63333' },
  { id: 'violet', label: 'Violet', swatch: '#6f42c1' },
  { id: 'gold', label: 'Gold', swatch: '#d4a017' },
];

const CAMERA_CYCLE: ReadonlyArray<CameraStation> = ['red-station', 'blue-station', 'audience'];

function useSystemDarkMode(): boolean {
  const [dark, setDark] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return dark;
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function DriverPracticePanel({ drivetrain }: DriverPracticePanelProps) {
  const [robotCfg, setRobotCfg] = useState<PracticeRobotConfig>(() => ({
    ...PRACTICE_ROBOT_PRESETS[0],
  }));
  const [tuning, setTuning] = useState<ControllerTuning>(() => ({
    ...DEFAULT_CONTROLLER_TUNING,
  }));
  const [station, setStation] = useState<CameraStation>('red-station');
  const [eyeHeight, setEyeHeight] = useState<EyeHeightPreset>('standard');
  const [timerMode, setTimerMode] = useState<PracticeTimerMode>('free');

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<DriverSimState>(createInitialDriverSimState(robotCfg, timerMode));
  const robotCfgRef = useRef<PracticeRobotConfig>(robotCfg);
  const tuningRef = useRef<ControllerTuning>(tuning);
  const stationRef = useRef<CameraStation>(station);
  const eyeHeightRef = useRef<EyeHeightPreset>(eyeHeight);
  const isDarkRef = useRef<boolean>(false);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 720, height: 450 });

  const isDark = useSystemDarkMode();
  const { readInput, consumeEdgeActions, diagnostics } = useGamepad(true);

  const [hud, setHud] = useState(() => ({
    score: computeOverrideScore(simRef.current, robotCfg),
    x: simRef.current.robot.x,
    y: simRef.current.robot.y,
    headingDeg: simRef.current.robot.headingDeg,
    speedIps: 0,
    liftLevel: simRef.current.robot.liftTargetLevel,
    clawOpen: simRef.current.robot.clawOpen,
    clawFlipped: simRef.current.robot.clawFlipped,
    holdingPin: Boolean(simRef.current.robot.heldPinId),
    holdingCup: Boolean(simRef.current.robot.heldCupId),
    timeRemainingSec: simRef.current.timeRemainingSec,
    timerRunning: simRef.current.timerRunning,
    lastActionNote: simRef.current.lastActionNote,
  }));

  useEffect(() => {
    robotCfgRef.current = robotCfg;
  }, [robotCfg]);
  useEffect(() => {
    tuningRef.current = tuning;
  }, [tuning]);
  useEffect(() => {
    stationRef.current = station;
  }, [station]);
  useEffect(() => {
    eyeHeightRef.current = eyeHeight;
  }, [eyeHeight]);
  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  const resetField = useCallback(
    (nextCfg = robotCfgRef.current, nextMode = simRef.current.timerMode) => {
      simRef.current = createInitialDriverSimState(nextCfg, nextMode);
      setHud({
        score: computeOverrideScore(simRef.current, nextCfg),
        x: simRef.current.robot.x,
        y: simRef.current.robot.y,
        headingDeg: simRef.current.robot.headingDeg,
        speedIps: 0,
        liftLevel: 0,
        clawOpen: simRef.current.robot.clawOpen,
        clawFlipped: false,
        holdingPin: Boolean(simRef.current.robot.heldPinId),
        holdingCup: Boolean(simRef.current.robot.heldCupId),
        timeRemainingSec: simRef.current.timeRemainingSec,
        timerRunning: false,
        lastActionNote: simRef.current.lastActionNote,
      });
    },
    [],
  );

  const toggleTimer = useCallback(() => {
    const s = simRef.current;
    if (s.timerMode === 'free') return;
    if (s.timeRemainingSec <= 0) {
      resetField(robotCfgRef.current, s.timerMode);
      simRef.current.timerRunning = true;
    } else {
      s.timerRunning = !s.timerRunning;
    }
    setHud((prev) => ({
      ...prev,
      timerRunning: simRef.current.timerRunning,
      timeRemainingSec: simRef.current.timeRemainingSec,
    }));
  }, [resetField]);

  const handleTimerModeChange = useCallback(
    (nextMode: PracticeTimerMode) => {
      setTimerMode(nextMode);
      resetField(robotCfgRef.current, nextMode);
    },
    [resetField],
  );

  const handleAllianceChange = useCallback(
    (alliance: 'red' | 'blue') => {
      const nextCfg = { ...robotCfgRef.current, alliance };
      setRobotCfg(nextCfg);
      setStation(alliance === 'red' ? 'red-station' : 'blue-station');
      resetField(nextCfg, simRef.current.timerMode);
    },
    [resetField],
  );

  const handleSelectPreset = useCallback(
    (preset: PracticeRobotConfig) => {
      const nextCfg = { ...preset };
      setRobotCfg(nextCfg);
      setStation(nextCfg.alliance === 'red' ? 'red-station' : 'blue-station');
      resetField(nextCfg, simRef.current.timerMode);
    },
    [resetField],
  );

  const handleSyncDrivetrain = useCallback(() => {
    const synced = robotFromDrivetrainConfig(drivetrain, robotCfgRef.current.alliance);
    setRobotCfg(synced);
    simRef.current.lastActionNote = `Synced "${synced.name}" from Drivetrain tab.`;
  }, [drivetrain]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 80 && rect.height > 80) {
        sizeRef.current = { width: Math.round(rect.width), height: Math.round(rect.height) };
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Main 60fps Driver Practice simulation & 3D station render loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastHudPush = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const edges = consumeEdgeActions();
      if (edges.cycleCamera) {
        const nextIdx = (CAMERA_CYCLE.indexOf(stationRef.current) + 1) % CAMERA_CYCLE.length;
        const nextCam = CAMERA_CYCLE[nextIdx];
        stationRef.current = nextCam;
        setStation(nextCam);
      }
      if (edges.resetField) {
        resetField(robotCfgRef.current, simRef.current.timerMode);
      }
      if (edges.toggleTimer) {
        toggleTimer();
      }

      const input = readInput();
      simRef.current = stepDriverSim(
        simRef.current,
        input,
        robotCfgRef.current,
        tuningRef.current,
        dt,
      );

      const canvas = canvasRef.current;
      if (canvas) {
        const { width, height } = sizeRef.current;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = Math.round(width * dpr);
        const targetH = Math.round(height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderDriverPracticeFrame(
            ctx,
            width,
            height,
            simRef.current,
            robotCfgRef.current,
            stationRef.current,
            eyeHeightRef.current,
            isDarkRef.current,
          );
        }
      }

      if (now - lastHudPush > 80) {
        lastHudPush = now;
        const cur = simRef.current;
        setHud({
          score: computeOverrideScore(cur, robotCfgRef.current),
          x: cur.robot.x,
          y: cur.robot.y,
          headingDeg: cur.robot.headingDeg,
          speedIps: Math.hypot(cur.robot.vx, cur.robot.vy),
          liftLevel: cur.robot.liftTargetLevel,
          clawOpen: cur.robot.clawOpen,
          clawFlipped: cur.robot.clawFlipped,
          holdingPin: Boolean(cur.robot.heldPinId),
          holdingCup: Boolean(cur.robot.heldCupId),
          timeRemainingSec: cur.timeRemainingSec,
          timerRunning: cur.timerRunning,
          lastActionNote: cur.lastActionNote,
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [consumeEdgeActions, readInput, resetField, toggleTimer]);

  const holdingLabel = useMemo(() => {
    if (hud.holdingPin && hud.holdingCup) return '1 Pin · 1 Cup';
    if (hud.holdingPin) return '1 Pin';
    if (hud.holdingCup) return '1 Cup';
    return 'Empty';
  }, [hud.holdingPin, hud.holdingCup]);

  const liftLabel =
    robotCfg.mechanism === 'claw-cascade'
      ? hud.liftLevel === 3
        ? 'Stage 3'
        : hud.liftLevel === 2
          ? 'Stage 2'
          : hud.liftLevel === 1
            ? 'Stage 1'
            : 'Floor'
      : hud.liftLevel >= 2
        ? 'Tall Goal'
        : hud.liftLevel === 1
          ? 'Short Goal'
          : 'Floor';
  const clawLabel = `${hud.clawOpen < 0.35 ? 'Clamped' : 'Open'}${hud.clawFlipped ? ' · 180°' : ''}`;

  return (
    <div className="practice-layout">
      <div className="practice-main-col">
        <section className="field-stage" aria-label="Driver practice 3D station viewport">
          <div className="field-header-bar">
            <div className="score-row">
              <span className="score-pill score-pill--red tabular">
                Red {hud.score.redTotal}
              </span>
              <span className="score-pill score-pill--blue tabular">
                Blue {hud.score.blueTotal}
              </span>
              {hud.score.inMidfield && (
                <span className="badge badge--ok">Midfield +8</span>
              )}
            </div>

            <div className="practice-timer-controls">
              <div className="segmented" role="group" aria-label="Practice timer mode">
                {(
                  [
                    ['free', 'Free'],
                    ['match', '1:45'],
                    ['skills', '1:00'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    id={`btn-practice-mode-${mode}`}
                    type="button"
                    aria-pressed={timerMode === mode}
                    onClick={() => handleTimerModeChange(mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {timerMode !== 'free' && (
                <button
                  id="btn-practice-timer-toggle"
                  type="button"
                  className="btn btn--tinted btn--sm tabular"
                  onClick={toggleTimer}
                >
                  {hud.timerRunning ? <PauseIcon width={13} height={13} /> : <PlayIcon width={13} height={13} />}
                  <span>{formatClock(hud.timeRemainingSec)}</span>
                </button>
              )}
              <button
                id="btn-practice-reset"
                type="button"
                className="btn btn--neutral btn--sm"
                onClick={() => resetField(robotCfg, timerMode)}
              >
                <ResetIcon width={14} height={14} />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="practice-camera-bar">
            <div className="segmented" role="group" aria-label="Standing driver station camera">
              {(
                [
                  ['red-station', 'Red Station'],
                  ['blue-station', 'Blue Station'],
                  ['audience', 'Audience'],
                ] as const
              ).map(([camId, label]) => (
                <button
                  key={camId}
                  id={`btn-camera-${camId}`}
                  type="button"
                  aria-pressed={station === camId}
                  onClick={() => setStation(camId)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="field-view-switches" role="group" aria-label="Viewer eye height">
              {(
                [
                  ['standard', 'Eye Level'],
                  ['tall', 'Tall'],
                  ['bleacher', 'Bleacher'],
                ] as const
              ).map(([hId, label]) => (
                <button
                  key={hId}
                  id={`btn-eye-${hId}`}
                  type="button"
                  className="view-toggle-btn"
                  aria-pressed={eyeHeight === hId}
                  onClick={() => setEyeHeight(hId)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div ref={wrapRef} className="practice-canvas-wrap">
            <canvas
              ref={canvasRef}
              id="practice-canvas"
              className="practice-canvas"
              role="img"
              aria-label={`Fixed 3D ${station} view of the VEX V5 Override field with ${robotCfg.name} at (${hud.x.toFixed(1)}, ${hud.y.toFixed(1)}) inches, heading ${Math.round(hud.headingDeg)} degrees.`}
            />
          </div>

          <div className="practice-hud-row">
            <span className="tabular">
              Pose: ({hud.x.toFixed(1)}&Prime;, {hud.y.toFixed(1)}&Prime;) &middot; {Math.round(hud.headingDeg)}&deg; &middot;{' '}
              {hud.speedIps.toFixed(1)} in/s
            </span>
            <span className="tabular">
              Hold: <strong>{holdingLabel}</strong> &middot;{' '}
              {robotCfg.mechanism === 'claw-cascade' ? (
                <>
                  Claw: <strong>{clawLabel}</strong> &middot; Cascade: <strong>{liftLabel}</strong>
                </>
              ) : (
                <>
                  Lift: <strong>{liftLabel}</strong>
                </>
              )}
            </span>
          </div>
          <div className="practice-note" role="status">
            {hud.lastActionNote}
          </div>
        </section>

        <section className="card gamepad-card" aria-label="Xbox controller status and mappings">
          <div className="gamepad-header">
            <div>
              <h2 className="t-title-3">Xbox Controller</h2>
              <p className="view-subtitle" style={{ marginTop: 2 }}>
                {diagnostics.connected
                  ? diagnostics.controllerName || 'Standard Xbox Controller'
                  : 'Connect an Xbox controller via USB or Bluetooth and press any button.'}
              </p>
            </div>
            <span className={`badge ${diagnostics.connected ? 'badge--ok' : 'badge--warn'}`}>
              {diagnostics.connected ? 'Connected' : 'Standby'}
            </span>
          </div>

          <div className="gamepad-body">
            <div className="stick-pads" aria-hidden="true">
              <div className="stick-pad-wrap">
                <div className="stick-pad">
                  <span
                    className="stick-dot"
                    style={{
                      transform: `translate(${diagnostics.leftX * 16}px, ${-diagnostics.leftY * 16}px)`,
                    }}
                  />
                </div>
                <span className="list-row-sub">LS</span>
              </div>
              <div className="stick-pad-wrap">
                <div className="stick-pad">
                  <span
                    className="stick-dot"
                    style={{
                      transform: `translate(${diagnostics.rightX * 16}px, ${-diagnostics.rightY * 16}px)`,
                    }}
                  />
                </div>
                <span className="list-row-sub">RS</span>
              </div>
            </div>

            <div className="gamepad-legend">
              <div><strong>Xbox:</strong> L/R Sticks Drive &middot; <code>RT</code> Grab / Load &middot; <code>LT/B</code> or <code>A</code> Release / Stack &middot; <code>R3/D-Up</code> Flip Claw 180° &middot; <code>X</code> Toggle Y/R/B &middot; <code>LB/RB</code> Cascade &middot; <code>Y</code> Camera &middot; <code>Start</code> Timer &middot; <code>Back</code> Reset</div>
              <div><strong>Keyboard:</strong> <code>WASD</code>/Arrows Drive &middot; <code>Q/E</code> Strafe &middot; <code>Space/F</code> Grab / Load &middot; <code>V/G</code> Release / Stack &middot; <code>X</code> Flip Claw 180° &middot; <code>T</code> Toggle Y/R/B &middot; <code>Shift</code> Cascade &middot; <code>C</code> Camera &middot; <code>R</code> Reset</div>
            </div>
          </div>
        </section>
      </div>

      <aside className="inspector-stack" aria-label="Robot presets and controller customization">
        <section aria-label="Robot presets">
          <div className="section-header">
            <h2 className="section-title">Robot Presets</h2>
            <button
              id="btn-sync-drivetrain"
              type="button"
              className="btn btn--tinted btn--sm"
              onClick={handleSyncDrivetrain}
            >
              Sync Drivetrain
            </button>
          </div>
          <div className="grouped-list">
            {PRACTICE_ROBOT_PRESETS.map((preset) => {
              const selected = robotCfg.id === preset.id;
              return (
                <button
                  key={preset.id}
                  id={`practice-preset-${preset.id}`}
                  type="button"
                  className={`list-row list-row--clickable ${selected ? 'list-row--selected' : ''}`}
                  onClick={() => handleSelectPreset(preset)}
                >
                  <span className="list-row-label">
                    <span style={{ fontWeight: selected ? 600 : 500 }}>{preset.name}</span>
                    <span className="list-row-sub">{preset.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section aria-label="Robot customization">
          <div className="section-header">
            <h2 className="section-title">Robot Build</h2>
          </div>
          <div className="grouped-list">
            <div className="list-row">
              <span className="list-row-label">Alliance</span>
              <div className="segmented" role="group" aria-label="Alliance side">
                <button
                  id="btn-practice-alliance-red"
                  type="button"
                  aria-pressed={robotCfg.alliance === 'red'}
                  onClick={() => handleAllianceChange('red')}
                >
                  Red
                </button>
                <button
                  id="btn-practice-alliance-blue"
                  type="button"
                  aria-pressed={robotCfg.alliance === 'blue'}
                  onClick={() => handleAllianceChange('blue')}
                >
                  Blue
                </button>
              </div>
            </div>

            <div className="list-row">
              <span className="list-row-label">Drive Base</span>
              <div className="segmented" role="group" aria-label="Drive base type">
                {(
                  [
                    ['tank', 'Tank'],
                    ['x-drive', 'X-Drive'],
                  ] as ReadonlyArray<[DriveBaseKind, string]>
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    id={`btn-drivebase-${kind}`}
                    type="button"
                    aria-pressed={robotCfg.driveBase === kind}
                    onClick={() => setRobotCfg((c) => ({ ...c, driveBase: kind }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="list-row">
              <label htmlFor="practice-rpm-select" className="list-row-label">
                Wheel Speed
              </label>
              <select
                id="practice-rpm-select"
                className="field-input field-input--select"
                value={robotCfg.wheelRpm}
                onChange={(e) =>
                  setRobotCfg((c) => ({
                    ...c,
                    wheelRpm: Number(e.target.value) as PracticeRobotConfig['wheelRpm'],
                  }))
                }
              >
                <option value={200}>200 RPM</option>
                <option value={300}>300 RPM</option>
                <option value={360}>360 RPM</option>
                <option value={450}>450 RPM</option>
                <option value={600}>600 RPM</option>
              </select>
            </div>

            <div className="list-row">
              <label htmlFor="practice-wheel-select" className="list-row-label">
                Wheel Setup
              </label>
              <select
                id="practice-wheel-select"
                className="field-input field-input--select"
                value={robotCfg.wheelSetup}
                onChange={(e) =>
                  setRobotCfg((c) => ({
                    ...c,
                    wheelSetup: e.target.value as WheelSetupKind,
                  }))
                }
              >
                <option value="all-omni">All-Omni</option>
                <option value="traction-mid">Traction Mid</option>
                <option value="high-grip">High-Grip</option>
              </select>
            </div>

            <div className="list-row">
              <label htmlFor="practice-mech-select" className="list-row-label">
                Mechanism
              </label>
              <select
                id="practice-mech-select"
                className="field-input field-input--select"
                value={robotCfg.mechanism}
                onChange={(e) =>
                  setRobotCfg((c) => ({
                    ...c,
                    mechanism: e.target.value as MechanismKind,
                  }))
                }
              >
                <option value="claw-cascade">Claw + 3-Stage Cascade</option>
                <option value="stacker">Stacker Lift</option>
                <option value="toggle-arm">Toggle Bumper</option>
                <option value="midfield-wedge">Midfield Wedge</option>
              </select>
            </div>

            <div className="list-row">
              <label htmlFor="practice-width-range" className="list-row-label">
                Width
              </label>
              <div className="slider-inline">
                <input
                  id="practice-width-range"
                  type="range"
                  min={13}
                  max={18}
                  step={0.5}
                  value={robotCfg.widthIn}
                  onChange={(e) => setRobotCfg((c) => ({ ...c, widthIn: Number(e.target.value) }))}
                />
                <span className="range-value">{robotCfg.widthIn.toFixed(1)}&Prime;</span>
              </div>
            </div>

            <div className="list-row">
              <label htmlFor="practice-length-range" className="list-row-label">
                Length
              </label>
              <div className="slider-inline">
                <input
                  id="practice-length-range"
                  type="range"
                  min={13}
                  max={18}
                  step={0.5}
                  value={robotCfg.lengthIn}
                  onChange={(e) => setRobotCfg((c) => ({ ...c, lengthIn: Number(e.target.value) }))}
                />
                <span className="range-value">{robotCfg.lengthIn.toFixed(1)}&Prime;</span>
              </div>
            </div>

            <div className="list-row">
              <span className="list-row-label">Finish</span>
              <div className="finish-swatches" role="group" aria-label="Chassis anodized finish">
                {FINISH_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    id={`btn-finish-${opt.id}`}
                    type="button"
                    className="finish-swatch"
                    style={{ background: opt.swatch }}
                    aria-label={`${opt.label} finish`}
                    aria-pressed={robotCfg.finish === opt.id}
                    title={opt.label}
                    onClick={() => setRobotCfg((c) => ({ ...c, finish: opt.id }))}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Xbox controller tuning">
          <div className="section-header">
            <h2 className="section-title">Controller Tuning</h2>
          </div>
          <div className="grouped-list">
            <div className="list-row">
              <label htmlFor="practice-scheme-select" className="list-row-label">
                Layout
              </label>
              <select
                id="practice-scheme-select"
                className="field-input field-input--select"
                value={tuning.controlScheme}
                onChange={(e) =>
                  setTuning((t) => ({ ...t, controlScheme: e.target.value as ControlScheme }))
                }
              >
                <option value="split-arcade">Split Arcade</option>
                <option value="tank">Tank Drive</option>
                <option value="single-arcade">Single Stick</option>
              </select>
            </div>

            <div className="list-row">
              <label htmlFor="practice-curve-select" className="list-row-label">
                Drive Curve
              </label>
              <select
                id="practice-curve-select"
                className="field-input field-input--select"
                value={tuning.driveCurve}
                onChange={(e) =>
                  setTuning((t) => ({ ...t, driveCurve: e.target.value as DriveCurveKind }))
                }
              >
                <option value="vex-expo">VEX Expo</option>
                <option value="cubic">Cubic</option>
                <option value="linear">Linear</option>
              </select>
            </div>

            <div className="list-row">
              <span className="list-row-label">Brake Mode</span>
              <div className="segmented" role="group" aria-label="Motor brake mode">
                {(
                  [
                    ['coast', 'Coast'],
                    ['brake', 'Brake'],
                    ['hold', 'Hold'],
                  ] as ReadonlyArray<[BrakeMode, string]>
                ).map(([m, label]) => (
                  <button
                    key={m}
                    id={`btn-brake-${m}`}
                    type="button"
                    aria-pressed={tuning.brakeMode === m}
                    onClick={() => setTuning((t) => ({ ...t, brakeMode: m }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="list-row">
              <label htmlFor="practice-deadzone-range" className="list-row-label">
                Deadzone
              </label>
              <div className="slider-inline">
                <input
                  id="practice-deadzone-range"
                  type="range"
                  min={0}
                  max={0.2}
                  step={0.01}
                  value={tuning.deadzone}
                  onChange={(e) =>
                    setTuning((t) => ({ ...t, deadzone: Number(e.target.value) }))
                  }
                />
                <span className="range-value">{Math.round(tuning.deadzone * 100)}%</span>
              </div>
            </div>

            <div className="list-row">
              <label htmlFor="practice-turnsens-range" className="list-row-label">
                Turn Rate
              </label>
              <div className="slider-inline">
                <input
                  id="practice-turnsens-range"
                  type="range"
                  min={0.5}
                  max={1.2}
                  step={0.05}
                  value={tuning.turnSensitivity}
                  onChange={(e) =>
                    setTuning((t) => ({ ...t, turnSensitivity: Number(e.target.value) }))
                  }
                />
                <span className="range-value">{Math.round(tuning.turnSensitivity * 100)}%</span>
              </div>
            </div>
          </div>
        </section>
      </aside>
    </div>
  );
}
