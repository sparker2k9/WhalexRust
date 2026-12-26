import { useState } from 'react';
import type { Integrations, Plugin } from './api';
import { Plugins } from './Plugins';

interface SettingsProps {
  fontSize: number;
  termFontSize: number;
  onFontSize: (n: number) => void;
  onTermFontSize: (n: number) => void;
  notifyEnabled: boolean;
  onNotifyEnabled: (on: boolean) => void;
  integrations: Integrations;
  onSaveIntegrations: (githubToken: string, githubRepo: string, linearKey: string) => void;
  onPluginsChange: (plugins: Plugin[]) => void;
  onClose: () => void;
}

export function Settings({
  fontSize,
  termFontSize,
  onFontSize,
  onTermFontSize,
  notifyEnabled,
  onNotifyEnabled,
  integrations,
  onSaveIntegrations,
  onPluginsChange,
  onClose,
}: SettingsProps) {
  const [e, setE] = useState(fontSize);
  const [t, setT] = useState(termFontSize);
  const [githubToken, setGithubToken] = useState(integrations.github_token);
  const [githubRepo, setGithubRepo] = useState(integrations.github_repo);
  const [linearKey, setLinearKey] = useState(integrations.linear_key);
  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette settings-modal" onClick={(ev) => ev.stopPropagation()} style={{ width: 420 }}>
        <div style={{ padding: 14, fontSize: 14, fontWeight: 600 }}>Settings</div>
        <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>Editor font size</span>
            <input
              type="number"
              min={10}
              max={24}
              value={e}
              onChange={(ev) => {
                const n = parseInt(ev.target.value, 10);
                if (!Number.isNaN(n)) {
                  setE(n);
                  onFontSize(n);
                }
              }}
              style={{ width: 60 }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>Terminal font size</span>
            <input
              type="number"
              min={10}
              max={24}
              value={t}
              onChange={(ev) => {
                const n = parseInt(ev.target.value, 10);
                if (!Number.isNaN(n)) {
                  setT(n);
                  onTermFontSize(n);
                }
              }}
              style={{ width: 60 }}
            />
          </label>
          <label className="settings-check">
            <input
              type="checkbox"
              checked={notifyEnabled}
              onChange={(ev) => onNotifyEnabled(ev.target.checked)}
            />
            <span>Desktop notifications for bot messages</span>
          </label>
          <div className="settings-group">
            <div className="settings-title">Issues</div>
            <label className="settings-field">
              <span>GitHub token</span>
              <input
                type="password"
                placeholder="ghp_…"
                value={githubToken}
                spellCheck={false}
                onChange={(ev) => setGithubToken(ev.target.value)}
              />
            </label>
            <label className="settings-field">
              <span>GitHub repository</span>
              <input
                placeholder="owner/name (empty: from the open workspace)"
                value={githubRepo}
                spellCheck={false}
                onChange={(ev) => setGithubRepo(ev.target.value)}
              />
            </label>
            <label className="settings-field">
              <span>Linear API key</span>
              <input
                type="password"
                placeholder="lin_api_…"
                value={linearKey}
                spellCheck={false}
                onChange={(ev) => setLinearKey(ev.target.value)}
              />
            </label>
            <div className="hint">Tokens are saved in the app data folder.</div>
          </div>
          <div className="settings-group">
            <div className="settings-title">Plugins</div>
            <Plugins onChange={onPluginsChange} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              className="primary"
              onClick={() => onSaveIntegrations(githubToken, githubRepo, linearKey)}
            >
              Save
            </button>
            <button onClick={onClose}>Done</button>
          </div>
        </div>
      </div>
    </div>
  );
}
