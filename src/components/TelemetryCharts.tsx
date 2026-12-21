import { useMemo, useState } from 'react';
import { DownloadIcon } from './Icons.tsx';
import { exportTelemetryCsv } from '../engine/exporter.ts';
import { sampleAtTime } from '../engine/profiler.ts';
import type { TrajectoryResult } from '../engine/types.ts';

interface TelemetryChartsProps {
  trajectory: TrajectoryResult;
  currentTime: number;
  onSeek: (timeSec: number) => void;
  routineName: string;
}

const W = 720;
const H = 200;
const PAD_L = 52;
const PAD_R = 16;
const PAD_T = 16;
const PAD_B = 30;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = H - PAD_T - PAD_B;

function buildPath(
  xs: number[],
  ys: number[],
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
): string {
  const xSpan = Math.max(1e-6, xMax - xMin);
  const ySpan = Math.max(1e-6, yMax - yMin);
  return xs
    .map((xVal, i) => {
      const px = PAD_L + ((xVal - xMin) / xSpan) * PLOT_W;
      const py = PAD_T + PLOT_H - ((ys[i] - yMin) / ySpan) * PLOT_H;
      return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function TelemetryCharts({
  trajectory,
  currentTime,
  onSeek,
  routineName,
}: TelemetryChartsProps) {
  const [showTable, setShowTable] = useState(false);
  const samples = trajectory.samples;
  const active = useMemo(() => sampleAtTime(trajectory, currentTime), [trajectory, currentTime]);

  const times = useMemo(() => samples.map((s) => s.t), [samples]);
  const dists = useMemo(() => samples.map((s) => s.s), [samples]);
  const maxT = Math.max(0.1, trajectory.totalTimeSec);
  const maxS = Math.max(1, trajectory.totalLengthIn);

  const velBounds = useMemo(() => {
    let lo = 0;
    let hi = Math.max(10, trajectory.drivetrainMetrics.realisticSpeedInPerSec * 1.05);
    for (const s of samples) {
      lo = Math.min(lo, s.leftWheelVel, s.rightWheelVel, s.linearVelocity);
      hi = Math.max(hi, s.leftWheelVel, s.rightWheelVel, s.linearVelocity);
    }
    return { lo: Math.floor(lo / 10) * 10, hi: Math.ceil(hi / 10) * 10 };
  }, [samples, trajectory.drivetrainMetrics.realisticSpeedInPerSec]);

  const maxCentG = useMemo(
    () => Math.max(0.5, ...samples.map((s) => s.centripetalG)),
    [samples],
  );
  const maxAbsK = useMemo(
    () => Math.max(0.05, trajectory.maxCurvature * 1.15),
    [trajectory.maxCurvature],
  );

  const accelMax = useMemo(() => {
    let m = 20;
    for (const s of samples) {
      m = Math.max(m, Math.abs(s.acceleration));
    }
    return Math.ceil(m / 20) * 20;
  }, [samples]);

  const handleSvgPointer = (e: React.PointerEvent<SVGSVGElement>, xAxis: 'time' | 'dist') => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(
      0,
      Math.min(1, ((e.clientX - rect.left) / rect.width * W - PAD_L) / PLOT_W),
    );
    if (xAxis === 'time') {
      onSeek(frac * maxT);
    } else {
      const targetS = frac * maxS;
      const found = samples.find((s) => s.s >= targetS);
      if (found) onSeek(found.t);
    }
  };

  const cursorTimeX = PAD_L + (Math.min(currentTime, maxT) / maxT) * PLOT_W;
  const cursorDistX = PAD_L + (Math.min(active.s, maxS) / maxS) * PLOT_W;

  const slug = routineName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  return (
    <div className="page-stack">
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <span className="list-row-sub tabular">
            Cursor at t = {active.t.toFixed(2)}s &middot; d = {active.s.toFixed(1)} in &middot;
            Speed {active.speed.toFixed(1)} in/s &middot; Load {active.centripetalG.toFixed(2)} g
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="btn-toggle-telemetry-table"
            type="button"
            className="btn btn--neutral btn--sm"
            aria-pressed={showTable}
            onClick={() => setShowTable((v) => !v)}
          >
            {showTable ? 'Hide Data Table' : 'Show Data Table'}
          </button>
          <button
            id="btn-export-csv"
            type="button"
            className="btn btn--tinted btn--sm"
            onClick={() =>
              downloadText(`${slug}-telemetry.csv`, exportTelemetryCsv(trajectory), 'text/csv')
            }
          >
            <DownloadIcon width={14} height={14} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Chart 1: Velocity Profile */}
      <section className="card chart-card" aria-label="Velocity versus time chart">
        <div className="chart-header">
          <div>
            <h2 className="chart-title">Chassis &amp; Wheel Velocity vs. Time</h2>
            <p className="chart-summary tabular">
              Peaks at {trajectory.peakSpeedInPerSec.toFixed(1)} in/s across{' '}
              {trajectory.totalTimeSec.toFixed(2)} seconds without exceeding drivetrain outer-wheel
              saturation ({trajectory.drivetrainMetrics.realisticSpeedInPerSec.toFixed(1)} in/s).
            </p>
          </div>
          <div className="chart-legend">
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: 'var(--accent-text)' }} />
              Center
            </span>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: '#16a34a', borderBottom: '1px dashed #16a34a' }}
              />
              Left (dashed)
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#d97706' }} />
              Right (dotted)
            </span>
          </div>
        </div>

        <svg
          className="chart-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Line chart of center, left wheel, and right wheel velocities versus time"
          onPointerDown={(e) => handleSvgPointer(e, 'time')}
          onPointerMove={(e) => {
            if (e.buttons === 1) handleSvgPointer(e, 'time');
          }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const y = PAD_T + PLOT_H * (1 - f);
            const val = velBounds.lo + (velBounds.hi - velBounds.lo) * f;
            return (
              <g key={f}>
                <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="var(--separator)" strokeWidth="0.7" />
                <text x={PAD_L - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--label-2)">
                  {val.toFixed(0)}
                </text>
              </g>
            );
          })}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const x = PAD_L + PLOT_W * f;
            return (
              <text key={f} x={x} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--label-2)">
                {(maxT * f).toFixed(1)}s
              </text>
            );
          })}
          {samples.length > 1 && (
            <>
              <path
                d={buildPath(times, samples.map((s) => s.leftWheelVel), 0, maxT, velBounds.lo, velBounds.hi)}
                fill="none"
                stroke="#16a34a"
                strokeWidth="1.6"
                strokeDasharray="6 3"
              />
              <path
                d={buildPath(times, samples.map((s) => s.rightWheelVel), 0, maxT, velBounds.lo, velBounds.hi)}
                fill="none"
                stroke="#d97706"
                strokeWidth="1.6"
                strokeDasharray="2 3"
              />
              <path
                d={buildPath(times, samples.map((s) => s.linearVelocity), 0, maxT, velBounds.lo, velBounds.hi)}
                fill="none"
                stroke="var(--accent-text)"
                strokeWidth="2.4"
              />
            </>
          )}
          <line x1={cursorTimeX} y1={PAD_T} x2={cursorTimeX} y2={PAD_T + PLOT_H} stroke="var(--label)" strokeWidth="1.2" strokeDasharray="3 3" />
        </svg>
      </section>

      {/* Chart 2: Curvature & Lateral g */}
      <section className="card chart-card" aria-label="Curvature and centripetal load versus distance chart">
        <div className="chart-header">
          <div>
            <h2 className="chart-title">Path Curvature &amp; Centripetal Load vs. Distance</h2>
            <p className="chart-summary tabular">
              Peak curvature is {trajectory.maxCurvature.toFixed(3)} 1/in with max lateral load of{' '}
              {maxCentG.toFixed(2)} g against foam friction &mu; limit.
            </p>
          </div>
          <div className="chart-legend">
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: 'var(--accent-text)' }} />
              |Curvature| (1/in)
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#c62828' }} />
              Centripetal g (dashed)
            </span>
          </div>
        </div>

        <svg
          className="chart-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Line chart of path curvature and centripetal acceleration versus distance"
          onPointerDown={(e) => handleSvgPointer(e, 'dist')}
          onPointerMove={(e) => {
            if (e.buttons === 1) handleSvgPointer(e, 'dist');
          }}
        >
          {[0, 0.5, 1].map((f) => {
            const y = PAD_T + PLOT_H * (1 - f);
            return (
              <g key={f}>
                <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="var(--separator)" strokeWidth="0.7" />
                <text x={PAD_L - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--label-2)">
                  {(maxAbsK * f).toFixed(2)}
                </text>
              </g>
            );
          })}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <text
              key={f}
              x={PAD_L + PLOT_W * f}
              y={H - 8}
              textAnchor="middle"
              fontSize="10"
              fill="var(--label-2)"
            >
              {(maxS * f).toFixed(0)} in
            </text>
          ))}
          {samples.length > 1 && (
            <>
              <path
                d={buildPath(dists, samples.map((s) => Math.abs(s.curvature)), 0, maxS, 0, maxAbsK)}
                fill="none"
                stroke="var(--accent-text)"
                strokeWidth="2.2"
              />
              <path
                d={buildPath(dists, samples.map((s) => s.centripetalG), 0, maxS, 0, maxCentG * 1.1)}
                fill="none"
                stroke="#c62828"
                strokeWidth="1.8"
                strokeDasharray="5 3"
              />
            </>
          )}
          <line x1={cursorDistX} y1={PAD_T} x2={cursorDistX} y2={PAD_T + PLOT_H} stroke="var(--label)" strokeWidth="1.2" strokeDasharray="3 3" />
        </svg>
      </section>

      {/* Chart 3: Acceleration & Heading */}
      <section className="card chart-card" aria-label="Acceleration and heading versus time chart">
        <div className="chart-header">
          <div>
            <h2 className="chart-title">Linear Acceleration &amp; Chassis Heading vs. Time</h2>
            <p className="chart-summary tabular">
              Bounded by &plusmn;{trajectory.drivetrainMetrics.maxLinearAccelInPerSec2.toFixed(1)}{' '}
              in/s&sup2; longitudinal limit; heading wraps in VEX compass degrees (0&deg;&ndash;360&deg;).
            </p>
          </div>
          <div className="chart-legend">
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: 'var(--accent-text)' }} />
              Accel (in/s&sup2;)
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#7c3aed' }} />
              Heading &deg; (dashed)
            </span>
          </div>
        </div>

        <svg
          className="chart-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Line chart of longitudinal acceleration and chassis heading versus time"
          onPointerDown={(e) => handleSvgPointer(e, 'time')}
          onPointerMove={(e) => {
            if (e.buttons === 1) handleSvgPointer(e, 'time');
          }}
        >
          {[-1, 0, 1].map((sign) => {
            const y = PAD_T + PLOT_H * (1 - (sign + 1) / 2);
            return (
              <g key={sign}>
                <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="var(--separator)" strokeWidth="0.7" />
                <text x={PAD_L - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--label-2)">
                  {(sign * accelMax).toFixed(0)}
                </text>
              </g>
            );
          })}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <text
              key={f}
              x={PAD_L + PLOT_W * f}
              y={H - 8}
              textAnchor="middle"
              fontSize="10"
              fill="var(--label-2)"
            >
              {(maxT * f).toFixed(1)}s
            </text>
          ))}
          {samples.length > 1 && (
            <>
              <path
                d={buildPath(times, samples.map((s) => s.acceleration), 0, maxT, -accelMax, accelMax)}
                fill="none"
                stroke="var(--accent-text)"
                strokeWidth="2"
              />
              <path
                d={buildPath(times, samples.map((s) => s.headingDeg), 0, maxT, 0, 360)}
                fill="none"
                stroke="#7c3aed"
                strokeWidth="1.6"
                strokeDasharray="4 3"
              />
            </>
          )}
          <line x1={cursorTimeX} y1={PAD_T} x2={cursorTimeX} y2={PAD_T + PLOT_H} stroke="var(--label)" strokeWidth="1.2" strokeDasharray="3 3" />
        </svg>
      </section>

      {showTable && (
        <section className="card" aria-label="Sampled telemetry table">
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time (s)</th>
                  <th>Dist (in)</th>
                  <th>X (in)</th>
                  <th>Y (in)</th>
                  <th>Hdg (&deg;)</th>
                  <th>Speed (in/s)</th>
                  <th>Left (in/s)</th>
                  <th>Right (in/s)</th>
                  <th>&kappa; (1/in)</th>
                </tr>
              </thead>
              <tbody>
                {samples
                  .filter((_, idx) => idx % Math.max(1, Math.floor(samples.length / 40)) === 0)
                  .map((s, idx) => (
                    <tr key={idx}>
                      <td>{s.t.toFixed(2)}</td>
                      <td>{s.s.toFixed(1)}</td>
                      <td>{s.x.toFixed(1)}</td>
                      <td>{s.y.toFixed(1)}</td>
                      <td>{s.headingDeg.toFixed(1)}</td>
                      <td>{s.speed.toFixed(1)}</td>
                      <td>{s.leftWheelVel.toFixed(1)}</td>
                      <td>{s.rightWheelVel.toFixed(1)}</td>
                      <td>{s.curvature.toFixed(3)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
