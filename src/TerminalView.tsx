import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import {
  onTerminalExit,
  onTerminalOutput,
  terminalClose,
  terminalOpen,
  terminalResize,
  terminalWrite,
} from './api';

function decodeBase64(data: string): Uint8Array {
  const bin = atob(data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

interface TerminalViewProps {
  id: string;
  cwd: string;
  active: boolean;
  fontSize?: number;
  startup?: string;
  initialInput?: string;
}

export function TerminalView({ id, cwd, active, fontSize, startup, initialInput }: TerminalViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const termRef = useRef<Terminal | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let exited = false;
    const term = new Terminal({
      fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace',
      fontSize: fontSize ?? 13,
      cursorBlink: true,
      theme: { background: '#0a0a0a', foreground: '#f0f0f0', cursor: '#e5e5e5' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    termRef.current = term;
    fitRef.current = fit;

    const unsubs: Array<() => void> = [];
    const keep = (p: Promise<() => void>) =>
      void p.then((unsub) => (disposed ? unsub() : unsubs.push(unsub)));

    (async () => {
      keep(onTerminalOutput((p) => {
        if (p.id === id) term.write(decodeBase64(p.data));
      }));
      keep(onTerminalExit((eid) => {
        if (eid !== id) return;
        exited = true;
        term.write('\r\n[process exited]\r\n');
      }));
      try {
        await terminalOpen(id, cwd, term.cols || 80, term.rows || 24, startup);
        if (initialInput) {
          window.setTimeout(() => {
            if (!disposed && !exited) void terminalWrite(id, `${initialInput}\r`);
          }, 400);
        }
      } catch (e) {
        term.write(`\r\n[failed to start terminal: ${String(e)}]\r\n`);
      }
    })();

    const dataSub = term.onData((data) => {
      if (!exited) void terminalWrite(id, data);
    });
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true;
      const ctrl = event.ctrlKey || event.metaKey;
      if (ctrl && event.shiftKey && (event.key === 'C' || event.key === 'c')) {
        const sel = term.getSelection();
        if (sel) void navigator.clipboard.writeText(sel);
        return false;
      }
      if (ctrl && event.shiftKey && (event.key === 'V' || event.key === 'v')) {
        void navigator.clipboard.readText().then((text) => {
          if (!exited) void terminalWrite(id, text);
        });
        return false;
      }
      return true;
    });
    const resizeSub = term.onResize(({ cols, rows }) => {
      void terminalResize(id, cols, rows);
    });
    const ro = new ResizeObserver(() => {
      if (host.clientWidth === 0 || host.clientHeight === 0) return;
      fit.fit();
    });
    ro.observe(host);

    return () => {
      disposed = true;
      ro.disconnect();
      dataSub.dispose();
      resizeSub.dispose();
      for (const unsub of unsubs) unsub();
      void terminalClose(id);
      termRef.current = null;
      term.dispose();
    };
  }, [id, cwd, startup, initialInput]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => fitRef.current?.fit(), 30);
    return () => window.clearTimeout(timer);
  }, [active]);

  useEffect(() => {
    if (termRef.current && fontSize) {
      termRef.current.options.fontSize = fontSize;
      fitRef.current?.fit();
    }
  }, [fontSize]);

  return (
    <div
      className="terminal"
      ref={hostRef}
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
        void terminalWrite(id, path);
      }}
    />
  );
}
