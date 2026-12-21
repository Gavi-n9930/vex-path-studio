import { DRIVETRAIN_PRESETS } from '../engine/presets.ts';
import type {
  CartridgeRpm,
  DrivetrainConfig,
  DrivetrainMetrics,
  MotorCount,
  WheelDiameterIn,
} from '../engine/types.ts';

interface DrivetrainPanelProps {
  config: DrivetrainConfig;
  metrics: DrivetrainMetrics;
  onChange: (next: DrivetrainConfig) => void;
  onRequestReset: () => void;
  onSave: () => void;
  isSaving: boolean;
}

const GEAR_PRESETS: { label: string; driving: number; driven: number }[] = [
  { label: '36:60', driving: 36, driven: 60 },
  { label: '36:48', driving: 36, driven: 48 },
  { label: '1:1', driving: 36, driven: 36 },
  { label: '48:36', driving: 48, driven: 36 },
];

export function DrivetrainPanel({
  config,
  metrics,
  onChange,
  onRequestReset,
  onSave,
  isSaving,
}: DrivetrainPanelProps) {
  const update = <K extends keyof DrivetrainConfig>(key: K, value: DrivetrainConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  return (
    <div className="page-stack">
      <div className="segmented segmented--full" role="group" aria-label="Drivetrain presets">
        {DRIVETRAIN_PRESETS.map((preset) => {
          const isMatch =
            config.cartridgeRpm === preset.config.cartridgeRpm &&
            config.motorCount === preset.config.motorCount &&
            config.drivingTeeth === preset.config.drivingTeeth &&
            config.drivenTeeth === preset.config.drivenTeeth &&
            config.wheelDiameterIn === preset.config.wheelDiameterIn;
          return (
            <button
              key={preset.id}
              id={`preset-${preset.id}`}
              type="button"
              aria-pressed={isMatch}
              onClick={() => onChange({ ...preset.config })}
              title={preset.description}
            >
              {preset.shortLabel}
            </button>
          );
        })}
      </div>

      <section className="metrics-summary-row" aria-label="Key drivetrain performance metrics">
        <div className="metric-summary-card">
          <span className="metric-summary-label">Wheel Speed</span>
          <span className="metric-summary-value">{Math.round(metrics.wheelRpm)} RPM</span>
          <span className="metric-summary-sub">
            {config.drivingTeeth}:{config.drivenTeeth} ({metrics.gearRatio.toFixed(2)}&times;)
          </span>
        </div>
        <div className="metric-summary-card">
          <span className="metric-summary-label">Realistic Speed</span>
          <span className="metric-summary-value">{metrics.realisticSpeedKph.toFixed(1)} km/h</span>
          <span className="metric-summary-sub">
            {metrics.realisticSpeedInPerSec.toFixed(1)} in/s at {Math.round(config.efficiency * 100)}% eff.
          </span>
        </div>
        <div className="metric-summary-card">
          <span className="metric-summary-label">Max Linear Accel</span>
          <span className="metric-summary-value">
            {metrics.maxLinearAccelInPerSec2.toFixed(0)} in/s&sup2;
          </span>
          <span className="metric-summary-sub">
            {metrics.motorLimitedAccelInPerSec2 < metrics.tractionLimitedAccelInPerSec2
              ? 'Motor torque limited'
              : 'Traction limited'}
          </span>
        </div>
      </section>

      <div className="two-col-grid">
        <section aria-label="Drivetrain hardware configuration">
          <div className="section-header">
            <h2 className="section-title">Hardware Configuration</h2>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                id="btn-save-drivetrain"
                type="button"
                className="btn btn--tinted btn--sm"
                disabled={isSaving}
                onClick={onSave}
              >
                {isSaving ? 'Saving…' : 'Save Drivetrain'}
              </button>
              <button
                id="btn-reset-defaults"
                type="button"
                className="btn btn--plain btn--sm"
                onClick={onRequestReset}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="grouped-list">
            <div className="list-row">
              <label htmlFor="dt-robot-name" className="list-row-label">
                Profile Name
              </label>
              <input
                id="dt-robot-name"
                type="text"
                className="field-input field-input--wide"
                value={config.robotName}
                onChange={(e) => update('robotName', e.target.value)}
              />
            </div>

            <div className="list-row">
              <span className="list-row-label">
                <span>Motor Cartridge</span>
                <span className="list-row-sub">V5 11W Smart Motor</span>
              </span>
              <div className="segmented" role="group" aria-label="Motor cartridge RPM">
                {([100, 200, 600] as CartridgeRpm[]).map((rpm) => (
                  <button
                    key={rpm}
                    id={`btn-cartridge-${rpm}`}
                    type="button"
                    aria-pressed={config.cartridgeRpm === rpm}
                    onClick={() => update('cartridgeRpm', rpm)}
                  >
                    {rpm}
                  </button>
                ))}
              </div>
            </div>

            <div className="list-row">
              <span className="list-row-label">Drive Motors</span>
              <div className="segmented" role="group" aria-label="Drive motor count">
                {([2, 4, 6, 8] as MotorCount[]).map((cnt) => (
                  <button
                    key={cnt}
                    id={`btn-motors-${cnt}`}
                    type="button"
                    aria-pressed={config.motorCount === cnt}
                    onClick={() => update('motorCount', cnt)}
                  >
                    {cnt}M
                  </button>
                ))}
              </div>
            </div>

            <div className="list-row">
              <span className="list-row-label">Gear Ratio Preset</span>
              <div className="segmented" role="group" aria-label="Common V5 gear ratios">
                {GEAR_PRESETS.map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    aria-pressed={
                      config.drivingTeeth === g.driving && config.drivenTeeth === g.driven
                    }
                    onClick={() =>
                      onChange({ ...config, drivingTeeth: g.driving, drivenTeeth: g.driven })
                    }
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="list-row">
              <span className="list-row-label">
                <span>Custom Teeth</span>
                <span className="list-row-sub">Driving : Driven</span>
              </span>
              <div className="ratio-pair">
                <input
                  id="dt-driving-teeth"
                  type="number"
                  className="field-input field-input--num"
                  aria-label="Driving gear teeth"
                  min={12}
                  max={84}
                  value={config.drivingTeeth}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) update('drivingTeeth', v);
                  }}
                />
                <span aria-hidden="true">:</span>
                <input
                  id="dt-driven-teeth"
                  type="number"
                  className="field-input field-input--num"
                  aria-label="Driven gear teeth"
                  min={12}
                  max={84}
                  value={config.drivenTeeth}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) update('drivenTeeth', v);
                  }}
                />
              </div>
            </div>

            <div className="list-row">
              <span className="list-row-label">Wheel Diameter</span>
              <div className="segmented" role="group" aria-label="Wheel diameter in inches">
                {([2.75, 3.25, 4.0, 4.125] as WheelDiameterIn[]).map((dia) => (
                  <button
                    key={dia}
                    id={`btn-wheel-${dia}`}
                    type="button"
                    aria-pressed={config.wheelDiameterIn === dia}
                    onClick={() => update('wheelDiameterIn', dia)}
                  >
                    {dia}&Prime;
                  </button>
                ))}
              </div>
            </div>

            <div className="list-row">
              <label htmlFor="dt-track-width" className="list-row-label">
                Track Width (in)
              </label>
              <input
                id="dt-track-width"
                type="number"
                className="field-input field-input--num"
                min={6}
                max={18}
                step={0.25}
                value={config.trackWidthIn}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v > 0) update('trackWidthIn', v);
                }}
              />
            </div>

            <div className="list-row">
              <span className="list-row-label">Chassis L &times; W (in)</span>
              <div className="ratio-pair">
                <input
                  id="dt-length"
                  type="number"
                  className="field-input field-input--num"
                  aria-label="Robot length in inches"
                  min={8}
                  max={24}
                  step={0.5}
                  value={config.robotLengthIn}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0) update('robotLengthIn', v);
                  }}
                />
                <span aria-hidden="true">&times;</span>
                <input
                  id="dt-width"
                  type="number"
                  className="field-input field-input--num"
                  aria-label="Robot width in inches"
                  min={8}
                  max={24}
                  step={0.5}
                  value={config.robotWidthIn}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0) update('robotWidthIn', v);
                  }}
                />
              </div>
            </div>

            <div className="list-row">
              <label htmlFor="dt-mass" className="list-row-label">
                Robot Mass (lbs)
              </label>
              <input
                id="dt-mass"
                type="number"
                className="field-input field-input--num"
                min={5}
                max={35}
                step={0.5}
                value={config.robotMassLbs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v > 0) update('robotMassLbs', v);
                }}
              />
            </div>

            <div className="list-row">
              <label htmlFor="dt-efficiency" className="list-row-label">
                <span>Load Efficiency</span>
                <span className="list-row-sub">Default 80% under load</span>
              </label>
              <div className="slider-inline">
                <input
                  id="dt-efficiency"
                  type="range"
                  min={0.5}
                  max={1.0}
                  step={0.02}
                  value={config.efficiency}
                  onChange={(e) => update('efficiency', Number(e.target.value))}
                />
                <span className="range-value">{Math.round(config.efficiency * 100)}%</span>
              </div>
            </div>

            <div className="list-row">
              <label htmlFor="dt-friction" className="list-row-label">
                <span>Foam Friction (&mu;)</span>
                <span className="list-row-sub">Cornering and launch grip</span>
              </label>
              <div className="slider-inline">
                <input
                  id="dt-friction"
                  type="range"
                  min={0.4}
                  max={1.2}
                  step={0.05}
                  value={config.lateralFrictionMu}
                  onChange={(e) => update('lateralFrictionMu', Number(e.target.value))}
                />
                <span className="range-value">{config.lateralFrictionMu.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Computed physics and profiler limits">
          <div className="section-header">
            <h2 className="section-title">Performance &amp; Physics</h2>
          </div>

          <div className="grouped-list" style={{ marginBottom: 20 }}>
            <div className="list-row">
              <span className="list-row-label">
                <span>Free Top Speed</span>
                <span className="list-row-sub">
                  {metrics.freeSpeedMph.toFixed(1)} mph &middot; {metrics.freeSpeedFtPerSec.toFixed(1)} ft/s
                </span>
              </span>
              <span className="list-row-value">{metrics.freeSpeedKph.toFixed(1)} km/h</span>
            </div>
            <div className="list-row">
              <span className="list-row-label">
                <span>Wheel Stall Torque</span>
                <span className="list-row-sub">{metrics.wheelTorqueInLb.toFixed(1)} in&middot;lb / motor</span>
              </span>
              <span className="list-row-value">{metrics.wheelTorqueNm.toFixed(2)} N&middot;m</span>
            </div>
            <div className="list-row">
              <span className="list-row-label">
                <span>Combined Push Force</span>
                <span className="list-row-sub">
                  {metrics.totalPushForceLbf.toFixed(1)} lbf across {config.motorCount} motors
                </span>
              </span>
              <span className="list-row-value">{Math.round(metrics.totalPushForceN)} N</span>
            </div>
            <div className="list-row">
              <span className="list-row-label">
                <span>Wheel Circumference</span>
                <span className="list-row-sub">{config.wheelDiameterIn}&Prime; nominal diameter</span>
              </span>
              <span className="list-row-value">{metrics.wheelCircumferenceCm.toFixed(1)} cm</span>
            </div>
          </div>

          <div className="section-header">
            <h2 className="section-title">Motion Profiler Limits</h2>
          </div>

          <div className="grouped-list">
            <div className="list-row">
              <span className="list-row-label">
                <span>Motor Accel Ceiling</span>
                <span className="list-row-sub">Push force &times; efficiency / mass</span>
              </span>
              <span className="list-row-value">
                {metrics.motorLimitedAccelInPerSec2.toFixed(1)} in/s&sup2;
              </span>
            </div>
            <div className="list-row">
              <span className="list-row-label">
                <span>Lateral Traction Ceiling</span>
                <span className="list-row-sub">&mu; &middot; g cornering limit</span>
              </span>
              <span className="list-row-value">
                {metrics.maxCentripetalAccelInPerSec2.toFixed(1)} in/s&sup2;
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
