import type { User } from 'firebase/auth';
import { ChartIcon, CodeIcon, GamepadIcon, GaugeIcon, RouteIcon, TrashIcon } from './Icons.tsx';
import type { Routine } from '../engine/types.ts';
import type { SavedRoutineRecord } from '../services/cloudStore.ts';

export type NavTab = 'planner' | 'practice' | 'drivetrain' | 'telemetry' | 'export';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  routines: Routine[];
  savedRoutines: SavedRoutineRecord[];
  activeRoutineId: string;
  onSelectRoutine: (id: string) => void;
  onDeleteSavedRoutine: (id: string) => void;
  robotName: string;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof RouteIcon }[] = [
  { id: 'planner', label: 'Planner', icon: RouteIcon },
  { id: 'practice', label: 'Practice', icon: GamepadIcon },
  { id: 'drivetrain', label: 'Drivetrain', icon: GaugeIcon },
  { id: 'telemetry', label: 'Telemetry', icon: ChartIcon },
  { id: 'export', label: 'Export', icon: CodeIcon },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  routines,
  savedRoutines,
  activeRoutineId,
  onSelectRoutine,
  onDeleteSavedRoutine,
  robotName,
  user,
  onSignIn,
  onSignOut,
}: SidebarProps) {
  const initials = user?.displayName
    ? user.displayName
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('')
    : user?.email?.[0]?.toUpperCase() ?? 'U';

  return (
    <aside className="sidebar glass" aria-label="Workspace navigation">
      <div className="sidebar-brand">
        <span className="sidebar-brand-mark" aria-hidden="true">
          <RouteIcon width={18} height={18} strokeWidth={2} />
        </span>
        <div>
          <div className="sidebar-brand-name">VEX Path Studio</div>
          <div className="sidebar-brand-sub">{robotName}</div>
        </div>
      </div>

      <div className="sidebar-account">
        {user ? (
          <div className="account-card">
            <div className="account-avatar" aria-hidden="true">
              {initials}
            </div>
            <div className="account-meta">
              <div className="account-name">{user.displayName || 'Signed In'}</div>
              <button
                id="btn-sign-out"
                type="button"
                className="account-action-link"
                onClick={onSignOut}
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <button
            id="btn-sidebar-signin"
            type="button"
            className="btn btn--neutral btn--sm"
            style={{ width: '100%' }}
            onClick={onSignIn}
          >
            Sign in with Google
          </button>
        )}
      </div>

      <nav className="sidebar-section" aria-label="Views">
        <div className="sidebar-section-label">Workspace</div>
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`sidebar-tab-${id}`}
            type="button"
            className="sidebar-item"
            aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => onSelectTab(id)}
          >
            <span className="sidebar-item-left">
              <Icon width={17} height={17} />
              <span className="sidebar-item-text">{label}</span>
            </span>
          </button>
        ))}
      </nav>

      <div className="sidebar-divider" />

      <div className="sidebar-section" aria-label="Sample routines">
        <div className="sidebar-section-label">Examples</div>
        {routines.map((rt) => (
          <button
            key={rt.id}
            id={`sidebar-routine-${rt.id}`}
            type="button"
            className="sidebar-item"
            aria-current={rt.id === activeRoutineId ? 'true' : undefined}
            onClick={() => onSelectRoutine(rt.id)}
          >
            <span className="sidebar-item-left">
              <span className="sidebar-item-text">{rt.name}</span>
            </span>
            <span className="sidebar-routine-meta">
              {rt.mode === 'match' ? '15s' : '60s'}
            </span>
          </button>
        ))}
      </div>

      {user && (
        <>
          <div className="sidebar-divider" />
          <div className="sidebar-section" aria-label="Saved routines">
            <div className="sidebar-section-label">Saved ({savedRoutines.length})</div>
            {savedRoutines.length === 0 ? (
              <div className="sidebar-empty">No saved routines yet.</div>
            ) : (
              savedRoutines.map((rt) => (
                <div key={rt.id} className="sidebar-saved-row">
                  <button
                    id={`sidebar-saved-${rt.id}`}
                    type="button"
                    className="sidebar-item"
                    aria-current={rt.id === activeRoutineId ? 'true' : undefined}
                    onClick={() => onSelectRoutine(rt.id)}
                  >
                    <span className="sidebar-item-left">
                      <span className="sidebar-item-text">{rt.name}</span>
                    </span>
                    <span className="sidebar-routine-meta">
                      {rt.totalTimeSec.toFixed(1)}s
                    </span>
                  </button>
                  <button
                    type="button"
                    className="sidebar-delete-btn"
                    aria-label={`Delete saved routine ${rt.name}`}
                    onClick={() => onDeleteSavedRoutine(rt.id)}
                  >
                    <TrashIcon width={14} height={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}
