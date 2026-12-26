import { useEffect, useState } from 'react';
import { loadBotChats } from './api';
import type { Automation, Bot, BotChat } from './api';

interface AutomationsProps {
  automations: Automation[];
  bots: Bot[];
  onAdd: (name: string, botId: string, prompt: string, everyMinutes: number, chatId: string | null) => void;
  onUpdate: (id: string, name: string, botId: string, prompt: string, everyMinutes: number, chatId: string | null) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onRemove: (id: string) => void;
  onRunNow: (id: string) => Promise<void>;
}

function formatWhen(at: number): string {
  const d = new Date(at);
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function Automations({ automations, bots, onAdd, onUpdate, onToggle, onRemove, onRunNow }: AutomationsProps) {
  const [mode, setMode] = useState<'list' | 'add' | 'edit'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [botId, setBotId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [every, setEvery] = useState('60');
  const [chatId, setChatId] = useState('');
  const [chats, setChats] = useState<BotChat[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  const minutes = parseInt(every, 10);
  const valid = !!botId && prompt.trim().length > 0 && Number.isFinite(minutes) && minutes >= 1;

  useEffect(() => {
    if (mode === 'list' || !botId) {
      setChats([]);
      return;
    }
    let cancelled = false;
    loadBotChats(botId)
      .then((res) => {
        if (!cancelled) setChats(res.chats);
      })
      .catch(() => {
        if (!cancelled) setChats([]);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, botId]);

  function resetForm() {
    setMode('list');
    setEditingId(null);
    setName('');
    setBotId('');
    setPrompt('');
    setEvery('60');
    setChatId('');
  }

  function startAdd() {
    resetForm();
    setBotId(bots.find((b) => b.enabled)?.id ?? bots[0]?.id ?? '');
    setMode('add');
  }

  function startEdit(auto: Automation) {
    setMode('edit');
    setEditingId(auto.id);
    setName(auto.name);
    setBotId(auto.bot_id);
    setPrompt(auto.prompt);
    setEvery(String(auto.every_minutes));
    setChatId(auto.chat_id ?? '');
    setConfirmId(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const chat = chatId || null;
    if (mode === 'edit' && editingId) onUpdate(editingId, name, botId, prompt, minutes, chat);
    else onAdd(name, botId, prompt, minutes, chat);
    resetForm();
  }

  async function runNow(id: string) {
    setRunningId(id);
    try {
      await onRunNow(id);
    } finally {
      setRunningId(null);
    }
  }

  return (
    <div className="bots">
      {automations.length === 0 && mode === 'list' && (
        <p className="hint">
          {bots.length === 0 ? 'Add a bot first, then schedule it.' : 'No automations yet.'}
        </p>
      )}
      {automations.map((auto) => {
        const bot = bots.find((b) => b.id === auto.bot_id);
        const label = `Every ${auto.every_minutes} min · ${bot?.name ?? 'missing bot'}`;
        return (
          <div key={auto.id}>
            <div className="bot-row">
              <button
                className={`bot-toggle ${auto.enabled ? 'on' : ''}`}
                title={auto.enabled ? 'Pause automation' : 'Start automation'}
                onClick={() => onToggle(auto.id, !auto.enabled)}
              >
                {auto.enabled ? '●' : '○'}
              </button>
              <button className="bot-name" title={auto.prompt} onClick={() => startEdit(auto)}>
                <span>{auto.name}</span>
                <span className="bot-meta">{label}</span>
              </button>
              <button
                className="icon"
                title="Run now"
                disabled={runningId === auto.id}
                onClick={() => {
                  void runNow(auto.id);
                }}
              >
                {runningId === auto.id ? '…' : '▶'}
              </button>
              <button className="icon" title="Edit automation" onClick={() => startEdit(auto)}>
                ✎
              </button>
              <button className="icon" title="Delete automation" onClick={() => setConfirmId(auto.id)}>
                ×
              </button>
            </div>
            {auto.last_run_at && (
              <div className={`auto-last ${auto.last_ok ? '' : 'failed'}`} title={auto.runs[0]?.text}>
                {auto.last_ok ? 'OK' : 'Failed'} · {formatWhen(auto.last_run_at)}
              </div>
            )}
            {confirmId === auto.id && (
              <div className="tree-confirm">
                Delete this automation?
                <button
                  className="danger"
                  onClick={() => {
                    onRemove(auto.id);
                    setConfirmId(null);
                  }}
                >
                  Delete
                </button>
                <button onClick={() => setConfirmId(null)}>Cancel</button>
              </div>
            )}
          </div>
        );
      })}
      {mode !== 'list' ? (
        <form className="create" onSubmit={submit}>
          <input autoFocus placeholder="automation name" value={name} onChange={(e) => setName(e.target.value)} />
          <select
            value={botId}
            onChange={(e) => {
              setBotId(e.target.value);
              setChatId('');
            }}
          >
            {bots.length === 0 && <option value="">No bots</option>}
            {bots.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {b.enabled ? '' : ' (paused)'}
              </option>
            ))}
          </select>
          <textarea
            placeholder="What should the bot do?"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <label className="auto-field">
            Every
            <input type="number" min={1} max={10080} value={every} onChange={(e) => setEvery(e.target.value)} />
            minutes
          </label>
          <select value={chatId} onChange={(e) => setChatId(e.target.value)}>
            <option value="">Post to Home chat</option>
            {chats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <div className="row">
            <button type="submit" className="primary" disabled={!valid}>
              {mode === 'edit' ? 'Save' : 'Add'}
            </button>
            <button type="button" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      ) : bots.length > 0 ? (
        <button className="ghost" onClick={startAdd}>
          + New automation
        </button>
      ) : null}
    </div>
  );
}
