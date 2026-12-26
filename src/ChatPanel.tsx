import { useEffect, useRef, useState } from 'react';
import { BotAvatar } from './BotAvatar';
import type { BotChat, BotItem, BotLooks, BotSkills, MemoryFact } from './api';

interface ChatMessage {
  role: string;
  text: string;
  at: number;
}

interface ChatPanelProps {
  onSend?: (text: string) => void;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  avatar?: string;
  outfit?: string;
  looks?: BotLooks | null;
  storageId?: string;
  disabled?: boolean;
  disabledReason?: string;
  soul?: string;
  memoryFacts?: MemoryFact[];
  onSaveSoul?: (text: string) => void;
  onAddMemoryFact?: (text: string, date: string) => void;
  onForgetMemoryFact?: (text: string) => void;
  items?: BotItem[];
  onAddItem?: (title: string, body: string) => void;
  onSetItemStatus?: (id: string, status: string) => void;
  skills?: BotSkills;
  onSetSkill?: (id: string, enabled: boolean) => void;
  chats?: BotChat[];
  activeChatId?: string | null;
  messages?: ChatMessage[];
  busy?: boolean;
  onSelectChat?: (id: string) => void;
  onNewChat?: () => void;
  onRenameChat?: (id: string, title: string) => void;
  onDeleteChat?: (id: string) => void;
}

const STORAGE_KEY = 'whale-chat-history';
const MAX_INPUT = 4000;

function storageKey(id?: string): string {
  return id ? `${STORAGE_KEY}-${id}` : STORAGE_KEY;
}

function loadHistory(key: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as ChatMessage[];
  } catch {
    return [];
  }
}

function saveHistory(key: string, messages: ChatMessage[]) {
  try {
    localStorage.setItem(key, JSON.stringify(messages.slice(-100)));
  } catch {
    // ignore
  }
}

function formatTime(at: number): string {
  const d = new Date(at);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function ChatPanel({
  onSend,
  onClose,
  title,
  subtitle,
  avatar,
  outfit,
  looks,
  storageId,
  disabled,
  disabledReason,
  soul,
  memoryFacts,
  onSaveSoul,
  onAddMemoryFact,
  onForgetMemoryFact,
  items,
  onAddItem,
  onSetItemStatus,
  skills,
  onSetSkill,
  chats,
  activeChatId,
  messages,
  busy,
  onSelectChat,
  onNewChat,
  onRenameChat,
  onDeleteChat,
}: ChatPanelProps) {
  const botMode = chats !== undefined;
  const key = storageKey(storageId);
  const [localMessages, setLocalMessages] = useState<ChatMessage[]>(() => loadHistory(key));
  const [localBusy, setLocalBusy] = useState(false);
  const [input, setInput] = useState('');
  const [editing, setEditing] = useState<'soul' | 'memory' | 'items' | 'skills' | null>(null);
  const [draft, setDraft] = useState('');
  const [newFact, setNewFact] = useState('');
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemBody, setNewItemBody] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const shownMessages = botMode ? (messages ?? []) : localMessages;
  const isBusy = botMode ? Boolean(busy) : localBusy;
  const openItems = (items ?? []).filter((i) => i.status === 'open');
  const closedItems = (items ?? []).filter((i) => i.status !== 'open');

  useEffect(() => {
    if (botMode) return;
    saveHistory(key, localMessages);
  }, [botMode, key, localMessages]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shownMessages.length, editing, isBusy, activeChatId]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function openEditor(kind: 'soul' | 'memory' | 'items' | 'skills') {
    setEditing(kind);
    if (kind === 'soul') setDraft(soul ?? '');
    else if (kind === 'memory') setNewFact('');
    else {
      setNewItemTitle('');
      setNewItemBody('');
    }
  }

  function addItem() {
    const title = newItemTitle.trim();
    if (!title || !onAddItem) return;
    onAddItem(title, newItemBody.trim());
    setNewItemTitle('');
    setNewItemBody('');
  }

  function saveSoul() {
    if (onSaveSoul) onSaveSoul(draft);
    setEditing(null);
  }

  function addFact() {
    const text = newFact.trim();
    if (!text || !onAddMemoryFact) return;
    onAddMemoryFact(text, todayLocal());
    setNewFact('');
  }

  function send() {
    const text = input.trim();
    if (!text || isBusy || disabled) return;
    setInput('');
    if (botMode) {
      onSend?.(text);
      return;
    }
    const userMsg: ChatMessage = { role: 'user', text, at: Date.now() };
    setLocalMessages((m) => [...m, userMsg]);
    setLocalBusy(true);
    try {
      if (onSend) onSend(text);
      // Simulate a brief processing delay before showing the confirmation
      window.setTimeout(() => {
        const assistantMsg: ChatMessage = {
          role: 'assistant',
          text: 'Sent to agent terminal. See the terminal tab for output.',
          at: Date.now(),
        };
        setLocalMessages((m) => [...m, assistantMsg]);
        setLocalBusy(false);
      }, 250);
    } catch {
      setLocalBusy(false);
    }
  }

  function clear() {
    setLocalMessages([]);
    localStorage.removeItem(key);
  }

  const remaining = MAX_INPUT - input.length;

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()} style={{ width: 'min(640px, 92vw)', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: 14, fontSize: 14, fontWeight: 600, borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {title && avatar !== undefined && (
              <BotAvatar name={title} avatar={avatar} outfit={outfit ?? ''} looks={looks ?? null} size={30} />
            )}
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span>{title ?? 'Agent chat'}</span>
              {subtitle && (
                <span style={{ fontSize: 11, color: 'var(--text-dim)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {subtitle}
                </span>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {onSaveSoul && (
              <button className="ghost" style={{ fontSize: 12 }} onClick={() => openEditor('soul')}>
                SOUL
              </button>
            )}
            {memoryFacts !== undefined && (
              <button className="ghost" style={{ fontSize: 12 }} onClick={() => openEditor('memory')}>
                Memory
              </button>
            )}
            {items !== undefined && (
              <button className="ghost" style={{ fontSize: 12 }} onClick={() => openEditor('items')}>
                Needs you{openItems.length > 0 ? ` (${openItems.length})` : ''}
              </button>
            )}
            {skills !== undefined && (
              <button className="ghost" style={{ fontSize: 12 }} onClick={() => openEditor('skills')}>
                Skills{skills.enabled.length > 0 ? ` (${skills.enabled.length})` : ''}
              </button>
            )}
            {!botMode && (
              <button className="icon" title="Clear history" onClick={clear}>
                ×
              </button>
            )}
          </div>
        </div>
        {botMode && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
            {(chats ?? []).map((c) => (
              <span key={c.id} style={{ display: 'inline-flex', alignItems: 'center' }}>
                <button
                  className={`room-tab ${activeChatId === c.id ? 'active' : ''}`}
                  onClick={() => onSelectChat?.(c.id)}
                >
                  {c.title}
                </button>
                {activeChatId === c.id && (
                  <>
                    <button
                      className="icon"
                      title="Rename chat"
                      onClick={() => {
                        const next = window.prompt('Chat name:', c.title);
                        if (next !== null && next.trim()) onRenameChat?.(c.id, next.trim());
                      }}
                    >
                      ✎
                    </button>
                    <button
                      className="icon"
                      title={(chats ?? []).length <= 1 ? 'Cannot delete the last chat' : 'Delete chat'}
                      disabled={(chats ?? []).length <= 1}
                      onClick={() => {
                        if (window.confirm(`Delete chat "${c.title}"?`)) onDeleteChat?.(c.id);
                      }}
                    >
                      ×
                    </button>
                  </>
                )}
              </span>
            ))}
            <button className="room-tab" title="New chat" onClick={() => onNewChat?.()}>
              +
            </button>
          </div>
        )}
        {editing === 'skills' ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, padding: 12, minHeight: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              Skills — notes this bot reads from its skills folder
            </div>
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 80 }}>
              {(skills?.catalog ?? []).map((skill) => {
                const on = skills?.enabled.includes(skill.id) ?? false;
                return (
                  <div key={skill.id} className="need-item">
                    <div className="need-item-main">
                      <div className="need-item-title">{skill.name}</div>
                      <div className="need-item-body">{skill.line}</div>
                    </div>
                    <button
                      className={on ? 'ghost' : 'primary'}
                      style={{ fontSize: 11 }}
                      onClick={() => onSetSkill?.(skill.id, !on)}
                    >
                      {on ? 'Remove' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={() => setEditing(null)}>Close</button>
            </div>
          </div>
        ) : editing === 'items' ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, padding: 12, minHeight: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              Needs you — items this bot raised for you to decide or act on
            </div>
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 80 }}>
              {openItems.length === 0 && <div className="palette-empty">Nothing needs you.</div>}
              {openItems.map((item) => (
                <div key={item.id} className="need-item">
                  <div className="need-item-main">
                    <div className="need-item-title">{item.title}</div>
                    {item.body && <div className="need-item-body">{item.body}</div>}
                  </div>
                  <button
                    className="ghost"
                    style={{ fontSize: 11 }}
                    title="Mark done"
                    onClick={() => onSetItemStatus?.(item.id, 'done')}
                  >
                    Done
                  </button>
                  <button className="icon" title="Dismiss" onClick={() => onSetItemStatus?.(item.id, 'dismissed')}>
                    ×
                  </button>
                </div>
              ))}
              {closedItems.length > 0 && (
                <>
                  <div className="need-item-sep">Done and dismissed</div>
                  {closedItems.map((item) => (
                    <div key={item.id} className="need-item closed">
                      <div className="need-item-main">
                        <div className="need-item-title">{item.title}</div>
                        <div className="need-item-body">{item.status === 'done' ? 'Done' : 'Dismissed'}</div>
                      </div>
                      <button
                        className="ghost"
                        style={{ fontSize: 11 }}
                        title="Reopen"
                        onClick={() => onSetItemStatus?.(item.id, 'open')}
                      >
                        Reopen
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
            <div className="need-add">
              <input
                value={newItemTitle}
                onChange={(e) => setNewItemTitle(e.target.value)}
                placeholder="What needs you? (title)"
                style={{
                  font: 'inherit',
                  color: 'var(--text)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  padding: '6px 8px',
                  outline: 'none',
                }}
              />
              <textarea
                value={newItemBody}
                onChange={(e) => setNewItemBody(e.target.value)}
                placeholder="Details (optional)"
                rows={2}
                style={{
                  font: 'inherit',
                  color: 'var(--text)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  padding: '6px 8px',
                  outline: 'none',
                  resize: 'vertical',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                <button className="primary" disabled={!newItemTitle.trim()} onClick={addItem}>
                  Add item
                </button>
                <button onClick={() => setEditing(null)}>Close</button>
              </div>
            </div>
          </div>
        ) : editing === 'memory' ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, padding: 12, minHeight: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              MEMORY.md — what this bot remembers
            </div>
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 80 }}>
              {(memoryFacts ?? []).length === 0 && (
                <div className="palette-empty">No facts yet. Add one below.</div>
              )}
              {(memoryFacts ?? []).map((f, i) => (
                <div
                  key={`${f.line}-${i}`}
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 6,
                    padding: '4px 6px',
                    background: 'var(--panel)',
                    borderRadius: 6,
                  }}
                >
                  {f.date && (
                    <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'monospace' }}>
                      {f.date}
                    </span>
                  )}
                  <span style={{ flex: 1, fontSize: 12, whiteSpace: 'pre-wrap' }}>
                    {f.text}
                    {f.source && <span style={{ color: 'var(--text-dim)' }}> · from: {f.source}</span>}
                  </span>
                  <button className="icon" title="Forget fact" onClick={() => onForgetMemoryFact?.(f.text)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={newFact}
                onChange={(e) => setNewFact(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addFact();
                  }
                }}
                placeholder="Add a fact…"
                style={{
                  flex: 1,
                  font: 'inherit',
                  color: 'var(--text)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  padding: '6px 8px',
                  outline: 'none',
                }}
              />
              <button className="primary" disabled={!newFact.trim()} onClick={addFact}>
                Add
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={() => setEditing(null)}>Close</button>
            </div>
          </div>
        ) : editing === 'soul' ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, padding: 12, minHeight: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              SOUL.md — who this bot is and how it works
            </div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Describe this bot…"
              style={{
                flex: 1,
                minHeight: 140,
                resize: 'none',
                font: 'inherit',
                color: 'var(--text)',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                padding: 8,
                outline: 'none',
              }}
            />
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
              <button onClick={() => setEditing(null)}>Cancel</button>
              <button className="primary" onClick={saveSoul}>
                Save
              </button>
            </div>
          </div>
        ) : (
          <div ref={listRef} style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {shownMessages.length === 0 && !isBusy && (
              <div className="palette-empty">No messages yet. Type a prompt below.</div>
            )}
            {shownMessages.map((m, i) => {
              const owner = m.role === 'user';
              const system = m.role === 'system';
              return (
                <div
                  key={i}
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
                  {m.text}
                  <div style={{ fontSize: 10, opacity: 0.6, marginTop: 4, textAlign: 'right' }}>
                    {formatTime(m.at)}
                  </div>
                </div>
              );
            })}
            {isBusy && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  background: 'var(--panel)',
                  color: 'var(--text)',
                  padding: '8px 12px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontStyle: 'italic',
                  opacity: 0.7,
                }}
              >
                Agent is working…
              </div>
            )}
          </div>
        )}
        {disabled && disabledReason && (
          <div style={{ padding: '6px 12px', fontSize: 11, color: 'var(--text-dim)', borderTop: '1px solid var(--border)' }}>
            {disabledReason}
          </div>
        )}
        <div style={{ padding: 12, borderTop: '1px solid var(--border)', display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <textarea
              ref={inputRef}
              value={input}
              disabled={disabled}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('application/x-whale-path') || e.dataTransfer.types.includes('text/plain')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const path = e.dataTransfer.getData('application/x-whale-path') || e.dataTransfer.getData('text/plain');
                if (!path) return;
                setInput((prev) => {
                  const next = prev ? `${prev} ${path}` : path;
                  return next.length <= MAX_INPUT ? next : prev;
                });
              }}
              onChange={(e) => {
                if (e.target.value.length <= MAX_INPUT) setInput(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={disabled ? 'Bot is paused' : isBusy ? 'Waiting for reply…' : 'Ask the agent… (Enter to send, Shift+Enter for newline)'}
              rows={2}
              style={{ flex: 1, resize: 'none' }}
            />
            <div style={{ fontSize: 10, color: remaining < 200 ? 'var(--warn, #e2b340)' : 'var(--text-dim)', textAlign: 'right' }}>
              {remaining} characters left
            </div>
          </div>
          <button className="primary" disabled={isBusy || disabled || !input.trim()} onClick={send}>
            Send
          </button>
        </div>
        <div className="palette-foot">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
