import { useEffect, useRef, useState } from 'react';
import { searchChats } from './api';
import type { ChatHit } from './api';

interface SessionSearchProps {
  onOpenBot: (botId: string, chatId: string) => void;
  onOpenGroup: (groupId: string, threadId: string) => void;
  onClose: () => void;
}

function timeLabel(at: number): string {
  if (!at) return '';
  const date = new Date(at);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function SessionSearch({ onOpenBot, onOpenGroup, onClose }: SessionSearchProps) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<ChatHit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setHits([]);
      setError(null);
      setSearching(false);
      return;
    }
    const id = ++requestRef.current;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchChats(text)
        .then((found) => {
          if (requestRef.current !== id) return;
          setHits(found);
          setError(null);
        })
        .catch((e) => {
          if (requestRef.current !== id) return;
          setHits([]);
          setError(String(e));
        })
        .finally(() => {
          if (requestRef.current === id) setSearching(false);
        });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  function open(hit: ChatHit) {
    if (hit.kind === 'group') onOpenGroup(hit.owner_id, hit.chat_id);
    else onOpenBot(hit.owner_id, hit.chat_id);
    onClose();
  }

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="palette-input"
          placeholder="Search all bot chats and rooms…"
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hits.length > 0) open(hits[0]);
          }}
        />
        <div className="palette-list session-hits">
          {searching && <div className="palette-hint">Searching…</div>}
          {!searching && error && <div className="issues-errors">{error}</div>}
          {!searching && !error && query.trim().length >= 2 && hits.length === 0 && (
            <div className="palette-hint">No matches in saved chats.</div>
          )}
          {hits.map((hit, index) => (
            <button
              key={`${hit.kind}-${hit.owner_id}-${hit.chat_id}-${index}`}
              className="palette-item session-hit"
              onClick={() => open(hit)}
            >
              <span className="session-hit-head">
                <span className={`issue-source ${hit.kind === 'bot' ? 'github' : 'linear'}`}>
                  {hit.kind === 'bot' ? 'BOT' : 'ROOM'}
                </span>
                <span className="session-hit-owner">{hit.owner_name}</span>
                {hit.chat_title && <span className="session-hit-chat">{hit.chat_title}</span>}
                <span className="session-hit-role">{hit.role}</span>
                <span className="session-hit-time">{timeLabel(hit.at)}</span>
              </span>
              <span className="session-hit-text">{hit.snippet}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
