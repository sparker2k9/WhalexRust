export type Tab =
  | {
      id: string;
      kind: 'terminal';
      title: string;
      cwd: string;
      worktreeKey: string;
      startup?: string;
      initialInput?: string;
    }
  | {
      id: string;
      kind: 'editor';
      title: string;
      cwd: string;
      worktreeKey: string;
      path: string;
      dirty: boolean;
      line?: number;
      lineKey?: number;
    }
  | {
      id: string;
      kind: 'diff';
      title: string;
      cwd: string;
      worktreeKey: string;
      path: string;
      staged: boolean;
    }
  | { id: string; kind: 'browser'; title: string; cwd: string; worktreeKey: string; url: string };

export interface PaneNode {
  kind: 'pane';
  id: string;
  tabs: Tab[];
  activeTabId: string | null;
}

export interface SplitNode {
  kind: 'split';
  id: string;
  direction: 'row' | 'column';
  first: LayoutNode;
  second: LayoutNode;
  ratio: number;
}

export type LayoutNode = PaneNode | SplitNode;

export function makePane(id: string): PaneNode {
  return { kind: 'pane', id, tabs: [], activeTabId: null };
}

export function findTab(node: LayoutNode, tabId: string): { paneId: string; tab: Tab } | null {
  if (node.kind === 'pane') {
    const tab = node.tabs.find((t) => t.id === tabId);
    return tab ? { paneId: node.id, tab } : null;
  }
  return findTab(node.first, tabId) ?? findTab(node.second, tabId);
}

export function findTabBy(node: LayoutNode, match: (tab: Tab) => boolean): { paneId: string; tab: Tab } | null {
  if (node.kind === 'pane') {
    const tab = node.tabs.find(match);
    return tab ? { paneId: node.id, tab } : null;
  }
  return findTabBy(node.first, match) ?? findTabBy(node.second, match);
}

export function findPane(node: LayoutNode, paneId: string): PaneNode | null {
  if (node.kind === 'pane') return node.id === paneId ? node : null;
  return findPane(node.first, paneId) ?? findPane(node.second, paneId);
}

export function firstPaneId(node: LayoutNode): string {
  return node.kind === 'pane' ? node.id : firstPaneId(node.first);
}

export function countTabs(node: LayoutNode): number {
  return node.kind === 'pane' ? node.tabs.length : countTabs(node.first) + countTabs(node.second);
}

export function replacePane(node: LayoutNode, paneId: string, fn: (pane: PaneNode) => LayoutNode): LayoutNode {
  if (node.kind === 'pane') return node.id === paneId ? fn(node) : node;
  const first = replacePane(node.first, paneId, fn);
  const second = replacePane(node.second, paneId, fn);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function updatePane(node: LayoutNode, paneId: string, fn: (pane: PaneNode) => PaneNode): LayoutNode {
  return replacePane(node, paneId, fn);
}

export function addTab(node: LayoutNode, paneId: string, tab: Tab): LayoutNode {
  return updatePane(node, paneId, (pane) => ({
    ...pane,
    tabs: [...pane.tabs, tab],
    activeTabId: tab.id,
  }));
}

export function activateTabInPane(node: LayoutNode, paneId: string, tabId: string): LayoutNode {
  return updatePane(node, paneId, (pane) => ({ ...pane, activeTabId: tabId }));
}

function removeTabInner(
  node: LayoutNode,
  tabId: string,
): { node: LayoutNode; removed: boolean; emptiedPane: boolean } {
  if (node.kind === 'pane') {
    const index = node.tabs.findIndex((t) => t.id === tabId);
    if (index === -1) return { node, removed: false, emptiedPane: false };
    const tabs = node.tabs.filter((t) => t.id !== tabId);
    let activeTabId = node.activeTabId;
    if (activeTabId === tabId) {
      activeTabId = tabs.length > 0 ? tabs[Math.min(index, tabs.length - 1)].id : null;
    }
    return {
      node: { ...node, tabs, activeTabId },
      removed: true,
      emptiedPane: tabs.length === 0,
    };
  }
  const left = removeTabInner(node.first, tabId);
  if (left.removed) {
    if (left.emptiedPane) return { node: node.second, removed: true, emptiedPane: false };
    return { node: { ...node, first: left.node }, removed: true, emptiedPane: false };
  }
  const right = removeTabInner(node.second, tabId);
  if (right.removed) {
    if (right.emptiedPane) return { node: node.first, removed: true, emptiedPane: false };
    return { node: { ...node, second: right.node }, removed: true, emptiedPane: false };
  }
  return { node, removed: false, emptiedPane: false };
}

export function removeTab(node: LayoutNode, tabId: string): LayoutNode {
  return removeTabInner(node, tabId).node;
}

export function splitPane(
  node: LayoutNode,
  paneId: string,
  splitId: string,
  newPane: PaneNode,
  direction: 'row' | 'column',
): LayoutNode {
  return replacePane(node, paneId, (pane) => ({
    kind: 'split',
    id: splitId,
    direction,
    ratio: 0.5,
    first: pane,
    second: newPane,
  }));
}

export function setSplitRatio(node: LayoutNode, splitId: string, ratio: number): LayoutNode {
  if (node.kind === 'pane') return node;
  if (node.id === splitId) return { ...node, ratio };
  const first = setSplitRatio(node.first, splitId, ratio);
  const second = setSplitRatio(node.second, splitId, ratio);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function insertTabIntoPane(
  node: LayoutNode,
  paneId: string,
  tab: Tab,
  beforeTabId: string | null,
): LayoutNode {
  if (node.kind === 'pane') {
    if (node.id !== paneId) return node;
    const tabs = [...node.tabs];
    let insertAt = tabs.length;
    if (beforeTabId) {
      const bi = tabs.findIndex((t) => t.id === beforeTabId);
      if (bi !== -1) insertAt = bi;
    }
    tabs.splice(insertAt, 0, tab);
    return { ...node, tabs, activeTabId: tab.id };
  }
  const first = insertTabIntoPane(node.first, paneId, tab, beforeTabId);
  const second = insertTabIntoPane(node.second, paneId, tab, beforeTabId);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function moveTabToPane(
  node: LayoutNode,
  tabId: string,
  targetPaneId: string,
  beforeTabId: string | null,
): LayoutNode {
  const found = findTab(node, tabId);
  if (!found) return node;
  if (found.paneId === targetPaneId) return moveTab(node, tabId, beforeTabId);
  const tab = found.tab;
  const removed = removeTab(node, tabId);
  return insertTabIntoPane(removed, targetPaneId, tab, beforeTabId);
}

export function moveTab(node: LayoutNode, tabId: string, beforeTabId: string | null): LayoutNode {
  if (node.kind === 'pane') {
    const index = node.tabs.findIndex((t) => t.id === tabId);
    if (index === -1) return node;
    const tab = node.tabs[index];
    const without = node.tabs.filter((t) => t.id !== tabId);
    let insertAt = without.length;
    if (beforeTabId) {
      const bi = without.findIndex((t) => t.id === beforeTabId);
      if (bi !== -1) insertAt = bi;
    }
    const tabs = [...without.slice(0, insertAt), tab, ...without.slice(insertAt)];
    if (tabs.length === node.tabs.length && tabs.every((t, i) => t.id === node.tabs[i].id)) return node;
    return { ...node, tabs };
  }
  const first = moveTab(node.first, tabId, beforeTabId);
  const second = moveTab(node.second, tabId, beforeTabId);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function closeOtherTabs(node: LayoutNode, keepTabId: string): LayoutNode {
  if (node.kind === 'pane') {
    if (!node.tabs.some((t) => t.id === keepTabId)) return node;
    const tabs = node.tabs.filter((t) => t.id === keepTabId);
    return { ...node, tabs, activeTabId: keepTabId };
  }
  const first = closeOtherTabs(node.first, keepTabId);
  const second = closeOtherTabs(node.second, keepTabId);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function closeTabsToLeft(node: LayoutNode, tabId: string): LayoutNode {
  if (node.kind === 'pane') {
    const idx = node.tabs.findIndex((t) => t.id === tabId);
    if (idx < 0) return node;
    const keep = node.tabs.slice(idx);
    const removed = node.tabs.slice(0, idx);
    return { ...node, tabs: keep, activeTabId: node.activeTabId && keep.some((t) => t.id === node.activeTabId) ? node.activeTabId : (keep[0]?.id ?? null) };
  }
  return { ...node, first: closeTabsToLeft(node.first, tabId), second: closeTabsToLeft(node.second, tabId) };
}

export function closeTabsToRight(node: LayoutNode, tabId: string): LayoutNode {
  if (node.kind === 'pane') {
    const index = node.tabs.findIndex((t) => t.id === tabId);
    if (index === -1) return node;
    const tabs = node.tabs.slice(0, index + 1);
    const activeStillThere = tabs.some((t) => t.id === node.activeTabId);
    return { ...node, tabs, activeTabId: activeStillThere ? node.activeTabId : tabId };
  }
  const first = closeTabsToRight(node.first, tabId);
  const second = closeTabsToRight(node.second, tabId);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function renameTab(node: LayoutNode, tabId: string, title: string): LayoutNode {
  return updateTab(node, tabId, (t) => ({ ...t, title }));
}

export function updateTab(node: LayoutNode, tabId: string, fn: (tab: Tab) => Tab): LayoutNode {
  if (node.kind === 'pane') {
    if (!node.tabs.some((t) => t.id === tabId)) return node;
    return { ...node, tabs: node.tabs.map((t) => (t.id === tabId ? fn(t) : t)) };
  }
  const first = updateTab(node.first, tabId, fn);
  const second = updateTab(node.second, tabId, fn);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}
