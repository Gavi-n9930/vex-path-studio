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
  planner: 'Planner',
  drivetrain: 'Drivetrain',
  telemetry: 'Telemetry',
  export: 'Export',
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
    <header className="toolbar">
      <div className="toolbar-leading">
        <div className="toolbar-pill glass">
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
          <span className="toolbar-context-label">{VIEW_TITLES[activeTab]}</span>
        </div>
      </div>

      <div className="toolbar-center">
        <div className="toolbar-pill glass">
          <button
            id="btn-undo"
            type="button"
            className="btn btn--plain btn--sm"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo last change"
            title="Undo (Ctrl+Z)"
          >
            <UndoIcon width={15} height={15} />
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
            <RedoIcon width={15} height={15} />
            <span>Redo</span>
          </button>
          {activeTab === 'planner' && (
            <button
              id="btn-add-waypoint-mode"
              type="button"
              className={`btn btn--sm ${addMode ? 'btn--active-mode' : 'btn--plain'}`}
              aria-pressed={addMode}
              onClick={onToggleAddMode}
            >
              <PlusIcon width={15} height={15} />
              <span>{addMode ? 'Adding' : 'Add Waypoint'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="toolbar-pill glass">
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
