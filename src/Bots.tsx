import { useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { BotAvatar } from './BotAvatar';
import type { Bot, BotLooks, BotTemplateInfo } from './api';

interface BotsProps {
  bots: Bot[];
  templates: BotTemplateInfo[];
  looks: BotLooks | null;
  itemCounts: Record<string, number>;
  workspacePath: string | null;
  activeBotId: string | null;
  onAdd: (name: string, agent: string, templateId: string | null) => void;
  onUpdate: (
    id: string,
    name: string,
    agent: string,
    avatar: string,
    outfit: string,
    project: string,
  ) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onRemove: (id: string) => void;
  onOpen: (bot: Bot) => void;
}

const AGENTS = [
  { id: 'claude', label: 'Claude' },
  { id: 'codex', label: 'Codex' },
];

function scheduleText(minutes: number): string {
  if (minutes % 1440 === 0) return `every ${minutes / 1440} day${minutes === 1440 ? '' : 's'}`;
  if (minutes % 60 === 0) return `every ${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
  return `every ${minutes} min`;
}

export function Bots({
  bots,
  templates,
  looks,
  itemCounts,
  workspacePath,
  activeBotId,
  onAdd,
  onUpdate,
  onToggle,
  onRemove,
  onOpen,
}: BotsProps) {
  const [mode, setMode] = useState<'list' | 'add' | 'edit'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [agent, setAgent] = useState('claude');
  const [templateId, setTemplateId] = useState('');
  const [avatar, setAvatar] = useState('');
  const [outfit, setOutfit] = useState('');
  const [project, setProject] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const chosen = templates.find((t) => t.id === templateId);

  function resetForm() {
    setMode('list');
    setEditingId(null);
    setName('');
    setAgent('claude');
    setTemplateId('');
    setAvatar('');
    setOutfit('');
    setProject('');
  }

  async function chooseProject() {
    try {
      const dir = await open({ directory: true, multiple: false, title: 'Pick a project folder' });
      if (typeof dir === 'string') setProject(dir);
    } catch {
      // dialog closed
    }
  }

  function startAdd() {
    resetForm();
    setMode('add');
  }

  function startEdit(bot: Bot) {
    setMode('edit');
    setEditingId(bot.id);
    setName(bot.name);
    setAgent(bot.agent || 'claude');
    setAvatar(bot.avatar ?? '');
    setOutfit(bot.outfit ?? '');
    setProject(bot.project ?? '');
    setConfirmId(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (mode === 'edit' && editingId) {
      onUpdate(editingId, name, agent, avatar, outfit, project);
    } else {
      onAdd(name, agent, templateId || null);
    }
    resetForm();
  }

  return (
    <div className="bots">
      {bots.length === 0 && mode === 'list' && <p className="hint">No bots yet. Add a bot to start.</p>}
      {bots.map((bot) => (
        <div key={bot.id}>
          <div className={`bot-row ${activeBotId === bot.id ? 'active' : ''}`}>
            <button
              className={`bot-toggle ${bot.enabled ? 'on' : ''}`}
              title={bot.enabled ? 'Pause bot' : 'Start bot'}
              onClick={() => onToggle(bot.id, !bot.enabled)}
            >
              {bot.enabled ? '●' : '○'}
            </button>
            <button className="bot-name" title={bot.project || bot.home} onClick={() => onOpen(bot)}>
              <span className="bot-name-main">
                <BotAvatar
                  name={bot.name}
                  avatar={bot.avatar ?? ''}
                  outfit={bot.outfit ?? ''}
                  looks={looks}
                  size={22}
                />
                <span className="bot-name-text">{bot.name}</span>
                {(itemCounts[bot.id] ?? 0) > 0 && (
                  <span className="bot-need-badge" title="Needs you">
                    {itemCounts[bot.id]}
                  </span>
                )}
              </span>
              <span className="bot-meta">{bot.agent}</span>
            </button>
            <button className="icon" title="Edit bot" onClick={() => startEdit(bot)}>
              ✎
            </button>
            <button className="icon" title="Delete bot" onClick={() => setConfirmId(bot.id)}>
              ×
            </button>
          </div>
          {confirmId === bot.id && (
            <div className="tree-confirm">
              Delete this bot and its home folder?
              <button
                className="danger"
                onClick={() => {
                  onRemove(bot.id);
                  setConfirmId(null);
                }}
              >
                Delete
              </button>
              <button onClick={() => setConfirmId(null)}>Cancel</button>
            </div>
          )}
        </div>
      ))}
      {mode !== 'list' ? (
        <form className="create" onSubmit={submit}>
          <input autoFocus placeholder="bot name" value={name} onChange={(e) => setName(e.target.value)} />
          {mode === 'add' && (
            <>
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">Blank bot</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              {chosen && (
                <div className="hint">
                  {chosen.line}
                  {chosen.every_minutes
                    ? ` Starts a paused automation ${scheduleText(chosen.every_minutes)}.`
                    : ''}
                </div>
              )}
            </>
          )}
          <select value={agent} onChange={(e) => setAgent(e.target.value)}>
            {AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          {mode === 'edit' && (
            <div className="project-field">
              <input
                placeholder="project folder (optional)"
                value={project}
                onChange={(e) => setProject(e.target.value)}
              />
              <div className="row">
                {workspacePath && (
                  <button type="button" className="ghost" onClick={() => setProject(workspacePath)}>
                    Use workspace
                  </button>
                )}
                <button type="button" className="ghost" onClick={() => { void chooseProject(); }}>
                  Choose…
                </button>
              </div>
            </div>
          )}
          {mode === 'edit' && looks && (
            <div className="look-picker">
              <div className="look-label">Avatar</div>
              <div className="look-grid">
                <button
                  type="button"
                  className={`look-tile ${avatar === '' ? 'active' : ''}`}
                  title="First letter"
                  onClick={() => setAvatar('')}
                >
                  {name.trim()[0]?.toUpperCase() ?? '?'}
                </button>
                {looks.avatars.map((a) => (
                  <button
                    type="button"
                    key={a}
                    className={`look-tile ${avatar === a ? 'active' : ''}`}
                    title={a}
                    onClick={() => setAvatar(a)}
                  >
                    {a}
                  </button>
                ))}
              </div>
              <div className="look-label">Outfit</div>
              <div className="look-grid">
                <button
                  type="button"
                  className={`look-tile ${outfit === '' ? 'active' : ''}`}
                  title="No outfit"
                  onClick={() => setOutfit('')}
                >
                  ∅
                </button>
                {looks.outfits.map((o) => (
                  <button
                    type="button"
                    key={o.id}
                    className={`look-tile ${outfit === o.id ? 'active' : ''}`}
                    title={o.label}
                    onClick={() => setOutfit(o.id)}
                  >
                    {o.badge}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="row">
            <button type="submit" className="primary" disabled={!name.trim()}>
              {mode === 'edit' ? 'Save' : 'Add'}
            </button>
            <button type="button" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button className="ghost" onClick={startAdd}>
          + New bot
        </button>
      )}
    </div>
  );
}
