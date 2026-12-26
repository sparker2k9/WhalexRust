import type { Worktree } from './api';
import { firstPaneId } from './layout';
import type { LayoutNode, Tab } from './layout';

export interface Session {
  workspace: { repo: string; wt: Worktree } | null;
  layout: LayoutNode;
  activePaneId: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeTab(tab: Tab): Tab {
  if (tab.kind === 'terminal') {
    if (!tab.startup && !tab.initialInput) return tab;
    return { id: tab.id, kind: 'terminal', title: 'Terminal', cwd: tab.cwd, worktreeKey: tab.worktreeKey };
  }
  if (tab.kind === 'editor') return { ...tab, dirty: false };
  return tab;
}

export function sanitizeLayout(node: LayoutNode): LayoutNode {
  if (node.kind === 'pane') return { ...node, tabs: node.tabs.map(sanitizeTab) };
  return { ...node, first: sanitizeLayout(node.first), second: sanitizeLayout(node.second) };
}

function parseTab(raw: unknown): Tab | null {
  if (!isObject(raw)) return null;
  const { id, kind, title, cwd } = raw;
  if (typeof id !== 'string' || typeof title !== 'string' || typeof cwd !== 'string') return null;
  if (kind !== 'terminal' && kind !== 'editor' && kind !== 'diff' && kind !== 'browser') return null;
  const worktreeKey = typeof raw.worktreeKey === 'string' ? raw.worktreeKey : cwd;
  if (kind === 'browser') {
    return { id, kind, title, cwd, worktreeKey, url: typeof raw.url === 'string' ? raw.url : '' };
  }
  if (kind === 'terminal') {
    const startup = typeof raw.startup === 'string' && raw.startup ? raw.startup : undefined;
    return { id, kind, title, cwd, worktreeKey, startup };
  }
  if (typeof raw.path !== 'string') return null;
  if (kind === 'editor') {
    const line =
      typeof raw.line === 'number' && Number.isFinite(raw.line) && raw.line >= 1
        ? Math.floor(raw.line)
        : undefined;
    const lineKey =
      typeof raw.lineKey === 'number' && Number.isFinite(raw.lineKey) ? raw.lineKey : undefined;
    return { id, kind, title, cwd, worktreeKey, path: raw.path, dirty: false, line, lineKey };
  }
  return { id, kind, title, cwd, worktreeKey, path: raw.path, staged: raw.staged === true };
}

function parseNode(raw: unknown, depth = 0): LayoutNode | null {
  if (depth > 32 || !isObject(raw)) return null;
  if (raw.kind === 'pane') {
    if (typeof raw.id !== 'string') return null;
    const tabs = Array.isArray(raw.tabs)
      ? raw.tabs.map(parseTab).filter((tab): tab is Tab => tab !== null)
      : [];
    const activeTabId =
      typeof raw.activeTabId === 'string' && tabs.some((t) => t.id === raw.activeTabId)
        ? raw.activeTabId
        : (tabs[0]?.id ?? null);
    return { kind: 'pane', id: raw.id, tabs, activeTabId };
  }
  if (raw.kind === 'split') {
    if (typeof raw.id !== 'string') return null;
    const first = parseNode(raw.first, depth + 1);
    const second = parseNode(raw.second, depth + 1);
    if (!first || !second) return null;
    const direction = raw.direction === 'column' ? 'column' : 'row';
    const ratio =
      typeof raw.ratio === 'number' && Number.isFinite(raw.ratio)
        ? Math.min(0.85, Math.max(0.15, raw.ratio))
        : 0.5;
    return { kind: 'split', id: raw.id, direction, ratio, first, second };
  }
  return null;
}

function parseWorkspace(raw: unknown): { repo: string; wt: Worktree } | null {
  if (!isObject(raw) || typeof raw.repo !== 'string' || !isObject(raw.wt)) return null;
  const wt = raw.wt;
  if (typeof wt.path !== 'string') return null;
  return {
    repo: raw.repo,
    wt: {
      path: wt.path,
      branch: typeof wt.branch === 'string' ? wt.branch : null,
      head: typeof wt.head === 'string' ? wt.head : '',
      isMain: wt.isMain === true,
      isDetached: wt.isDetached === true,
      isBare: wt.isBare === true,
      prunable: wt.prunable === true,
      isGit: wt.isGit !== false,
    },
  };
}

export function parseSession(raw: unknown): Session | null {
  if (!isObject(raw)) return null;
  const layout = parseNode(raw.layout);
  if (!layout) return null;
  const activePaneId =
    typeof raw.activePaneId === 'string' ? raw.activePaneId : firstPaneId(layout);
  return { workspace: parseWorkspace(raw.workspace), layout, activePaneId };
}

export function nextCounters(layout: LayoutNode): { tab: number; pane: number } {
  let tab = 1;
  let pane = 1;
  const visit = (node: LayoutNode) => {
    if (node.kind === 'pane') {
      const paneMatch = /^p(\d+)$/.exec(node.id);
      if (paneMatch) pane = Math.max(pane, Number(paneMatch[1]) + 1);
      for (const t of node.tabs) {
        const tabMatch = /^t(\d+)$/.exec(t.id);
        if (tabMatch) tab = Math.max(tab, Number(tabMatch[1]) + 1);
      }
      return;
    }
    visit(node.first);
    visit(node.second);
  };
  visit(layout);
  return { tab, pane };
}
