import { useCallback, useEffect, useState } from 'react';
import { BlameLine, gitBlame } from './api';

interface BlameViewProps {
  worktree: string;
  path: string;
  onClose: () => void;
}

export function BlameView({ worktree, path, onClose }: BlameViewProps) {
  const [lines, setLines] = useState<BlameLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setLines(await gitBlame(worktree, path));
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
      <div className="palette" onClick={(e) => e.stopPropagation()} style={{ width: 'min(900px, 95vw)', maxHeight: '85vh' }}>
        <div style={{ padding: 14, fontSize: 14, fontWeight: 600, borderBottom: '1px solid var(--border)' }}>
          Blame: {path.split('/').pop()}
        </div>
        <div className="palette-list" style={{ flex: 1, overflowY: 'auto', fontFamily: 'monospace', fontSize: 12 }}>
          {busy && <div className="palette-empty">Loading…</div>}
          {error && <div className="palette-error">{error}</div>}
          {!busy && !error && lines.length === 0 && <div className="palette-empty">No blame data.</div>}
          {lines.map((l) => (
            <div key={l.line} style={{ display: 'flex', gap: 8, padding: '2px 8px', borderBottom: '1px solid var(--border)' }}>
              <span style={{ color: 'var(--text-dim)', minWidth: 40 }}>{l.line}</span>
              <span style={{ color: 'var(--text-dim)', minWidth: 80 }}>{l.shortHash}</span>
              <span style={{ color: 'var(--text-dim)', minWidth: 120 }}>{l.author}</span>
              <span style={{ color: 'var(--text-dim)', minWidth: 90 }}>{l.date}</span>
              <span style={{ flex: 1, color: 'var(--text)' }}>{l.text}</span>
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
