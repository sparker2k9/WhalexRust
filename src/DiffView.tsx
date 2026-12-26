import { useEffect, useRef, useState } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';
import { gitDiff } from './api';
import { basename } from './paths';

interface DiffViewProps {
  cwd: string;
  path: string;
  staged: boolean;
  active: boolean;
}

export function DiffView({ cwd, path, staged, active }: DiffViewProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [diff, setDiff] = useState('');
  const [error, setError] = useState<string | null>(null);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    gitDiff(cwd, path, staged)
      .then((text) => {
        if (cancelled) return;
        setDiff(text);
        setStatus('ready');
      })
      .catch((e) => {
        if (cancelled) return;
        setError(String(e));
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, path, staged]);

  useEffect(() => {
    if (!active || status !== 'ready') return;
    const timer = window.setTimeout(() => editorRef.current?.layout(), 30);
    return () => window.clearTimeout(timer);
  }, [active, status]);

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;
  };

  if (status === 'loading') return <div className="pane-msg">Loading diff…</div>;
  if (status === 'error') return <div className="pane-msg error-text">{error}</div>;

  return (
    <div className="editor-wrap">
      <div className="banner diff-head">
        {basename(path)} · {staged ? 'staged changes' : 'changes in worktree'}
      </div>
      <div className="editor-host">
        <Editor
          height="100%"
          path={`diff:///${encodeURI(`${cwd}/${path}?staged=${staged}`)}`}
          language="plaintext"
          theme="whale-dark"
          value={diff || '(no changes)'}
          onMount={handleMount}
          options={{
            readOnly: true,
            fontSize: 13,
            minimap: { enabled: false },
            automaticLayout: true,
            scrollBeyondLastLine: false,
            wordWrap: 'off',
          }}
        />
      </div>
    </div>
  );
}
