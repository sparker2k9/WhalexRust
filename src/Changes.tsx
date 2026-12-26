import { useCallback, useEffect, useState } from 'react';
import { ChangedFile, gitCommit, gitPull, gitPush, gitRevert, gitStage, gitStatus, gitStash, gitStashPop, gitStashList, gitUnstage } from './api';
import { joinPath } from './paths';

interface ChangesProps {
  worktree: string;
  isGit?: boolean;
  refreshSignal: number;
  onOpenDiff: (path: string, staged: boolean) => void;
  onOpenFile: (path: string) => void;
}

function badge(file: ChangedFile): string {
  switch (file.status) {
    case 'untracked':
      return 'U';
    case 'conflicted':
      return '!';
    case 'added':
      return 'A';
    case 'deleted':
      return 'D';
    case 'renamed':
      return 'R';
    case 'copied':
      return 'C';
    default:
      return 'M';
  }
}

export function Changes({ worktree, isGit = true, refreshSignal, onOpenDiff, onOpenFile }: ChangesProps) {
  const [files, setFiles] = useState<ChangedFile[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stashes, setStashes] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      setFiles(await gitStatus(worktree));
      setStashes(await gitStashList(worktree));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, [worktree]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      await load();
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!message.trim() || busy) return;
    const text = message;
    await run(async () => {
      await gitCommit(worktree, text);
      setMessage('');
    });
  }

  const stagedCount = files.filter((f) => f.staged).length;

  if (!isGit) {
    return <div className="panel-muted">Not a git repository.</div>;
  }

  return (
    <div className="changes">
      <div className="commit-box">
        <textarea
          placeholder="Commit message (stages must be ready)"
          value={message}
          rows={2}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void commit();
            }
          }}
        />
        <button className="primary" disabled={busy || !message.trim()} onClick={() => void commit()}>
          Commit {stagedCount > 0 ? `(${stagedCount} staged)` : ''}
        </button>
        <div className="row" style={{ gap: 4 }}>
          <button disabled={busy} onClick={() => void run(() => gitStash(worktree))}>
            Stash
          </button>
          <button disabled={busy || stashes.length === 0} onClick={() => void run(() => gitStashPop(worktree))}>
            Pop stash
          </button>
          <button disabled={busy} onClick={() => void run(async () => { await gitPull(worktree); })}>
            Pull
          </button>
          <button disabled={busy} onClick={() => void run(async () => { await gitPush(worktree); })}>
            Push
          </button>
        </div>
      </div>
      {stashes.length > 0 && (
        <div className="panel-muted" style={{ fontSize: 11 }}>
          {stashes.length} stash{stashes.length === 1 ? '' : 'es'}
        </div>
      )}
      {error && (
        <div className="panel-error" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      {files.length === 0 ? (
        <div className="panel-muted">No changes.</div>
      ) : (
        files.map((file) => {
          const fullPath = joinPath(worktree, file.path);
          return (
            <div key={`${file.path}-${file.staged ? 's' : 'w'}`} className="change-row">
              <button
                className="change-main"
                title={file.path}
                onClick={() => (file.untracked ? onOpenFile(fullPath) : onOpenDiff(file.path, file.staged))}
              >
                <span className={`change-badge ${file.staged ? 'staged' : 'unstaged'}`}>{badge(file)}</span>
                <span className="change-path">{file.path}</span>
              </button>
              {file.untracked || !file.staged ? (
                <button className="icon" title="Stage" disabled={busy} onClick={() => void run(() => gitStage(worktree, file.path))}>
                  +
                </button>
              ) : (
                <button className="icon" title="Unstage" disabled={busy} onClick={() => void run(() => gitUnstage(worktree, file.path))}>
                  −
                </button>
              )}
              {!file.untracked && (
                <button className="icon" title="Revert" disabled={busy} onClick={() => void run(() => gitRevert(worktree, file.path))}>
                  ↺
                </button>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
