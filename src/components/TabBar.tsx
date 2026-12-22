import { ChartIcon, CodeIcon, GamepadIcon, GaugeIcon, RouteIcon } from './Icons.tsx';
import type { NavTab } from './Sidebar.tsx';

interface TabBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const ITEMS: { id: NavTab; label: string; icon: typeof RouteIcon }[] = [
  { id: 'planner', label: 'Planner', icon: RouteIcon },
  { id: 'practice', label: 'Practice', icon: GamepadIcon },
  { id: 'drivetrain', label: 'Drivetrain', icon: GaugeIcon },
  { id: 'telemetry', label: 'Telemetry', icon: ChartIcon },
  { id: 'export', label: 'Export', icon: CodeIcon },
];

export function TabBar({ activeTab, onSelectTab }: TabBarProps) {
  return (
    <nav className="tabbar glass" aria-label="Primary navigation">
      {ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          id={`tabbar-${id}`}
          type="button"
          className="tab-btn"
          aria-current={activeTab === id ? 'page' : undefined}
          onClick={() => onSelectTab(id)}
        >
          <Icon width={20} height={20} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
