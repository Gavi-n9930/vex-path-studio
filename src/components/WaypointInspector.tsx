import { CopyIcon, PlusIcon, TrashIcon } from './Icons.tsx';
import type { TrajectoryResult, Waypoint } from '../engine/types.ts';

interface WaypointInspectorProps {
  routineName: string;
  onRenameRoutine: (name: string) => void;
  onSaveRoutine: () => void;
  isSaving: boolean;
  isSignedIn: boolean;
  waypoints: Waypoint[];
  selectedWaypointId: string | null;
  trajectory: TrajectoryResult;
  onSelectWaypoint: (id: string) => void;
  onUpdateWaypoint: (id: string, patch: Partial<Waypoint>) => void;
  onDuplicateWaypoint: (id: string) => void;
  onDeleteWaypoint: (id: string) => void;
  onAddWaypoint: () => void;
  currentTime: number;
  onSeek: (timeSec: number) => void;
}

export function WaypointInspector({
  routineName,
  onRenameRoutine,
  onSaveRoutine,
  isSaving,
  isSignedIn,
  waypoints,
  selectedWaypointId,
  trajectory,
  onSelectWaypoint,
  onUpdateWaypoint,
  onDuplicateWaypoint,
  onDeleteWaypoint,
  onAddWaypoint,
  currentTime,
  onSeek,
}: WaypointInspectorProps) {
  const selectedIdx = waypoints.findIndex((w) => w.id === selectedWaypointId);
  const selected = selectedIdx >= 0 ? waypoints[selectedIdx] : null;

  // Compact velocity profile sparkline
  const samples = trajectory.samples;
  const maxT = Math.max(0.1, trajectory.totalTimeSec);
  const maxV = Math.max(10, trajectory.drivetrainMetrics.realisticSpeedInPerSec);
  const sparkPath =
    samples.length > 1
      ? samples
          .map((s, i) => {
            const x = (s.t / maxT) * 280;
            const y = 56 - (s.speed / maxV) * 48;
            return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : '';
  const cursorX = (Math.min(currentTime, maxT) / maxT) * 280;

  return (
    <aside className="inspector-stack" aria-label="Path summary and waypoint inspector">
      <div className="card">
        <div className="section-header" style={{ padding: 0, marginBottom: 10 }}>
          <h2 className="section-title">Trajectory Summary</h2>
          <span className="list-row-sub tabular">
            {trajectory.drivetrainMetrics.wheelRpm.toFixed(0)} RPM
          </span>
        </div>

        <div className="save-routine-bar">
          <input
            id="routine-name-input"
            type="text"
            className="field-input"
            aria-label="Routine name"
            maxLength={100}
            value={routineName}
            onChange={(e) => onRenameRoutine(e.target.value)}
          />
          <button
            id="btn-save-routine"
            type="button"
            className="btn btn--tinted btn--sm"
            disabled={isSaving}
            onClick={onSaveRoutine}
          >
            {isSaving ? 'Saving…' : isSignedIn ? 'Save Routine' : 'Save'}
          </button>
        </div>

        <div className="kpi-grid">
          <div className="kpi-tile">
            <span className="kpi-label">Runtime</span>
            <span className="kpi-value">
              {trajectory.totalTimeSec.toFixed(2)} <span className="kpi-unit">s</span>
            </span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">Distance</span>
            <span className="kpi-value">
              {trajectory.totalLengthIn.toFixed(1)} <span className="kpi-unit">in</span>
            </span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">Peak Speed</span>
            <span className="kpi-value">
              {trajectory.peakSpeedInPerSec.toFixed(1)} <span className="kpi-unit">in/s</span>
            </span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">Max Curvature</span>
            <span className="kpi-value">
              {trajectory.maxCurvature.toFixed(3)} <span className="kpi-unit">1/in</span>
            </span>
          </div>
        </div>

        {sparkPath && (
          <div style={{ marginTop: 12 }}>
            <svg
              className="sparkline-svg"
              viewBox="0 0 280 62"
              role="img"
              aria-label={`Velocity preview peaking at ${trajectory.peakSpeedInPerSec.toFixed(1)} inches per second over ${trajectory.totalTimeSec.toFixed(2)} seconds`}
            >
              <line x1="0" y1="56" x2="280" y2="56" stroke="var(--separator)" strokeWidth="1" />
              <path
                d={sparkPath}
                fill="none"
                stroke="var(--accent-text)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line
                x1={cursorX}
                y1="6"
                x2={cursorX}
                y2="56"
                stroke="var(--label)"
                strokeWidth="1.25"
                strokeDasharray="3 2"
              />
            </svg>
          </div>
        )}
      </div>

      {selected && (
        <section aria-label="Selected waypoint properties">
          <div className="section-header">
            <h2 className="section-title">Waypoint {selectedIdx + 1} Properties</h2>
          </div>
          <div className="grouped-list">
            <div className="list-row">
              <label htmlFor="wp-label-input" className="list-row-label">
                Label
              </label>
              <input
                id="wp-label-input"
                type="text"
                className="field-input field-input--wide"
                value={selected.label}
                onChange={(e) => onUpdateWaypoint(selected.id, { label: e.target.value })}
              />
            </div>

            <div className="list-row">
              <label htmlFor="wp-x-input" className="list-row-label">
                X Position (in)
              </label>
              <input
                id="wp-x-input"
                type="number"
                className="field-input field-input--num"
                min={-68}
                max={68}
                step={1}
                value={selected.x}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onUpdateWaypoint(selected.id, { x: Math.max(-68, Math.min(68, v)) });
                  }
                }}
              />
            </div>

            <div className="list-row">
              <label htmlFor="wp-y-input" className="list-row-label">
                Y Position (in)
              </label>
              <input
                id="wp-y-input"
                type="number"
                className="field-input field-input--num"
                min={-68}
                max={68}
                step={1}
                value={selected.y}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onUpdateWaypoint(selected.id, { y: Math.max(-68, Math.min(68, v)) });
                  }
                }}
              />
            </div>

            <div className="list-row">
              <div className="list-row-label">
                <label htmlFor="wp-heading-input">Heading (&deg;)</label>
                <span className="list-row-sub">0&deg; North, 90&deg; East</span>
              </div>
              <input
                id="wp-heading-input"
                type="number"
                className="field-input field-input--num"
                min={0}
                max={359}
                step={5}
                value={Math.round(selected.headingDeg)}
                disabled={selected.autoHeading}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onUpdateWaypoint(selected.id, {
                      headingDeg: ((v % 360) + 360) % 360,
                      autoHeading: false,
                    });
                  }
                }}
              />
            </div>

            <div className="list-row">
              <label htmlFor="wp-speed-range" className="list-row-label">
                Segment Speed
              </label>
              <div className="slider-inline">
                <input
                  id="wp-speed-range"
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={selected.maxSpeedPct}
                  onChange={(e) =>
                    onUpdateWaypoint(selected.id, { maxSpeedPct: Number(e.target.value) })
                  }
                />
                <span className="range-value">{selected.maxSpeedPct}%</span>
              </div>
            </div>

            <div className="list-row">
              <span className="list-row-label">Auto-Smooth Heading</span>
              <button
                id="wp-auto-heading-switch"
                type="button"
                role="switch"
                className="switch"
                aria-checked={selected.autoHeading}
                aria-label="Auto-smooth waypoint heading"
                onClick={() =>
                  onUpdateWaypoint(selected.id, { autoHeading: !selected.autoHeading })
                }
              />
            </div>

            <div className="list-row">
              <span className="list-row-label">Drive in Reverse</span>
              <button
                id="wp-reverse-switch"
                type="button"
                role="switch"
                className="switch"
                aria-checked={selected.reverse}
                aria-label="Traverse incoming segment in reverse"
                onClick={() => onUpdateWaypoint(selected.id, { reverse: !selected.reverse })}
              />
            </div>

            <div className="list-row">
              <span className="list-row-label">Stop at Waypoint</span>
              <button
                id="wp-stop-switch"
                type="button"
                role="switch"
                className="switch"
                aria-checked={selected.stopHere}
                aria-label="Decelerate to full stop at this waypoint"
                onClick={() => onUpdateWaypoint(selected.id, { stopHere: !selected.stopHere })}
              />
            </div>

            <div className="wp-actions-row">
              <button
                id="btn-duplicate-waypoint"
                type="button"
                className="btn btn--neutral btn--sm"
                style={{ flex: 1 }}
                onClick={() => onDuplicateWaypoint(selected.id)}
              >
                <CopyIcon width={14} height={14} />
                <span>Duplicate</span>
              </button>
              <button
                id="btn-delete-waypoint"
                type="button"
                className="btn btn--destructive btn--sm"
                style={{ flex: 1 }}
                disabled={waypoints.length <= 2}
                onClick={() => onDeleteWaypoint(selected.id)}
              >
                <TrashIcon width={14} height={14} />
                <span>Remove</span>
              </button>
            </div>
          </div>
        </section>
      )}

      <section aria-label="Waypoint sequence">
        <div className="section-header">
          <h2 className="section-title">Waypoints ({waypoints.length})</h2>
          <button
            id="btn-append-waypoint"
            type="button"
            className="btn btn--plain btn--sm"
            onClick={onAddWaypoint}
          >
            <PlusIcon width={14} height={14} />
            <span>Add</span>
          </button>
        </div>

        <div className="grouped-list">
          {waypoints.map((wp, idx) => {
            const active = wp.id === selectedWaypointId;
            const tArrive = trajectory.waypointTimes[idx] ?? 0;
            return (
              <button
                key={wp.id}
                id={`wp-row-${idx + 1}`}
                type="button"
                className={`list-row list-row--clickable ${active ? 'list-row--selected' : ''}`}
                onClick={() => {
                  onSelectWaypoint(wp.id);
                  onSeek(tArrive);
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span className={`wp-index-pill ${active ? 'wp-index-pill--active' : ''}`}>
                    {idx + 1}
                  </span>
                  <span className="list-row-label">
                    <span style={{ fontWeight: active ? 600 : 500 }}>{wp.label}</span>
                    <span className="list-row-sub tabular">
                      ({wp.x}&Prime;, {wp.y}&Prime;)
                      {wp.reverse ? ' · Rev' : ''}
                      {wp.stopHere ? ' · Stop' : ''}
                    </span>
                  </span>
                </span>
                <span className="list-row-value">{tArrive.toFixed(2)}s</span>
              </button>
            );
          })}
        </div>
      </section>
    </aside>
  );
}
