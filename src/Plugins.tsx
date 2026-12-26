import { useEffect, useState } from 'react';
import { deletePlugin, listPlugins, savePlugin } from './api';
import type { Plugin } from './api';

interface PluginsProps {
  onChange: (plugins: Plugin[]) => void;
}

const EMPTY = {
  id: '',
  name: '',
  description: '',
  kind: 'command',
  target: '',
  keywords: '',
  created_at: 0,
};

export function Plugins({ onChange }: PluginsProps) {
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [draft, setDraft] = useState<Plugin>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  function apply(next: Plugin[]) {
    setPlugins(next);
    onChange(next);
  }

  useEffect(() => {
    listPlugins()
      .then(apply)
      .catch((e) => setError(String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    try {
      apply(await savePlugin(draft));
      setDraft(EMPTY);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }

  async function remove(id: string) {
    try {
      apply(await deletePlugin(id));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div className="plugins">
      {plugins.map((plugin) => (
        <div className="plugin-row" key={plugin.id}>
          <button
            className="plugin-name"
            title="Edit this plugin"
            onClick={() => setDraft(plugin)}
          >
            <span className={`issue-source ${plugin.kind === 'url' ? 'linear' : 'github'}`}>
              {plugin.kind === 'url' ? 'URL' : 'CMD'}
            </span>
            <span className="plugin-title">{plugin.name}</span>
            <span className="plugin-target">{plugin.target}</span>
          </button>
          <button className="icon" title="Delete" onClick={() => void remove(plugin.id)}>
            ×
          </button>
        </div>
      ))}
      {plugins.length === 0 && <div className="hint">No plugins yet. Add one below.</div>}
      <div className="plugin-form">
        <input
          placeholder="Name"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
        <select
          value={draft.kind}
          onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
        >
          <option value="command">command</option>
          <option value="url">url</option>
        </select>
        <input
          placeholder={draft.kind === 'url' ? 'https://…' : 'shell command, for example pnpm test'}
          value={draft.target}
          spellCheck={false}
          onChange={(e) => setDraft({ ...draft, target: e.target.value })}
        />
        <input
          placeholder="Description (optional)"
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
        <input
          placeholder="Palette keywords (optional)"
          value={draft.keywords}
          onChange={(e) => setDraft({ ...draft, keywords: e.target.value })}
        />
        <div className="plugin-actions">
          {draft.id && (
            <button onClick={() => setDraft(EMPTY)}>Cancel</button>
          )}
          <button className="primary" onClick={() => void save()}>
            {draft.id ? 'Update plugin' : 'Add plugin'}
          </button>
        </div>
        {error && <div className="issues-errors">{error}</div>}
        <div className="hint">
          A command plugin opens a terminal tab. A url plugin opens a browser pane. Both show in
          the command palette when a workspace is open.
        </div>
      </div>
    </div>
  );
}
