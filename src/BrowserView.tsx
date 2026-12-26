import { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserAction,
  browserNavigate,
  browserOpen,
  browserPickElement,
  browserSetBounds,
  browserSetVisible,
  onBrowserNavigated,
} from './api';

interface BrowserViewProps {
  id: string;
  initialUrl: string;
  visible: boolean;
  onUrlChange: (url: string) => void;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function BrowserView({ id, initialUrl, visible, onUrlChange }: BrowserViewProps) {
  const [address, setAddress] = useState(initialUrl);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const openedRef = useRef(false);
  const openingRef = useRef(false);
  const pendingRef = useRef<string | null>(initialUrl || null);
  const visibleRef = useRef(visible);
  const onUrlChangeRef = useRef(onUrlChange);
  onUrlChangeRef.current = onUrlChange;

  const measure = useCallback((): Rect | null => {
    const host = hostRef.current;
    if (!host) return null;
    const r = host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }, []);

  const applyUrl = useCallback((value: string) => {
    setUrl(value);
    setAddress(value);
    setPicking(false);
    onUrlChangeRef.current(value);
  }, []);

  const tryOpen = useCallback(async () => {
    const target = pendingRef.current;
    if (!target || openedRef.current || openingRef.current) return;
    const rect = measure();
    if (!rect) return;
    openingRef.current = true;
    try {
      const finalUrl = await browserOpen(id, target, rect.x, rect.y, rect.width, rect.height);
      pendingRef.current = null;
      openedRef.current = true;
      applyUrl(finalUrl);
      setError(null);
      await browserSetVisible(id, visibleRef.current);
    } catch (e) {
      pendingRef.current = null;
      setError(String(e));
    } finally {
      openingRef.current = false;
    }
  }, [applyUrl, id, measure]);

  const syncVisible = useCallback(async () => {
    if (!openedRef.current) return;
    try {
      await browserSetVisible(id, visibleRef.current);
    } catch {
      // The webview can already be closed while its tab closes.
    }
  }, [id]);

  useEffect(() => {
    visibleRef.current = visible;
    void syncVisible();
  }, [visible, syncVisible]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      if (!openedRef.current) {
        void tryOpen();
        return;
      }
      const rect = measure();
      if (rect) void browserSetBounds(id, rect.x, rect.y, rect.width, rect.height).catch(() => {});
    });
    observer.observe(host);
    void tryOpen();
    return () => observer.disconnect();
  }, [id, measure, tryOpen]);

  useEffect(() => {
    const handle = onBrowserNavigated((payload) => {
      if (payload.id !== id) return;
      applyUrl(payload.url);
    });
    return () => {
      void handle.then((unlisten) => unlisten()).catch(() => {});
    };
  }, [applyUrl, id]);

  async function go(input: string) {
    const text = input.trim();
    if (!text) return;
    if (!openedRef.current) {
      pendingRef.current = text;
      await tryOpen();
      return;
    }
    try {
      const finalUrl = await browserNavigate(id, text);
      applyUrl(finalUrl);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }

  async function togglePick() {
    const next = !picking;
    try {
      await browserPickElement(id, next);
      setPicking(next);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }

  async function runAction(action: 'back' | 'forward' | 'reload') {
    try {
      await browserAction(id, action);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div className="browser">
      <form
        className="browser-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void go(address);
        }}
      >
        <button type="button" className="icon" title="Back" onClick={() => void runAction('back')}>
          ←
        </button>
        <button type="button" className="icon" title="Forward" onClick={() => void runAction('forward')}>
          →
        </button>
        <button
          type="button"
          className="icon"
          title="Reload"
          onClick={() => {
            if (openedRef.current) void runAction('reload');
            else void go(address);
          }}
        >
          ⟳
        </button>
        <input
          className="browser-address"
          value={address}
          spellCheck={false}
          placeholder="http://localhost:3000"
          onChange={(e) => setAddress(e.target.value)}
        />
        <button
          type="button"
          className={`icon browser-pick${picking ? ' on' : ''}`}
          title={picking ? 'Stop picking elements' : 'Pick an element and copy its HTML and styles'}
          onClick={() => void togglePick()}
        >
          ⌖
        </button>
        <button type="submit" className="browser-go">
          Go
        </button>
      </form>
      {error && (
        <div className="panel-error" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      <div className="browser-host" ref={hostRef}>
        {!url && <div className="browser-placeholder">Enter a URL above and press Enter.</div>}
      </div>
    </div>
  );
}
