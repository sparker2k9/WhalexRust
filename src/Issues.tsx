import { useCallback, useEffect, useState } from 'react';
import { loadIntegrations, listGithubIssues, listLinearIssues, openInDefaultApp } from './api';
import type { Integrations, Issue } from './api';

interface IssuesProps {
  repoPath: string | null;
  canStart: boolean;
  onStart: (issue: Issue) => void;
  onClose: () => void;
}

export function Issues({ repoPath, canStart, onStart, onClose }: IssuesProps) {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [settings, setSettings] = useState<Integrations | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const nextErrors: string[] = [];
    const found: Issue[] = [];
    let saved: Integrations | null = null;
    try {
      saved = await loadIntegrations();
      setSettings(saved);
    } catch (e) {
      nextErrors.push(String(e));
    }
    if (saved) {
      if (saved.github_token) {
        try {
          found.push(...(await listGithubIssues(repoPath ?? '')));
        } catch (e) {
          nextErrors.push(String(e));
        }
      } else {
        nextErrors.push('GitHub: add a token in Settings.');
      }
      if (saved.linear_key) {
        try {
          found.push(...(await listLinearIssues()));
        } catch (e) {
          nextErrors.push(`Linear: ${String(e)}`);
        }
      } else {
        nextErrors.push('Linear: add an API key in Settings.');
      }
    }
    setIssues(found);
    setErrors(nextErrors);
    setLoading(false);
  }, [repoPath]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette issues" onClick={(e) => e.stopPropagation()} style={{ width: 620 }}>
        <div className="issues-head">
          <span>Issues</span>
          <span className="issues-head-actions">
            <button className="icon" title="Reload" onClick={() => void load()}>
              ⟳
            </button>
            <button className="icon" title="Close" onClick={onClose}>
              ×
            </button>
          </span>
        </div>
        {loading && <p className="hint" style={{ padding: '0 14px 14px' }}>Loading issues…</p>}
        {!loading && issues.length === 0 && errors.length === 0 && (
          <p className="hint" style={{ padding: '0 14px 14px' }}>No open issues.</p>
        )}
        {issues.length > 0 && (
          <div className="issues-list">
            {issues.map((issue) => (
              <div key={issue.id} className="issue-row">
                <span className={`issue-source ${issue.source}`}>
                  {issue.source === 'github' ? 'GH' : 'LN'}
                </span>
                <span className="issue-ref">{issue.reference}</span>
                <span className="issue-title" title={issue.title}>
                  {issue.title}
                </span>
                {issue.state && <span className="issue-state">{issue.state}</span>}
                {issue.labels.slice(0, 2).map((label) => (
                  <span key={label} className="issue-label">
                    {label}
                  </span>
                ))}
                <span className="issue-actions">
                  <button
                    className="icon"
                    title="Open in browser"
                    disabled={!issue.url}
                    onClick={() => void openInDefaultApp(issue.url)}
                  >
                    ↗
                  </button>
                  <button
                    className="ghost issue-start"
                    title={canStart ? 'Start a worktree for this issue' : 'Open a repository first'}
                    disabled={!canStart}
                    onClick={() => onStart(issue)}
                  >
                    Start
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
        {errors.length > 0 && (
          <div className="issues-errors">
            {errors.map((text) => (
              <div key={text}>{text}</div>
            ))}
            {!settings?.github_token && !settings?.linear_key && (
              <div className="hint">Open Settings to add a token.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
