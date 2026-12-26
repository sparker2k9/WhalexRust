import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import type { LayoutNode, PaneNode, SplitNode, Tab } from './layout';
import { IconClose, IconFile, IconGlobe, IconTerminal } from './Icons';

export interface PaneActions {
  activatePane: (paneId: string) => void;
  activateTab: (paneId: string, tabId: string) => void;
  closeTab: (tabId: string) => void;
  setRatio: (splitId: string, ratio: number) => void;
  moveTab: (tabId: string, beforeTabId: string | null) => void;
  moveTabToPane: (tabId: string, targetPaneId: string, beforeTabId: string | null) => void;
  renderTab: (tab: Tab, active: boolean) => ReactNode;
}

interface PanesViewProps {
  tree: LayoutNode;
  activePaneId: string;
  actions: PaneActions;
}

export function PanesView({ tree, activePaneId, actions }: PanesViewProps) {
  if (tree.kind === 'pane') {
    return <PaneView pane={tree} active={tree.id === activePaneId} actions={actions} />;
  }
  return <SplitView node={tree} activePaneId={activePaneId} actions={actions} />;
}

function SplitView({ node, activePaneId, actions }: { node: SplitNode; activePaneId: string; actions: PaneActions }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const size = node.direction === 'row' ? rect.width : rect.height;
    if (size <= 0) return;
    setDragging(true);
    const move = (ev: PointerEvent) => {
      const offset = node.direction === 'row' ? ev.clientX - rect.left : ev.clientY - rect.top;
      const ratio = Math.min(0.85, Math.max(0.15, offset / size));
      actions.setRatio(node.id, ratio);
    };
    const up = () => {
      setDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  return (
    <div ref={boxRef} className={`split ${node.direction} ${dragging ? 'dragging' : ''}`}>
      <div className="split-child" style={{ flex: `${node.ratio} 1 0` }}>
        <PanesView tree={node.first} activePaneId={activePaneId} actions={actions} />
      </div>
      <div
        className={`divider ${node.direction}`}
        title="Drag to resize"
        onPointerDown={startDrag}
      />
      <div className="split-child" style={{ flex: `${1 - node.ratio} 1 0` }}>
        <PanesView tree={node.second} activePaneId={activePaneId} actions={actions} />
      </div>
    </div>
  );
}

function PaneView({ pane, active, actions }: { pane: PaneNode; active: boolean; actions: PaneActions }) {
  const hasActiveTab = pane.tabs.some((t) => t.id === pane.activeTabId);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropBeforeId, setDropBeforeId] = useState<string | null | undefined>(undefined);

  function draggedId(e: React.DragEvent): string {
    return e.dataTransfer.getData('text/plain') || draggingId || '';
  }

  function onDragStart(e: React.DragEvent<HTMLDivElement>, tabId: string) {
    setDraggingId(tabId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', tabId);
  }

  function onDragOver(e: React.DragEvent<HTMLDivElement>, tabId: string) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const d = draggedId(e);
    if (d && d !== tabId) {
      setDropBeforeId(tabId);
    }
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>, tabId: string | null) {
    e.preventDefault();
    e.stopPropagation();
    const d = draggedId(e);
    if (d && d !== tabId) {
      const isLocal = pane.tabs.some((t) => t.id === d);
      if (isLocal) {
        actions.moveTab(d, tabId);
      } else {
        actions.moveTabToPane(d, pane.id, tabId);
      }
    }
    setDraggingId(null);
    setDropBeforeId(undefined);
  }

  function onDragEnd() {
    setDraggingId(null);
    setDropBeforeId(undefined);
  }

  return (
    <div
      className={`pane-wrap ${active ? 'pane-focused' : ''}`}
      onMouseDownCapture={() => {
        if (!active) actions.activatePane(pane.id);
      }}
    >
      <div
        className="pane-tabs"
        onDragOver={(e) => {
          e.preventDefault();
          if (draggingId && e.target === e.currentTarget) setDropBeforeId(null);
        }}
        onDrop={(e) => onDrop(e, null)}
      >
        {pane.tabs.map((tab) => (
          <div
            key={tab.id}
            draggable
            className={`pane-tab ${tab.id === pane.activeTabId ? 'active' : ''} ${draggingId === tab.id ? 'dragging' : ''} ${dropBeforeId === tab.id ? 'drop-before' : ''}`}
            onClick={() => {
              if (!draggingId) actions.activateTab(pane.id, tab.id);
            }}
            onDragStart={(e) => onDragStart(e, tab.id)}
            onDragOver={(e) => onDragOver(e, tab.id)}
            onDrop={(e) => onDrop(e, tab.id)}
            onDragEnd={onDragEnd}
          >
            <span className="tab-kind">
              {tab.kind === 'terminal' ? (
                <IconTerminal size={12} />
              ) : tab.kind === 'editor' ? (
                <IconFile size={12} />
              ) : tab.kind === 'browser' ? (
                <IconGlobe size={12} />
              ) : (
                '±'
              )}
            </span>
            <span className="tab-label">
              {tab.title}
              {tab.kind === 'editor' && tab.dirty ? ' ●' : ''}
            </span>
            <button
              className="tab-close"
              draggable={false}
              title="Close tab"
              onClick={(e) => {
                e.stopPropagation();
                actions.closeTab(tab.id);
              }}
            >
              <IconClose size={11} />
            </button>
          </div>
        ))}
        {pane.tabs.length === 0 && <span className="pane-tabs-empty">empty pane</span>}
      </div>
      <div className="pane-body">
        {pane.tabs.map((tab) => (
          <div
            key={tab.id}
            className="tab-surface"
            style={{ display: tab.id === pane.activeTabId ? 'flex' : 'none' }}
          >
            {actions.renderTab(tab, tab.id === pane.activeTabId)}
          </div>
        ))}
        {!hasActiveTab && (
          <div className="pane-empty">Pick a worktree or a file. Use Split above to add another pane.</div>
        )}
      </div>
    </div>
  );
}
