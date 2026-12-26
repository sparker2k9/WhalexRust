import { useEffect, useMemo, useRef, useState } from 'react';
import { SearchHit, searchContent } from './api';
import { joinPath } from './paths';

interface SearchPanelProps {
  worktree: string;
  focusSignal?: number;
  initialQuery?: string;
  onOpenHit: (path: string, line: number) => void;
}

export function SearchPanel({ worktree, focusSignal, initialQuery, onOpenHit }: SearchPanelProps) {
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ticket = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ticket.current++;
    setHits(null);
    setBusy(false);
    setError(null);
  }, [worktree]);

  useEffect(() => {
    if (focusSignal === undefined) return;
    inputRef.current?.focus();
  }, [focusSignal]);

  async function perform(text: string) {
    if (!text.trim()) {
      setHits(null);
      setError(null);
      return;
    }
    const id = ++ticket.current;
    setBusy(true);
    try {
      const found = await searchContent(worktree, text, caseSensitive, wholeWord);
      if (ticket.current !== id) return;
      setHits(found);
      setError(null);
    } catch (e) {
      if (ticket.current !== id) return;
      setError(String(e));
    } finally {
      if (ticket.current === id) setBusy(false);
    }
  }

  useEffect(() => {
    if (initialQuery === undefined) return;
    setQuery(initialQuery);
    if (initialQuery.trim()) void perform(initialQuery);
  }, [initialQuery]);

  function run(event: React.FormEvent) {
    event.preventDefault();
    void perform(query);
  }

  const groups = useMemo(() => {
    const map = new Map<string, SearchHit[]>();
    for (const hit of hits ?? []) {
      const list = map.get(hit.path);
      if (list) list.push(hit);
      else map.set(hit.path, [hit]);
    }
    return Array.from(map.entries());
  }, [hits]);

  return (
    <div className="search">
      <form className="search-bar" onSubmit={run}>
        <input
          ref={inputRef}
          placeholder="Search in files"
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          className={`icon case ${caseSensitive ? 'active' : ''}`}
          title="Match case"
          onClick={() => setCaseSensitive((value) => !value)}
        >
          Aa
        </button>
        <button
          type="button"
          className={`icon case ${wholeWord ? 'active' : ''}`}
          title="Match whole word"
          onClick={() => setWholeWord((value) => !value)}
        >
          W
        </button>
      </form>
      {error && (
        <div className="panel-error" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      {busy && <div className="panel-muted">Searching…</div>}
      {!busy && hits && hits.length === 0 && <div className="panel-muted">No matches.</div>}
      {!busy && hits && hits.length >= 300 && (
        <div className="panel-muted">Showing the first 300 matches.</div>
      )}
      {groups.map(([path, list]) => {
        const cut = path.lastIndexOf('/');
        const dir = cut >= 0 ? path.slice(0, cut) : '';
        const name = cut >= 0 ? path.slice(cut + 1) : path;
        return (
          <div key={path} className="search-group">
            <div className="search-file" title={path}>
              {name}
              {dir && <span className="search-dir">{dir}</span>}
            </div>
            {list.map((hit, index) => (
              <button
                key={`${hit.line}-${hit.column}-${index}`}
                className="search-hit"
                title={`${path}:${hit.line}`}
                onClick={() => onOpenHit(joinPath(worktree, hit.path), hit.line)}
              >
                <span className="search-line">{hit.line}</span>
                <span className="search-text">{hit.text.trim().slice(0, 200)}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
