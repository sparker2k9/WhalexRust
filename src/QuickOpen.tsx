import { useEffect, useMemo, useRef, useState } from 'react';
import { searchFiles } from './api';
import { fuzzyScore } from './fuzzy';

const fileCache = new Map<string, string[]>();

interface QuickOpenProps {
  worktree: string;
  onPick: (relPath: string) => void;
  onClose: () => void;
}

export function QuickOpen({ worktree, onPick, onClose }: QuickOpenProps) {
  const [files, setFiles] = useState<string[] | null>(() => fileCache.get(worktree) ?? null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (files) return;
    let cancelled = false;
    searchFiles(worktree)
      .then((list) => {
        if (cancelled) return;
        fileCache.set(worktree, list);
        setFiles(list);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [worktree, files]);

  const results = useMemo(() => {
    if (!files) return [];
    const q = query.trim();
    if (!q) return files.slice(0, 100);
    const scored: Array<{ path: string; score: number }> = [];
    for (const path of files) {
      const score = fuzzyScore(q, path);
      if (score !== null) scored.push({ path, score });
    }
    scored.sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path));
    return scored.slice(0, 100).map((item) => item.path);
  }, [files, query]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${selected}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  function pick(path: string) {
    onPick(path);
  }

  const safeSelected = results.length === 0 ? 0 : Math.min(selected, results.length - 1);

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="palette-input"
          placeholder={files ? `Search ${files.length} files…` : 'Loading files…'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSelected(Math.min(results.length - 1, safeSelected + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelected(Math.max(0, safeSelected - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const hit = results[safeSelected];
              if (hit) pick(hit);
            }
          }}
        />
        {error && <div className="palette-error">{error}</div>}
        <div className="palette-list" ref={listRef}>
          {results.map((path, index) => {
            const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
            const dir = cut >= 0 ? path.slice(0, cut + 1) : '';
            const name = cut >= 0 ? path.slice(cut + 1) : path;
            return (
              <div
                key={path}
                data-index={index}
                className={`palette-item ${index === safeSelected ? 'selected' : ''}`}
                onMouseEnter={() => setSelected(index)}
                onClick={() => pick(path)}
              >
                <span className="palette-path">{dir}</span>
                <span className="palette-name">{name}</span>
              </div>
            );
          })}
          {!error && results.length === 0 && (
            <div className="palette-empty">{files ? 'No matching files.' : 'Loading…'}</div>
          )}
        </div>
        <div className="palette-foot">↑↓ select · Enter open · Esc close</div>
      </div>
    </div>
  );
}
