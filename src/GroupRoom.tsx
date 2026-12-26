import { useEffect, useRef, useState } from 'react';
import type { Bot, Group, GroupMessage } from './api';

interface GroupRoomProps {
  group: Group;
  bots: Bot[];
  threadId: string | null;
  messages: GroupMessage[];
  notice: string | null;
  busy: boolean;
  onSelectThread: (id: string | null) => void;
  onCreateThread: (title: string) => void;
  onRemoveThread: (id: string) => void;
  onSend: (text: string) => void;
  onReply: (author: string, authorName: string, text: string) => void;
  onClose: () => void;
}

function formatTime(at: number): string {
  const d = new Date(at);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function GroupRoom({
  group,
  bots,
  threadId,
  messages,
  notice,
  busy,
  onSelectThread,
  onCreateThread,
  onRemoveThread,
  onSend,
  onReply,
  onClose,
}: GroupRoomProps) {
  const [input, setInput] = useState('');
  const [replyKey, setReplyKey] = useState('');
  const [replyText, setReplyText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const localMembers = group.members
    .map((id) => bots.find((b) => b.id === id))
    .filter((b): b is Bot => Boolean(b));
  const remoteMembers = group.remote_members ?? [];
  const thread = threadId ? group.threads.find((t) => t.id === threadId) ?? null : null;
  const shown = messages.filter((m) => (m.thread_id ?? null) === threadId);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown.length, threadId]);

  useEffect(() => {
    setReplyKey('');
  }, [threadId]);

  function send() {
    const text = input.trim();
    if (!text || busy) return;
    onSend(text);
    setInput('');
  }

  function postReply() {
    const text = replyText.trim();
    if (!replyKey || !text) return;
    if (replyKey.startsWith('bot:')) {
      const bot = localMembers.find((b) => `bot:${b.id}` === replyKey);
      if (!bot) return;
      onReply(bot.id, bot.name, text);
    } else if (replyKey.startsWith('remote:')) {
      const remote = remoteMembers.find((r) => `remote:${r.id}` === replyKey);
      if (!remote) return;
      onReply(`remote:${remote.id}`, remote.name, text);
    }
    setReplyText('');
  }

  const memberNames = [
    ...localMembers.map((b) => b.name),
    ...remoteMembers.map((r) => `${r.name} (${r.computer})`),
  ].join(', ');

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()} style={{ width: 'min(680px, 94vw)', maxHeight: '84vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: 14, fontSize: 14, fontWeight: 600, borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span>{group.name}</span>
            <span style={{ fontSize: 11, color: 'var(--text-dim)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {memberNames} · {group.reply_mode === 'mentions' ? '@mention to reply' : 'all reply'}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
          <button className={`room-tab ${threadId === null ? 'active' : ''}`} onClick={() => onSelectThread(null)}>
            Main room
          </button>
          {group.threads.map((t) => (
            <span key={t.id} style={{ display: 'inline-flex', alignItems: 'center' }}>
              <button
                className={`room-tab ${threadId === t.id ? 'active' : ''}`}
                onClick={() => onSelectThread(t.id)}
              >
                {t.title}
              </button>
              <button className="icon" title="Delete thread" onClick={() => onRemoveThread(t.id)}>
                ×
              </button>
            </span>
          ))}
          <button
            className="room-tab"
            title="New thread"
            onClick={() => {
              const title = window.prompt('Thread name:', '');
              if (title !== null) onCreateThread(title);
            }}
          >
            +
          </button>
        </div>
        <div ref={listRef} style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {shown.length === 0 && (
            <div className="palette-empty">
              {thread ? `No messages in "${thread.title}" yet.` : 'No messages yet. Post a message below to start the room.'}
            </div>
          )}
          {shown.map((m) => {
            const owner = m.author === 'owner';
            const system = m.author === 'system';
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: owner ? 'flex-end' : 'flex-start',
                  background: owner ? 'var(--btn-primary-bg)' : 'var(--panel)',
                  color: owner ? 'var(--btn-primary-fg)' : system ? 'var(--text-dim)' : 'var(--text)',
                  padding: '8px 12px',
                  borderRadius: 8,
                  maxWidth: '80%',
                  whiteSpace: 'pre-wrap',
                  fontSize: system ? 12 : 13,
                  fontStyle: system ? 'italic' : 'normal',
                }}
              >
                {!owner && !system && (
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-dim)', marginBottom: 2 }}>
                    {m.author_name || m.author}
                  </div>
                )}
                {m.text}
                <div style={{ fontSize: 10, opacity: 0.6, marginTop: 4, textAlign: 'right' }}>
                  {formatTime(m.at)}
                </div>
              </div>
            );
          })}
        </div>
        {notice && (
          <div style={{ padding: '6px 12px', fontSize: 11, color: 'var(--text-dim)', borderTop: '1px solid var(--border)' }}>
            {notice}
          </div>
        )}
        <div style={{ padding: 12, borderTop: '1px solid var(--border)', display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <textarea
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={busy ? 'Waiting for replies…' : 'Post to the room… (Enter to send, Shift+Enter for newline)'}
            rows={2}
            style={{ flex: 1, resize: 'none' }}
          />
          <button className="primary" disabled={busy || !input.trim()} onClick={send}>
            Send
          </button>
        </div>
        {(localMembers.length > 0 || remoteMembers.length > 0) && (
          <div style={{ padding: '6px 12px 10px', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <select value={replyKey} onChange={(e) => setReplyKey(e.target.value)}>
              <option value="">Reply as…</option>
              {localMembers.map((b) => (
                <option key={b.id} value={`bot:${b.id}`}>
                  {b.name}
                </option>
              ))}
              {remoteMembers.map((r) => (
                <option key={r.id} value={`remote:${r.id}`}>
                  {r.name} ({r.computer})
                </option>
              ))}
            </select>
            <input
              placeholder="Bot reply text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              style={{ flex: 1, minWidth: 120 }}
            />
            <button onClick={postReply} disabled={!replyKey || !replyText.trim()}>
              Post reply
            </button>
          </div>
        )}
        <div className="palette-foot">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
