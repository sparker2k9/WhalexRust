import { useEffect, useState } from 'react';
import { createEntry, deleteEntry, DirEntry, listDir, openInDefaultApp, renameEntry } from './api';

interface ExplorerProps {
  root: string;
  onOpenFile: (path: string) => void;
  refreshSignal?: number;
  revealPath?: string | null;
}

function relOf(root: string, path: string): string {
  return path.slice(root.replace(/[\\/]+$/, '').length + 1).replace(/\\/g, '/');
}

export function Explorer({ root, onOpenFile, revealPath }: ExplorerProps) {
  const [children, setChildren] = useState<Record<string, DirEntry[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showHidden, setShowHidden] = useState(false);
  const [collapsedAll, setCollapsedAll] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState<'file' | 'dir' | null>(null);
  const [createName, setCreateName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setChildren({});
    setExpanded({});
    setError(null);
    setCreating(null);
    setRenaming(null);
    setPendingDelete(null);
    listDir(root)
      .then((entries) => {
        if (!cancelled) setChildren({ [root]: entries });
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [root]);

  useEffect(() => {
    if (collapsedAll === 0) return;
    setExpanded({});
  }, [collapsedAll]);

  useEffect(() => {
    if (!revealPath) return;
    const rel = revealPath.startsWith(root) ? revealPath.slice(root.length) : revealPath;
    const parts = rel.split('/').filter(Boolean);
    let dir = root;
    const dirs: string[] = [root];
    for (let i = 0; i < parts.length - 1; i++) {
      dir = dir + '/' + parts[i];
      dirs.push(dir);
    }
    (async () => {
      for (const d of dirs) {
        setExpanded((prev) => ({ ...prev, [d]: true }));
        if (!children[d]) {
          try {
            const entries = await listDir(d);
            setChildren((prev) => ({ ...prev, [d]: entries }));
          } catch {
            // ignore
          }
        }
      }
    })();
  }, [revealPath, root]);

  useEffect(() => {
    function onFocus() {
      void reload();
    }
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [root]);

  async function toggleDir(dir: string) {
    if (expanded[dir]) {
      setExpanded((map) => ({ ...map, [dir]: false }));
      return;
    }
    setExpanded((map) => ({ ...map, [dir]: true }));
    if (children[dir]) return;
    try {
      const entries = await listDir(dir);
      setChildren((map) => ({ ...map, [dir]: entries }));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }

  async function reload() {
    const dirs = [root, ...Object.keys(expanded).filter((dir) => expanded[dir])];
    const next: Record<string, DirEntry[]> = {};
    for (const dir of dirs) {
      try {
        next[dir] = await listDir(dir);
      } catch {
        // A renamed or deleted folder is gone; leave it out.
      }
    }
    setChildren(next);
    setError(null);
  }

  async function pickNew(kind: 'file' | 'dir') {
    setCreating(kind);
    setCreateName('');
    setRenaming(null);
    setPendingDelete(null);
  }

  async function submitCreate(event: React.FormEvent) {
    event.preventDefault();
    const name = createName.trim();
    if (!creating || !name || busy) return;
    setBusy(true);
    try {
      const path = await createEntry(root, name, creating === 'dir');
      setCreating(null);
      setCreateName('');
      await reload();
      if (creating === 'file') onOpenFile(path);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function startRename(entry: DirEntry) {
    setRenaming(entry.path);
    setRenameValue(entry.name);
    setPendingDelete(null);
    setCreating(null);
  }

  async function submitRename(event: React.FormEvent, entry: DirEntry) {
    event.preventDefault();
    const name = renameValue.trim();
    if (!name || busy) return;
    const parent = entry.path.slice(0, entry.path.length - entry.name.length);
    const target = `${parent}${name}`;
    if (target === entry.path) {
      setRenaming(null);
      return;
    }
    setBusy(true);
    try {
      await renameEntry(root, relOf(root, entry.path), relOf(root, target));
      setRenaming(null);
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(entry: DirEntry) {
    if (busy) return;
    setBusy(true);
    try {
      await deleteEntry(root, relOf(root, entry.path));
      setPendingDelete(null);
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function renderDir(dir: string, depth: number) {
    let entries = children[dir];
    if (!entries) return null;
    if (!showHidden) {
      entries = entries.filter((e) => !e.name.startsWith('.'));
    }
    if (entries.length === 0) {
      return (
        <div className="tree-empty" style={{ paddingLeft: 12 + depth * 12 }}>
          empty
        </div>
      );
    }
    return entries.map((entry) => (
      <div key={entry.path}>
        <div className="tree-line">
          {renaming === entry.path ? (
            <form
              className="tree-rename"
              style={{ paddingLeft: 8 + depth * 12 }}
              onSubmit={(e) => submitRename(e, entry)}
            >
              <input
                autoFocus
                value={renameValue}
                spellCheck={false}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenaming(null);
                }}
              />
            </form>
          ) : (
            <button
              className={`tree-row ${entry.isDir ? 'dir' : 'file'}`}
              style={{ paddingLeft: 8 + depth * 12 }}
              title={entry.path}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', entry.path);
                e.dataTransfer.setData('application/x-whale-path', entry.path);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => (entry.isDir ? toggleDir(entry.path) : onOpenFile(entry.path))}
            >
              <span className="tree-icon">{entry.isDir ? (expanded[entry.path] ? '▾' : '▸') : '·'}</span>
              <span className="tree-name">{entry.name}</span>
            </button>
          )}
          {renaming !== entry.path && (
            <span className="tree-actions">
              <button className="icon" title="Open in default app" onClick={() => void openInDefaultApp(entry.path)}>
                ↗
              </button>
              <button className="icon" title="Rename" onClick={() => startRename(entry)}>
                ✎
              </button>
              <button
                className="icon"
                title="Delete"
                onClick={() => setPendingDelete(entry.path === pendingDelete ? null : entry.path)}
              >
                ×
              </button>
            </span>
          )}
        </div>
        {pendingDelete === entry.path && (
          <div className="tree-confirm" style={{ marginLeft: 12 + depth * 12 }}>
            Delete {entry.isDir ? 'folder' : 'file'} “{entry.name}”?
            <button className="danger" disabled={busy} onClick={() => confirmDelete(entry)}>
              Delete
            </button>
            <button disabled={busy} onClick={() => setPendingDelete(null)}>
              Cancel
            </button>
          </div>
        )}
        {entry.isDir && expanded[entry.path] && renderDir(entry.path, depth + 1)}
      </div>
    ));
  }

  return (
    <div className="explorer">
      <div className="tree-tools">
        <button className="icon" title="New file" onClick={() => pickNew('file')}>
          + file
        </button>
        <button className="icon" title="New folder" onClick={() => pickNew('dir')}>
          + dir
        </button>
        <button className="icon" title="Refresh files" onClick={reload}>
          ↻
        </button>
        <button className="icon" title="Collapse all folders" onClick={() => setCollapsedAll((n) => n + 1)}>
          ‹
        </button>
        <button
          className={`icon ${showHidden ? 'active' : ''}`}
          title="Show hidden files"
          onClick={() => setShowHidden((v) => !v)}
        >
          .
        </button>
      </div>
      {creating && (
        <form className="create tree-create" onSubmit={submitCreate}>
          <input
            autoFocus
            placeholder={creating === 'dir' ? 'New folder name' : 'New file name'}
            value={createName}
            spellCheck={false}
            disabled={busy}
            onChange={(e) => setCreateName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setCreating(null);
            }}
          />
          <div className="row">
            <button type="submit" className="primary" disabled={busy || !createName.trim()}>
              {busy ? 'Working…' : 'Create'}
            </button>
            <button type="button" disabled={busy} onClick={() => setCreating(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && (
        <div className="panel-error" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      {children[root] ? renderDir(root, 0) : <div className="panel-muted">Loading…</div>}
    </div>
  );
}
