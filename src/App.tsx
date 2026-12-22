import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { DriverPracticePanel } from './components/DriverPracticePanel.tsx';
import { DrivetrainPanel } from './components/DrivetrainPanel.tsx';
import { ExportPanel } from './components/ExportPanel.tsx';
import { FieldCanvas } from './components/FieldCanvas.tsx';
import {
  CheckCircleIcon,
  CursorMoveIcon,
  PencilIcon,
  RedoIcon,
  UndoIcon,
  WarningIcon,
} from './components/Icons.tsx';
import { Sidebar, type NavTab } from './components/Sidebar.tsx';
import { TabBar } from './components/TabBar.tsx';
import { TelemetryCharts } from './components/TelemetryCharts.tsx';
import { Toolbar, type CanvasTool } from './components/Toolbar.tsx';
import { WaypointInspector } from './components/WaypointInspector.tsx';
import { computeDrivetrainMetrics } from './engine/drivetrain.ts';
import {
  exportJarVexcode,
  exportLemLib,
  exportProjectJson,
  exportSimplifiedV5,
} from './engine/exporter.ts';
import { DEFAULT_DRIVETRAIN, DEFAULT_ROUTINES } from './engine/presets.ts';
import { generateTrajectory } from './engine/profiler.ts';
import { normalizeHeadingDeg, vecToCompassDeg } from './engine/spline.ts';
import type {
  DrivetrainConfig,
  ExportFormat,
  ExportOptions,
  ProjectFile,
  Routine,
  Waypoint,
} from './engine/types.ts';
import { auth, signInWithGoogle, signOutUser } from './firebase.ts';
import {
  deleteUserRoutine,
  saveUserDrivetrain,
  saveUserRoutine,
  subscribeUserDrivetrain,
  subscribeUserRoutines,
  type SavedRoutineRecord,
} from './services/cloudStore.ts';
import { useHistory } from './hooks/useHistory.ts';
import { usePlayback } from './hooks/usePlayback.ts';

interface WorkspaceState {
  routines: Routine[];
  activeRoutineId: string;
  drivetrain: DrivetrainConfig;
}

interface NoticeBanner {
  kind: 'ok' | 'err';
  text: string;
  externalSignInUrl?: string;
}

function makeWaypointId() {
  return `wp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('planner');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [canvasTool, setCanvasTool] = useState<CanvasTool>('draw');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [savedRoutines, setSavedRoutines] = useState<SavedRoutineRecord[]>([]);
  const [isSavingRoutine, setIsSavingRoutine] = useState(false);
  const [isSavingDrivetrain, setIsSavingDrivetrain] = useState(false);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);

  const history = useHistory<WorkspaceState>({
    routines: DEFAULT_ROUTINES,
    activeRoutineId: DEFAULT_ROUTINES[0].id,
    drivetrain: DEFAULT_DRIVETRAIN,
  });
  const { routines, activeRoutineId, drivetrain } = history.state;

  const activeRoutine =
    routines.find((r) => r.id === activeRoutineId) ??
    savedRoutines.find((r) => r.id === activeRoutineId) ??
    routines[0];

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

  // Gate all Firestore listeners inside onAuthStateChanged so unauthenticated loads never query Firestore
  useEffect(() => {
    let unsubRoutines: (() => void) | null = null;
    let unsubDrivetrain: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubRoutines?.();
      unsubRoutines = null;
      unsubDrivetrain?.();
      unsubDrivetrain = null;

      setUser(currentUser);
      if (!currentUser) {
        setSavedRoutines([]);
        return;
      }

      unsubRoutines = subscribeUserRoutines(
        currentUser.uid,
        (records) => {
          setSavedRoutines(records);
        },
        (errMsg) => setNotice({ kind: 'err', text: errMsg }),
      );

      unsubDrivetrain = subscribeUserDrivetrain(
        currentUser.uid,
        (savedConfig) => {
          if (savedConfig) {
            history.set((prev) => ({ ...prev, drivetrain: savedConfig }), false);
          }
        },
        (errMsg) => setNotice({ kind: 'err', text: errMsg }),
      );
    });

    return () => {
      unsubAuth();
      unsubRoutines?.();
      unsubDrivetrain?.();
    };
    // history.set is stable across renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  useEffect(() => {
    if (!activeRoutine.waypoints.some((w) => w.id === selectedWaypointId)) {
      setSelectedWaypointId(activeRoutine.waypoints[0]?.id ?? null);
    }
  }, [activeRoutine, selectedWaypointId]);

  const updateActiveRoutine = useCallback(
    (updater: (rt: Routine) => Routine, recordHistory = true) => {
      history.set((prev) => {
        const inExamples = prev.routines.some((r) => r.id === prev.activeRoutineId);
        if (inExamples) {
          return {
            ...prev,
            routines: prev.routines.map((rt) =>
              rt.id === prev.activeRoutineId ? updater(rt) : rt,
            ),
          };
        }
        const saved = savedRoutines.find((r) => r.id === prev.activeRoutineId);
        if (saved) {
          const updatedCopy = updater({
            id: saved.id,
            name: saved.name,
            mode: saved.mode,
            alliance: saved.alliance,
            waypoints: saved.waypoints,
          });
          return {
            ...prev,
            routines: [...prev.routines, updatedCopy],
          };
        }
        return prev;
      }, recordHistory);
    },
    [history, savedRoutines],
  );

  const updateActiveWaypoints = useCallback(
    (updater: (wps: Waypoint[]) => Waypoint[], recordHistory = true) => {
      updateActiveRoutine(
        (rt) => ({ ...rt, waypoints: updater(rt.waypoints) }),
        recordHistory,
      );
    },
    [updateActiveRoutine],
  );

  const ensureSignedIn = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const result = await signInWithGoogle();
    if (result.redirecting) return null;
    if (result.error) {
      setNotice({
        kind: 'err',
        text: result.error,
        externalSignInUrl: result.needsExternalBrowser ? window.location.href : undefined,
      });
      return null;
    }
    return result.user;
  }, []);

  const handleSignIn = useCallback(async () => {
    setNotice(null);
    const signedIn = await ensureSignedIn();
    if (signedIn) {
      setNotice({
        kind: 'ok',
        text: `Signed in as ${signedIn.displayName || signedIn.email || 'Google user'}.`,
      });
    }
  }, [ensureSignedIn]);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    setNotice({ kind: 'ok', text: 'Signed out.' });
  }, []);

  const handleSaveRoutine = useCallback(async () => {
    setNotice(null);
    const signedIn = await ensureSignedIn();
    if (!signedIn) return;
    setIsSavingRoutine(true);
    try {
      const candidateId = activeRoutine.id.startsWith(`${signedIn.uid}-`)
        ? activeRoutine.id
        : `${signedIn.uid}-${activeRoutine.id}`;
      const isExisting = savedRoutines.some(
        (r) => r.id === activeRoutine.id || r.id === candidateId,
      );
      const savedId = await saveUserRoutine(
        signedIn.uid,
        activeRoutine,
        trajectory,
        isExisting,
      );
      history.set((prev) => ({ ...prev, activeRoutineId: savedId }), false);
      setNotice({ kind: 'ok', text: `Saved "${activeRoutine.name}" to your account.` });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save routine.',
      });
    } finally {
      setIsSavingRoutine(false);
    }
  }, [activeRoutine, ensureSignedIn, history, savedRoutines, trajectory]);

  const handleDeleteSavedRoutine = useCallback(
    async (docId: string) => {
      setNotice(null);
      try {
        await deleteUserRoutine(docId);
        if (activeRoutineId === docId) {
          history.set((prev) => ({ ...prev, activeRoutineId: DEFAULT_ROUTINES[0].id }), false);
        }
        setNotice({ kind: 'ok', text: 'Removed saved routine.' });
      } catch (err) {
        setNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Unable to delete routine.',
        });
      }
    },
    [activeRoutineId, history],
  );

  const handleSaveDrivetrain = useCallback(async () => {
    setNotice(null);
    const signedIn = await ensureSignedIn();
    if (!signedIn) return;
    setIsSavingDrivetrain(true);
    try {
      await saveUserDrivetrain(signedIn.uid, drivetrain, drivetrainMetrics);
      setNotice({ kind: 'ok', text: `Saved "${drivetrain.robotName}" drivetrain profile.` });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save drivetrain profile.',
      });
    } finally {
      setIsSavingDrivetrain(false);
    }
  }, [drivetrain, drivetrainMetrics, ensureSignedIn]);

  const handleSelectRoutine = useCallback(
    (id: string) => {
      const savedTarget = savedRoutines.find((r) => r.id === id);
      history.set((prev) => {
        const exists = prev.routines.some((r) => r.id === id);
        return {
          ...prev,
          routines:
            savedTarget && !exists
              ? [
                  ...prev.routines,
                  {
                    id: savedTarget.id,
                    name: savedTarget.name,
                    mode: savedTarget.mode,
                    alliance: savedTarget.alliance,
                    waypoints: savedTarget.waypoints,
                  },
                ]
              : prev.routines,
          activeRoutineId: id,
        };
      }, false);
      playback.reset();
      const target =
        routines.find((r) => r.id === id) ?? savedTarget;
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
    [history, playback, routines, savedRoutines],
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

  const handleCommitDrawnPath = useCallback(
    (newWaypoints: Waypoint[], mode: 'replace' | 'extend') => {
      if (newWaypoints.length === 0) return;
      if (mode === 'replace') {
        const capped = newWaypoints.slice(0, 40);
        updateActiveWaypoints(() => capped, true);
        setSelectedWaypointId(capped[0].id);
        playback.reset();
        return;
      }

      let selectedId: string | null = null;
      updateActiveWaypoints((wps) => {
        const remaining = Math.max(0, 40 - wps.length);
        if (remaining === 0) return wps;
        const toAppend = newWaypoints.slice(0, remaining);
        if (toAppend.length === 0) return wps;
        const updated = wps.slice();
        const prevLast = updated[updated.length - 1];
        const firstNew = toAppend[0];
        if (prevLast && Math.hypot(firstNew.x - prevLast.x, firstNew.y - prevLast.y) > 0.1) {
          const h = normalizeHeadingDeg(vecToCompassDeg(firstNew.x - prevLast.x, firstNew.y - prevLast.y));
          updated[updated.length - 1] = {
            ...prevLast,
            headingDeg: h >= 359.999 ? 0 : Math.round(h * 10) / 10,
            tangentOut: 1,
            autoHeading: false,
            stopHere: true,
          };
        }
        selectedId = toAppend[toAppend.length - 1].id;
        return [...updated, ...toAppend];
      }, true);
      if (selectedId) {
        setSelectedWaypointId(selectedId);
      }
    },
    [playback, updateActiveWaypoints],
  );

  const handleAppendSnappedPoint = useCallback(
    (x: number, y: number, headingDeg: number) => {
      const safeH = normalizeHeadingDeg(headingDeg);
      const cleanH = safeH >= 359.999 ? 0 : Math.round(safeH * 10) / 10;
      const id = makeWaypointId();
      updateActiveWaypoints((wps) => {
        if (wps.length >= 40) return wps;
        const updated = wps.slice();
        const prevLast = updated[updated.length - 1];
        if (prevLast) {
          updated[updated.length - 1] = {
            ...prevLast,
            headingDeg: cleanH,
            tangentOut: 1,
            autoHeading: false,
            stopHere: true,
          };
        }
        const newWp: Waypoint = {
          id,
          label: `Point ${updated.length + 1}`,
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          headingDeg: cleanH,
          tangentIn: 1,
          tangentOut: 1,
          autoHeading: false,
          maxSpeedPct: 90,
          reverse: false,
          stopHere: true,
        };
        return [...updated, newWp];
      }, true);
      setSelectedWaypointId(id);
    },
    [updateActiveWaypoints],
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
      drivetrain: DEFAULT_DRIVETRAIN,
    });
    setSelectedWaypointId(DEFAULT_ROUTINES[0].waypoints[0].id);
    playback.reset();
    setConfirmResetOpen(false);
    setNotice({ kind: 'ok', text: 'Reset workspace to default presets.' });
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
  const allPickerRoutines = useMemo(
    () => [
      ...DEFAULT_ROUTINES,
      ...savedRoutines.filter((sr) => !DEFAULT_ROUTINES.some((dr) => dr.id === sr.id)),
    ],
    [savedRoutines],
  );

  return (
    <div className={`app-shell ${sidebarOpen ? '' : 'app-shell--sidebar-hidden'}`}>
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        routines={DEFAULT_ROUTINES}
        savedRoutines={savedRoutines}
        activeRoutineId={activeRoutine.id}
        onSelectRoutine={handleSelectRoutine}
        onDeleteSavedRoutine={handleDeleteSavedRoutine}
        robotName={drivetrain.robotName}
        user={user}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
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
          canvasTool={canvasTool}
          onChangeCanvasTool={setCanvasTool}
          onOpenExport={() => setActiveTab('export')}
          onCopyExport={handleCopyExport}
          copied={copied}
        />

        <main className="content-area">
          {notice && (
            <div
              className={`inline-banner ${notice.kind === 'ok' ? 'inline-banner--ok' : 'inline-banner--err'} app-notice`}
              role={notice.kind === 'err' ? 'alert' : 'status'}
            >
              {notice.kind === 'ok' ? (
                <CheckCircleIcon width={15} height={15} />
              ) : (
                <WarningIcon width={15} height={15} />
              )}
              <span style={{ flex: 1 }}>{notice.text}</span>
              {notice.externalSignInUrl && (
                <a
                  href={notice.externalSignInUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="notice-link"
                >
                  Open in Browser to Sign In
                </a>
              )}
              <button
                type="button"
                className="notice-dismiss"
                aria-label="Dismiss notification"
                onClick={() => setNotice(null)}
              >
                &times;
              </button>
            </div>
          )}

          {activeTab === 'planner' && (
            <>
              <div className="view-header">
                <h1 className="t-large-title">Path Planner</h1>
                <p className="view-subtitle">
                  Draw paths directly on the VEX V5 Override field with automatic straight, 45&deg;, and 90&deg; line detection, or switch to Edit to adjust waypoints.
                </p>
              </div>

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
                  {allPickerRoutines.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.name} ({rt.mode === 'match' ? '15s' : '60s'})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  onClick={user ? handleSignOut : handleSignIn}
                >
                  {user ? 'Sign Out' : 'Sign In'}
                </button>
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
                <div className="segmented segmented--toolbar" role="group" aria-label="Canvas tool">
                  <button
                    id="btn-tool-draw-mobile"
                    type="button"
                    aria-pressed={canvasTool === 'draw'}
                    onClick={() => setCanvasTool('draw')}
                  >
                    <PencilIcon width={13} height={13} />
                    <span>Draw</span>
                  </button>
                  <button
                    id="btn-tool-edit-mobile"
                    type="button"
                    aria-pressed={canvasTool === 'edit'}
                    onClick={() => setCanvasTool('edit')}
                  >
                    <CursorMoveIcon width={13} height={13} />
                    <span>Edit</span>
                  </button>
                </div>
              </div>

              <div className="planner-layout">
                <FieldCanvas
                  waypoints={activeRoutine.waypoints}
                  selectedWaypointId={selectedWaypointId}
                  onSelectWaypoint={setSelectedWaypointId}
                  onMoveWaypoint={handleMoveWaypoint}
                  onMoveHandle={handleMoveHandle}
                  canvasTool={canvasTool}
                  onCommitDrawnPath={handleCommitDrawnPath}
                  onAppendSnappedPoint={handleAppendSnappedPoint}
                  trajectory={trajectory}
                  drivetrain={drivetrain}
                  routineMode={activeRoutine.mode}
                  alliance={activeRoutine.alliance}
                  blankField={activeRoutine.id === 's-curve-cal'}
                  currentTime={playback.currentTime}
                  isPlaying={playback.isPlaying}
                  playbackRate={playback.playbackRate}
                  onTogglePlay={playback.togglePlay}
                  onResetPlayback={playback.reset}
                  onSeek={playback.seek}
                  onChangePlaybackRate={playback.setPlaybackRate}
                />

                <WaypointInspector
                  routineName={activeRoutine.name}
                  onRenameRoutine={(name) =>
                    updateActiveRoutine((rt) => ({ ...rt, name }), false)
                  }
                  onSaveRoutine={handleSaveRoutine}
                  isSaving={isSavingRoutine}
                  isSignedIn={Boolean(user)}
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

          {activeTab === 'practice' && (
            <>
              <div className="view-header">
                <h1 className="t-large-title">Driver Practice</h1>
                <p className="view-subtitle">
                  Drive the 3D VEX V5 Override field from a real Alliance Station perspective with an Xbox controller or keyboard, and customize your robot build.
                </p>
              </div>
              <DriverPracticePanel drivetrain={drivetrain} />
            </>
          )}

          {activeTab === 'drivetrain' && (
            <>
              <div className="view-header">
                <h1 className="t-large-title">Drivetrain</h1>
                <p className="view-subtitle">
                  Configure V5 motors, gearing, wheels, and chassis mass to update live speed, torque, and trajectory physics.
                </p>
              </div>
              <DrivetrainPanel
                config={drivetrain}
                metrics={drivetrainMetrics}
                onChange={handleDrivetrainChange}
                onRequestReset={() => setConfirmResetOpen(true)}
                onSave={handleSaveDrivetrain}
                isSaving={isSavingDrivetrain}
              />
            </>
          )}

          {activeTab === 'telemetry' && (
            <>
              <div className="view-header">
                <h1 className="t-large-title">Telemetry</h1>
                <p className="view-subtitle">
                  Inspect synchronized velocity, curvature, lateral load, and acceleration across the active trajectory.
                </p>
              </div>
              <TelemetryCharts
                trajectory={trajectory}
                currentTime={playback.currentTime}
                onSeek={playback.seek}
                routineName={activeRoutine.name}
              />
            </>
          )}

          {activeTab === 'export' && (
            <>
              <div className="view-header">
                <h1 className="t-large-title">Export C++</h1>
                <p className="view-subtitle">
                  Generate ready-to-paste autonomous routines for Simplified V5, LemLib, JAR / VEXcode, or portable JSON.
                </p>
              </div>
              <ExportPanel
                format={exportFormat}
                onChangeFormat={setExportFormat}
                options={exportOptions}
                onChangeOptions={setExportOptions}
                outputText={exportText}
                onImportProject={handleImportProject}
                routineSlug={routineSlug}
              />
            </>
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
            <h2 id="reset-dialog-title">Reset to Default Presets?</h2>
            <p>
              This restores the default drivetrain specification and sample autonomous routines in
              your current view. Saved routines in your account are not deleted.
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
