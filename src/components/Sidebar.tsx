import { ChartIcon, CodeIcon, GaugeIcon, RouteIcon } from './Icons.tsx';
import type { Routine } from '../engine/types.ts';

export type NavTab = 'planner' | 'drivetrain' | 'telemetry' | 'export';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  routines: Routine[];
  activeRoutineId: string;
  onSelectRoutine: (id: string) => void;
  robotName: string;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof RouteIcon }[] = [
  { id: 'planner', label: 'Planner', icon: RouteIcon },
  { id: 'drivetrain', label: 'Drivetrain', icon: GaugeIcon },
  { id: 'telemetry', label: 'Telemetry', icon: ChartIcon },
  { id: 'export', label: 'Export', icon: CodeIcon },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  routines,
  activeRoutineId,
  onSelectRoutine,
  robotName,
}: SidebarProps) {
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

      <div className="sidebar-section" aria-label="Autonomous routines">
        <div className="sidebar-section-label">Routines</div>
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
              <span className="sidebar-item-text">{rt.name.replace('29295C ', '')}</span>
            </span>
            <span className="sidebar-routine-meta">
              {rt.mode === 'match' ? '15s' : '60s'}
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
