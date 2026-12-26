import { useCallback, useEffect, useState } from 'react';
import { basename } from './paths';
import { Commit, gitLog, gitLogFile } from './api';

interface LogViewProps {
  worktree: string;
  path?: string;
  onClose: () => void;
}

export function LogView({ worktree, path, onClose }: LogViewProps) {
  const [commits, setCommits] = useState<Commit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      if (path) {
        setCommits(await gitLogFile(worktree, path, 50));
      } else {
        setCommits(await gitLog(worktree, 50));
      }
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, [worktree, path]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()} style={{ width: 'min(720px, 90vw)', maxHeight: '80vh' }}>
        <div style={{ padding: 14, fontSize: 14, fontWeight: 600, borderBottom: '1px solid var(--border)' }}>
          {path ? `History of ${basename(path)}` : 'Commit history'}
        </div>
        <div className="palette-list" style={{ flex: 1, overflowY: 'auto' }}>
          {busy && <div className="palette-empty">Loading…</div>}
          {error && <div className="palette-error">{error}</div>}
          {!busy && !error && commits.length === 0 && (
            <div className="palette-empty">No commits.</div>
          )}
          {commits.map((c) => (
            <div key={c.hash} style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--text-dim)' }}>{c.shortHash}</span>
                <span style={{ flex: 1, color: 'var(--text)' }}>{c.subject}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2 }}>
                {c.author} · {c.date}
              </div>
            </div>
          ))}
        </div>
        <div className="palette-foot">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
