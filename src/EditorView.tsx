import { useEffect, useRef, useState } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';
import { convertFileSrc } from '@tauri-apps/api/core';
import { readFile, writeFile } from './api';
import { basename } from './paths';

export function fileUri(path: string): string {
  return `file:///${encodeURI(path.replace(/\\/g, '/').replace(/^\/+/, ''))}`;
}

export function languageFor(path: string): string {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
    case 'tsx':
      return 'typescript';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'javascript';
    case 'json':
      return 'json';
    case 'css':
    case 'scss':
    case 'less':
      return 'css';
    case 'html':
    case 'htm':
      return 'html';
    case 'md':
    case 'mdx':
      return 'markdown';
    case 'rs':
      return 'rust';
    case 'py':
      return 'python';
    case 'yml':
    case 'yaml':
      return 'yaml';
    case 'toml':
      return 'ini';
    case 'sh':
    case 'bash':
      return 'shell';
    case 'ps1':
      return 'powershell';
    case 'c':
    case 'h':
    case 'cc':
    case 'cpp':
    case 'hpp':
      return 'cpp';
    case 'go':
      return 'go';
    case 'java':
      return 'java';
    case 'sql':
      return 'sql';
    case 'xml':
      return 'xml';
    default:
      return 'plaintext';
  }
}

interface EditorViewProps {
  path: string;
  active: boolean;
  tabId?: string;
  fontSize?: number;
  wordWrap?: boolean;
  minimap?: boolean;
  lineNumbers?: boolean;
  revealLine?: number;
  revealKey?: number;
  onDirtyChange: (dirty: boolean) => void;
  onEditorReady?: (editor: MonacoEditor.IStandaloneCodeEditor | null) => void;
  autoSave?: boolean;
  onCursorChange?: (line: number, column: number) => void;
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico']);
const PDF_EXTS = new Set(['pdf']);
const MARKDOWN_EXTS = new Set(['md', 'markdown', 'mdown', 'mdx']);

function fileTypeExt(path: string): string {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (PDF_EXTS.has(ext)) return 'pdf';
  if (MARKDOWN_EXTS.has(ext)) return 'markdown';
  return 'text';
}

function isImage(path: string): boolean {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  return IMAGE_EXTS.has(ext);
}

function markdownToHtml(text: string): string {
  if (!text) return '';
  let result = text;
  // headings
  result = result.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  result = result.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  result = result.replace(/^# (.+)$/gm, '<h1>$1</h1>');
  // bold and italic
  result = result.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  result = result.replace(/\*(.+?)\*/g, '<em>$1</em>');
  // code inline
  result = result.replace(/`(.+?)`/g, '<code>$1</code>');
  // code blocks (```)
  result = result.replace(/```([\s\S]*?)```/gm, '<pre><code>$1</code></pre>');
  // links
  result = result.replace(/\](\().+?\)"/g, ')$1"');
  result = result.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  // unordered lists - handled in paragraph loop
  // paragraphs (just wrap non-markup lines)
  const lines = result.split('\n');
  const output: string[] = [];
  let inList = false;
  for (const line of lines) {
    if (/^\- /.test(line)) {
      if (!inList) {
        output.push('<ul>');
        inList = true;
      }
      output.push('<li>' + line.replace(/^\- /, '') + '</li>');
    } else {
      if (inList) {
        output.push('</ul>');
        inList = false;
      }
      if (line.trim() && !/^<pre|<code|<a /i.test(line)) {
        output.push('<p>' + line + '</p>');
      } else {
        output.push(line);
      }
    }
  }
  if (inList) output.push('</ul>');
  return output.join('\n');
}

function markdownExt(path: string): boolean {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  return MARKDOWN_EXTS.has(ext);
}

export function EditorView({ path, active, tabId, fontSize, wordWrap, minimap, lineNumbers, revealLine, revealKey, onDirtyChange, onEditorReady, autoSave, onCursorChange }: EditorViewProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [content, setContent] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(true);
  const valueRef = useRef('');
  const dirtyRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const loadedRef = useRef(false);
  const truncatedRef = useRef(false);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const saveRef = useRef<() => void>(() => {});
  const dirtyCallbackRef = useRef(onDirtyChange);
  dirtyCallbackRef.current = onDirtyChange;

  useEffect(() => {
    let cancelled = false;
    loadedRef.current = false;
    setStatus('loading');
    setError(null);
    if (isImage(path) || fileTypeExt(path) === 'pdf') {
      setStatus('ready');
      return;
    }
    readFile(path)
      .then((file) => {
        if (cancelled) return;
        valueRef.current = file.content;
        dirtyRef.current = false;
        truncatedRef.current = file.truncated;
        dirtyCallbackRef.current(false);
        setContent(file.content);
        setTruncated(file.truncated);
        loadedRef.current = true;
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
  }, [path]);

  async function save() {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (!dirtyRef.current) return;
    if (truncatedRef.current) {
      setError('This file is truncated. Saving is blocked to avoid data loss.');
      return;
    }
    try {
      await writeFile(path, valueRef.current);
      dirtyRef.current = false;
      dirtyCallbackRef.current(false);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  saveRef.current = save;

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current());
    if (onCursorChange) {
      editor.onDidChangeCursorPosition((e) => {
        onCursorChange(e.position.lineNumber, e.position.column);
      });
      const pos = editor.getPosition();
      if (pos) onCursorChange(pos.lineNumber, pos.column);
    }
    if (onEditorReady) onEditorReady(editor);
    if (active) editor.focus();
  };

  useEffect(() => {
    if (!active || status !== 'ready') return;
    const timer = window.setTimeout(() => {
      editorRef.current?.layout();
      editorRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [active, status]);

  useEffect(() => {
    if (status !== 'ready' || !revealLine) return;
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;
    const line = Math.min(Math.max(1, Math.floor(revealLine)), model.getLineCount());
    editor.revealLineInCenter(line);
    editor.setPosition({ lineNumber: line, column: 1 });
  }, [revealKey, revealLine, status]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!autoSave && autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, [autoSave]);

  if (status === 'loading') return <div className="pane-msg">Loading {path}…</div>;
  if (status === 'error') return <div className="pane-msg error-text">{error}</div>;

  return (
    <div className="editor-wrap">
      {markdownExt(path) && (
        <div className="editor-toolbar" style={{ padding: '4px 8px', display: 'flex', gap: 4, borderBottom: '1px solid var(--border)' }}>
          <button
            className={`ghost ${previewMode ? 'active' : ''}`}
            onClick={() => setPreviewMode(true)}
            style={{ fontSize: 12 }}
          >
            Preview
          </button>
          <button
            className={`ghost ${!previewMode ? 'active' : ''}`}
            onClick={() => setPreviewMode(false)}
            style={{ fontSize: 12 }}
          >
            Edit
          </button>
        </div>
      )}
      {truncated && <div className="banner">Large file: only the first 2 MB is shown. Saving is blocked.</div>}
      {error && (
        <div className="banner error-text" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      {fileTypeExt(path) === 'image' ? (
        <div className="editor-host" style={{ height: '100%' }}>
          <img
            src={convertFileSrc(path)}
            alt={basename(path)}
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: 'var(--bg)' }}
          />
        </div>
      ) : fileTypeExt(path) === 'pdf' ? (
        <div className="editor-host" style={{ height: '100%' }}>
          <iframe
            src={convertFileSrc(path)}
            title={basename(path)}
            style={{ width: '100%', height: '100%', border: 'none', background: 'var(--bg)' }}
          />
        </div>
      ) : markdownExt(path) && previewMode ? (
        <div
          className="editor-host markdown-preview"
          style={{ height: '100%', overflow: 'auto', padding: 16, lineHeight: 1.6 }}
          dangerouslySetInnerHTML={{ __html: markdownToHtml(content) }}
        />
      ) : (
        <div className="editor-host">
          <Editor
            height="100%"
            path={fileUri(path)}
            language={languageFor(path)}
            theme="whale-dark"
            value={content}
            onChange={(value) => {
              if (value === undefined) return;
              if (!loadedRef.current) return;
              valueRef.current = value;
              if (!dirtyRef.current) {
                dirtyRef.current = true;
                dirtyCallbackRef.current(true);
              }
              if (autoSave) {
                if (autoSaveTimerRef.current !== null) {
                  window.clearTimeout(autoSaveTimerRef.current);
                }
                autoSaveTimerRef.current = window.setTimeout(save, 1000);
              }
            }}
            onMount={handleMount}
            options={{
              fontSize: fontSize ?? 13,
              minimap: { enabled: minimap ?? false },
              automaticLayout: true,
              scrollBeyondLastLine: false,
              tabSize: 2,
              wordWrap: wordWrap ? 'on' : 'off',
              lineNumbers: lineNumbers ? 'on' : 'off',
            }}
          />
        </div>
      )}
    </div>
  );
}
