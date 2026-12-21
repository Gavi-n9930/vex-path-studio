import { useCallback, useEffect, useMemo, useState } from 'react';
import { DrivetrainPanel } from './components/DrivetrainPanel.tsx';
import { ExportPanel } from './components/ExportPanel.tsx';
import { FieldCanvas } from './components/FieldCanvas.tsx';
import { PlusIcon, RedoIcon, UndoIcon } from './components/Icons.tsx';
import { Sidebar, type NavTab } from './components/Sidebar.tsx';
import { TabBar } from './components/TabBar.tsx';
import { TelemetryCharts } from './components/TelemetryCharts.tsx';
import { Toolbar } from './components/Toolbar.tsx';
import { WaypointInspector } from './components/WaypointInspector.tsx';
import { computeDrivetrainMetrics } from './engine/drivetrain.ts';
import {
  exportJarVexcode,
  exportLemLib,
  exportProjectJson,
  exportSimplifiedV5,
} from './engine/exporter.ts';
import { DEFAULT_ROUTINES, TEAM_29295C_DRIVETRAIN } from './engine/presets.ts';
import { generateTrajectory } from './engine/profiler.ts';
import type {
  DrivetrainConfig,
  ExportFormat,
  ExportOptions,
  ProjectFile,
  Routine,
  Waypoint,
} from './engine/types.ts';
import { useHistory } from './hooks/useHistory.ts';
import { usePlayback } from './hooks/usePlayback.ts';

const STORAGE_KEY = 'vex-path-studio-v1';

interface PersistedState {
  routines: Routine[];
  activeRoutineId: string;
  drivetrain: DrivetrainConfig;
}

function loadPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        routines: DEFAULT_ROUTINES,
        activeRoutineId: DEFAULT_ROUTINES[0].id,
        drivetrain: TEAM_29295C_DRIVETRAIN,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (
      Array.isArray(parsed.routines) &&
      parsed.routines.length > 0 &&
      typeof parsed.activeRoutineId === 'string' &&
      parsed.drivetrain &&
      typeof parsed.drivetrain.robotName === 'string'
    ) {
      return {
        routines: parsed.routines,
        activeRoutineId: parsed.activeRoutineId,
        drivetrain: parsed.drivetrain,
      };
    }
  } catch {
    // Fallback cleanly to defaults if storage is unavailable or corrupted
  }
  return {
    routines: DEFAULT_ROUTINES,
    activeRoutineId: DEFAULT_ROUTINES[0].id,
    drivetrain: TEAM_29295C_DRIVETRAIN,
  };
}

function makeWaypointId() {
  return `wp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function App() {
  const initial = useMemo(() => loadPersistedState(), []);
  const [activeTab, setActiveTab] = useState<NavTab>('planner');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [addMode, setAddMode] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const history = useHistory<PersistedState>(initial);
  const { routines, activeRoutineId, drivetrain } = history.state;

  const activeRoutine =
    routines.find((r) => r.id === activeRoutineId) ?? routines[0];

  const [selectedWaypointId, setSelectedWaypointId] = useState<string | null>(
    activeRoutine?.waypoints[0]?.id ?? null,
  );

  const [exportFormat, setExportFormat] = useState<ExportFormat>('simplified-v5');
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    functionName: 'autonomousLeft',
    lookaheadIn: 12,
    timeoutMs: 4000,
    includeComments: true,
  });
  const [copied, setCopied] = useState(false);

  // Persist changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history.state));
    } catch {
      // Ignore quota errors gracefully
    }
  }, [history.state]);

  // Derived drivetrain physics & 3-pass trajectory
  const drivetrainMetrics = useMemo(
    () => computeDrivetrainMetrics(drivetrain),
    [drivetrain],
  );
  const trajectory = useMemo(
    () => generateTrajectory(activeRoutine.waypoints, drivetrain),
    [activeRoutine.waypoints, drivetrain],
  );

  const playback = usePlayback(trajectory.totalTimeSec);

  // Ensure selectedWaypointId stays valid when switching routines
  useEffect(() => {
    if (!activeRoutine.waypoints.some((w) => w.id === selectedWaypointId)) {
      setSelectedWaypointId(activeRoutine.waypoints[0]?.id ?? null);
    }
  }, [activeRoutine, selectedWaypointId]);

  const updateActiveWaypoints = useCallback(
    (updater: (wps: Waypoint[]) => Waypoint[], recordHistory = true) => {
      history.set(
        (prev) => ({
          ...prev,
          routines: prev.routines.map((rt) =>
            rt.id === prev.activeRoutineId
              ? { ...rt, waypoints: updater(rt.waypoints) }
              : rt,
          ),
        }),
        recordHistory,
      );
    },
    [history],
  );

  const handleSelectRoutine = useCallback(
    (id: string) => {
      history.set((prev) => ({ ...prev, activeRoutineId: id }), false);
      playback.reset();
      const target = routines.find((r) => r.id === id);
      if (target) {
        setSelectedWaypointId(target.waypoints[0]?.id ?? null);
        setExportOptions((opts) => ({
          ...opts,
          functionName: id.includes('right')
            ? 'autonomousRight'
            : id.includes('skills')
              ? 'autonomousSkills'
              : 'autonomousLeft',
        }));
      }
      setActiveTab('planner');
    },
    [history, playback, routines],
  );

  const handleMoveWaypoint = useCallback(
    (id: string, x: number, y: number, recordHistory: boolean) => {
      updateActiveWaypoints(
        (wps) => wps.map((w) => (w.id === id ? { ...w, x, y } : w)),
        recordHistory,
      );
    },
    [updateActiveWaypoints],
  );

  const handleMoveHandle = useCallback(
    (
      id: string,
      side: 'in' | 'out',
      headingDeg: number,
      lengthIn: number,
      recordHistory: boolean,
    ) => {
      updateActiveWaypoints(
        (wps) =>
          wps.map((w) =>
            w.id === id
              ? {
                  ...w,
                  autoHeading: false,
                  headingDeg,
                  tangentIn: side === 'in' ? lengthIn : w.tangentIn,
                  tangentOut: side === 'out' ? lengthIn : w.tangentOut,
                }
              : w,
          ),
        recordHistory,
      );
    },
    [updateActiveWaypoints],
  );

  const handleAddWaypointAt = useCallback(
    (x: number, y: number) => {
      const id = makeWaypointId();
      const newWp: Waypoint = {
        id,
        label: `Point ${activeRoutine.waypoints.length + 1}`,
        x,
        y,
        headingDeg: 0,
        tangentIn: 12,
        tangentOut: 12,
        autoHeading: true,
        maxSpeedPct: 85,
        reverse: false,
        stopHere: false,
      };
      updateActiveWaypoints((wps) => [...wps, newWp], true);
      setSelectedWaypointId(id);
    },
    [activeRoutine.waypoints.length, updateActiveWaypoints],
  );

  const handleAppendWaypoint = useCallback(() => {
    const last = activeRoutine.waypoints[activeRoutine.waypoints.length - 1];
    const x = Math.max(-64, Math.min(64, (last?.x ?? 0) + (last && last.x > 40 ? -16 : 16)));
    const y = Math.max(-64, Math.min(64, (last?.y ?? 0) + (last && last.y > 40 ? -12 : 12)));
    handleAddWaypointAt(x, y);
  }, [activeRoutine.waypoints, handleAddWaypointAt]);

  const handleUpdateWaypoint = useCallback(
    (id: string, patch: Partial<Waypoint>) => {
      updateActiveWaypoints(
        (wps) => wps.map((w) => (w.id === id ? { ...w, ...patch } : w)),
        true,
      );
    },
    [updateActiveWaypoints],
  );

  const handleDuplicateWaypoint = useCallback(
    (id: string) => {
      const idx = activeRoutine.waypoints.findIndex((w) => w.id === id);
      if (idx < 0) return;
      const src = activeRoutine.waypoints[idx];
      const dupId = makeWaypointId();
      const dup: Waypoint = {
        ...src,
        id: dupId,
        label: `${src.label} Copy`,
        x: Math.max(-68, Math.min(68, src.x + 8)),
        y: Math.max(-68, Math.min(68, src.y + 8)),
      };
      updateActiveWaypoints(
        (wps) => [...wps.slice(0, idx + 1), dup, ...wps.slice(idx + 1)],
        true,
      );
      setSelectedWaypointId(dupId);
    },
    [activeRoutine.waypoints, updateActiveWaypoints],
  );

  const handleDeleteWaypoint = useCallback(
    (id: string) => {
      if (activeRoutine.waypoints.length <= 2) return;
      const nextList = activeRoutine.waypoints.filter((w) => w.id !== id);
      updateActiveWaypoints(() => nextList, true);
      if (selectedWaypointId === id) {
        setSelectedWaypointId(nextList[0]?.id ?? null);
      }
    },
    [activeRoutine.waypoints, selectedWaypointId, updateActiveWaypoints],
  );

  const handleDrivetrainChange = useCallback(
    (next: DrivetrainConfig) => {
      history.set((prev) => ({ ...prev, drivetrain: next }), true);
    },
    [history],
  );

  const handleImportProject = useCallback(
    (project: ProjectFile) => {
      history.set(
        (prev) => {
          const exists = prev.routines.some((r) => r.id === project.routine.id);
          const routinesNext = exists
            ? prev.routines.map((r) => (r.id === project.routine.id ? project.routine : r))
            : [project.routine, ...prev.routines];
          return {
            routines: routinesNext,
            activeRoutineId: project.routine.id,
            drivetrain: project.drivetrain,
          };
        },
        true,
      );
      setSelectedWaypointId(project.routine.waypoints[0]?.id ?? null);
      playback.reset();
    },
    [history, playback],
  );

  const handleConfirmReset = useCallback(() => {
    history.reset({
      routines: DEFAULT_ROUTINES,
      activeRoutineId: DEFAULT_ROUTINES[0].id,
      drivetrain: TEAM_29295C_DRIVETRAIN,
    });
    setSelectedWaypointId(DEFAULT_ROUTINES[0].waypoints[0].id);
    playback.reset();
    setConfirmResetOpen(false);
  }, [history, playback]);

  const exportText = useMemo(() => {
    if (exportFormat === 'simplified-v5') {
      return exportSimplifiedV5(activeRoutine, trajectory, drivetrain, exportOptions);
    }
    if (exportFormat === 'lemlib') {
      return exportLemLib(activeRoutine, trajectory, exportOptions);
    }
    if (exportFormat === 'jar-vexcode') {
      return exportJarVexcode(activeRoutine, trajectory, exportOptions);
    }
    return exportProjectJson(activeRoutine, drivetrain);
  }, [exportFormat, activeRoutine, trajectory, drivetrain, exportOptions]);

  const handleCopyExport = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted clipboard contexts
      const ta = document.createElement('textarea');
      ta.value = exportText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }, [exportText]);

  // Global keyboard shortcuts (Undo/Redo + Spacebar Play/Pause outside text fields)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          history.redo();
        } else {
          history.undo();
        }
        return;
      }

      if (!inInput && e.code === 'Space' && (activeTab === 'planner' || activeTab === 'telemetry')) {
        e.preventDefault();
        playback.togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [history, playback, activeTab]);

  const routineSlug = activeRoutine.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  return (
    <div className={`app-shell ${sidebarOpen ? '' : 'app-shell--sidebar-hidden'}`}>
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        routines={routines}
        activeRoutineId={activeRoutine.id}
        onSelectRoutine={handleSelectRoutine}
        robotName={drivetrain.robotName}
      />

      <div className="main-column">
        <Toolbar
          activeTab={activeTab}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          addMode={addMode}
          onToggleAddMode={() => setAddMode((v) => !v)}
          onOpenExport={() => setActiveTab('export')}
          onCopyExport={handleCopyExport}
          copied={copied}
        />

        <main className="content-area">
          {activeTab === 'planner' && (
            <>
              <div className="routine-picker-mobile">
                <label htmlFor="mobile-routine-select" className="visually-hidden">
                  Active routine
                </label>
                <select
                  id="mobile-routine-select"
                  className="field-input"
                  value={activeRoutine.id}
                  onChange={(e) => handleSelectRoutine(e.target.value)}
                >
                  {routines.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.name} ({rt.mode === 'match' ? '15s' : '60s'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="mobile-planner-actions">
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  disabled={!history.canUndo}
                  onClick={history.undo}
                >
                  <UndoIcon width={15} height={15} />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  disabled={!history.canRedo}
                  onClick={history.redo}
                >
                  <RedoIcon width={15} height={15} />
                  <span>Redo</span>
                </button>
                <button
                  type="button"
                  className={`btn btn--sm ${addMode ? 'btn--active-mode' : 'btn--tinted'}`}
                  aria-pressed={addMode}
                  onClick={() => setAddMode((v) => !v)}
                >
                  <PlusIcon width={15} height={15} />
                  <span>{addMode ? 'Tap Field' : 'Add Point'}</span>
                </button>
              </div>

              <div className="planner-layout">
                <FieldCanvas
                  waypoints={activeRoutine.waypoints}
                  selectedWaypointId={selectedWaypointId}
                  onSelectWaypoint={setSelectedWaypointId}
                  onMoveWaypoint={handleMoveWaypoint}
                  onMoveHandle={handleMoveHandle}
                  onAddWaypoint={handleAddWaypointAt}
                  addMode={addMode}
                  onExitAddMode={() => setAddMode(false)}
                  trajectory={trajectory}
                  drivetrain={drivetrain}
                  routineMode={activeRoutine.mode}
                  alliance={activeRoutine.alliance}
                  currentTime={playback.currentTime}
                  isPlaying={playback.isPlaying}
                  playbackRate={playback.playbackRate}
                  onTogglePlay={playback.togglePlay}
                  onResetPlayback={playback.reset}
                  onSeek={playback.seek}
                  onChangePlaybackRate={playback.setPlaybackRate}
                />

                <WaypointInspector
                  waypoints={activeRoutine.waypoints}
                  selectedWaypointId={selectedWaypointId}
                  trajectory={trajectory}
                  onSelectWaypoint={setSelectedWaypointId}
                  onUpdateWaypoint={handleUpdateWaypoint}
                  onDuplicateWaypoint={handleDuplicateWaypoint}
                  onDeleteWaypoint={handleDeleteWaypoint}
                  onAddWaypoint={handleAppendWaypoint}
                  currentTime={playback.currentTime}
                  onSeek={playback.seek}
                />
              </div>
            </>
          )}

          {activeTab === 'drivetrain' && (
            <DrivetrainPanel
              config={drivetrain}
              metrics={drivetrainMetrics}
              onChange={handleDrivetrainChange}
              onRequestReset={() => setConfirmResetOpen(true)}
            />
          )}

          {activeTab === 'telemetry' && (
            <TelemetryCharts
              trajectory={trajectory}
              currentTime={playback.currentTime}
              onSeek={playback.seek}
              routineName={activeRoutine.name}
            />
          )}

          {activeTab === 'export' && (
            <ExportPanel
              format={exportFormat}
              onChangeFormat={setExportFormat}
              options={exportOptions}
              onChangeOptions={setExportOptions}
              outputText={exportText}
              onImportProject={handleImportProject}
              routineSlug={routineSlug}
            />
          )}
        </main>
      </div>

      <TabBar activeTab={activeTab} onSelectTab={setActiveTab} />

      {confirmResetOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
          onClick={() => setConfirmResetOpen(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2 id="reset-dialog-title">Reset to Team 29295C Defaults?</h2>
            <p>
              This restores the default Team 29295C drivetrain specification and all four sample
              autonomous routines. Local edits will be replaced.
            </p>
            <div className="modal-actions">
              <button
                id="btn-cancel-reset"
                type="button"
                className="btn btn--neutral btn--sm"
                onClick={() => setConfirmResetOpen(false)}
              >
                Cancel
              </button>
              <button
                id="btn-confirm-reset"
                type="button"
                className="btn btn--destructive btn--sm"
                onClick={handleConfirmReset}
              >
                Reset Workspace
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
