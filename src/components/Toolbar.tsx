import {
  CodeIcon,
  CopyIcon,
  CursorMoveIcon,
  PencilIcon,
  RedoIcon,
  SidebarIcon,
  UndoIcon,
} from './Icons.tsx';
import type { NavTab } from './Sidebar.tsx';

export type CanvasTool = 'draw' | 'edit';

interface ToolbarProps {
  activeTab: NavTab;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canvasTool: CanvasTool;
  onChangeCanvasTool: (tool: CanvasTool) => void;
  onOpenExport: () => void;
  onCopyExport: () => void;
  copied: boolean;
}

const VIEW_TITLES: Record<NavTab, string> = {
  planner: 'Planner',
  practice: 'Driver Practice',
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
  canvasTool,
  onChangeCanvasTool,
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

      {activeTab !== 'practice' && (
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
              <div className="segmented segmented--toolbar" role="group" aria-label="Canvas tool">
                <button
                  id="btn-tool-draw"
                  type="button"
                  aria-pressed={canvasTool === 'draw'}
                  onClick={() => onChangeCanvasTool('draw')}
                >
                  <PencilIcon width={13} height={13} />
                  <span>Draw</span>
                </button>
                <button
                  id="btn-tool-edit"
                  type="button"
                  aria-pressed={canvasTool === 'edit'}
                  onClick={() => onChangeCanvasTool('edit')}
                >
                  <CursorMoveIcon width={13} height={13} />
                  <span>Edit</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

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
