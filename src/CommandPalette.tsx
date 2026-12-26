import { useEffect, useMemo, useRef, useState } from 'react';
import type { Command } from './commands';
import { filterCommands } from './commands';

interface CommandPaletteProps {
  commands: Command[];
  onClose: () => void;
}

export function CommandPalette({ commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const results = useMemo(() => filterCommands(commands, query), [commands, query]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${selected}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  function run(command: Command) {
    onClose();
    command.run();
  }

  const safeSelected = results.length === 0 ? 0 : Math.min(selected, results.length - 1);

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="palette-input"
          placeholder="Type a command…"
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
              if (hit) run(hit);
            }
          }}
        />
        <div className="palette-list" ref={listRef}>
          {results.map((command, index) => (
            <div
              key={command.id}
              data-index={index}
              className={`palette-item ${index === safeSelected ? 'selected' : ''}`}
              onMouseEnter={() => setSelected(index)}
              onClick={() => run(command)}
            >
              <span className="palette-name">{command.title}</span>
              {command.hint && <span className="palette-hint">{command.hint}</span>}
            </div>
          ))}
          {results.length === 0 && (
            <div className="palette-empty">
              {commands.length === 0 ? 'Open a worktree first.' : 'No matching commands.'}
            </div>
          )}
        </div>
        <div className="palette-foot">↑↓ select · Enter run · Esc close</div>
      </div>
    </div>
  );
}
