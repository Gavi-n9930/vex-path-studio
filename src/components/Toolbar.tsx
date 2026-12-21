import {
  CodeIcon,
  CopyIcon,
  PlusIcon,
  RedoIcon,
  SidebarIcon,
  UndoIcon,
} from './Icons.tsx';
import type { NavTab } from './Sidebar.tsx';

interface ToolbarProps {
  activeTab: NavTab;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  addMode: boolean;
  onToggleAddMode: () => void;
  onOpenExport: () => void;
  onCopyExport: () => void;
  copied: boolean;
}

const VIEW_TITLES: Record<NavTab, string> = {
  planner: 'Path Planner',
  drivetrain: 'Drivetrain',
  telemetry: 'Telemetry',
  export: 'Export C++',
};

export function Toolbar({
  activeTab,
  sidebarOpen,
  onToggleSidebar,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  addMode,
  onToggleAddMode,
  onOpenExport,
  onCopyExport,
  copied,
}: ToolbarProps) {
  return (
    <header className="toolbar glass">
      <div className="toolbar-group toolbar-leading">
        <button
          id="btn-toggle-sidebar"
          type="button"
          className="btn btn--plain btn--icon sidebar-toggle-desktop"
          aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          aria-expanded={sidebarOpen}
          onClick={onToggleSidebar}
        >
          <SidebarIcon width={18} height={18} />
        </button>
        <h1 className="toolbar-title">{VIEW_TITLES[activeTab]}</h1>
      </div>

      <div className="toolbar-group toolbar-center">
        <button
          id="btn-undo"
          type="button"
          className="btn btn--plain btn--sm"
          disabled={!canUndo}
          onClick={onUndo}
          aria-label="Undo last change"
          title="Undo (Ctrl+Z)"
        >
          <UndoIcon width={16} height={16} />
          <span>Undo</span>
        </button>
        <button
          id="btn-redo"
          type="button"
          className="btn btn--plain btn--sm"
          disabled={!canRedo}
          onClick={onRedo}
          aria-label="Redo last change"
          title="Redo (Ctrl+Shift+Z)"
        >
          <RedoIcon width={16} height={16} />
          <span>Redo</span>
        </button>
        {activeTab === 'planner' && (
          <button
            id="btn-add-waypoint-mode"
            type="button"
            className={`btn btn--sm ${addMode ? 'btn--active-mode' : 'btn--neutral'}`}
            aria-pressed={addMode}
            onClick={onToggleAddMode}
          >
            <PlusIcon width={15} height={15} />
            <span>{addMode ? 'Adding Waypoint' : 'Add Waypoint'}</span>
          </button>
        )}
      </div>

      <div className="toolbar-group">
        {activeTab === 'export' ? (
          <button
            id="btn-toolbar-primary"
            type="button"
            className="btn btn--prominent btn--sm"
            onClick={onCopyExport}
          >
            <CopyIcon width={15} height={15} />
            <span>{copied ? 'Copied' : 'Copy Code'}</span>
          </button>
        ) : (
          <button
            id="btn-toolbar-primary"
            type="button"
            className="btn btn--prominent btn--sm"
            onClick={onOpenExport}
          >
            <CodeIcon width={15} height={15} />
            <span>Export C++</span>
          </button>
        )}
      </div>
    </header>
  );
}
