import { useCallback, useEffect, useState } from 'react';
import { listPorts } from './api';
import type { PortInfo } from './api';

interface PortsProps {
  onOpen: (url: string) => void;
}

export function Ports({ onOpen }: PortsProps) {
  const [ports, setPorts] = useState<PortInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPorts(await listPorts());
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="ports">
      <div className="ports-bar">
        <span>{loading ? 'checking…' : `${ports.length} listening`}</span>
        <button className="icon" title="Refresh" onClick={() => void load()}>
          ⟳
        </button>
      </div>
      {error && <div className="panel-error" onClick={() => setError(null)}>{error}</div>}
      {!loading && ports.length === 0 && !error && (
        <p className="hint">No listening TCP ports.</p>
      )}
      {ports.map((item) => (
        <button
          key={`${item.address}:${item.port}`}
          className="port-row"
          title={`${item.address}:${item.port}${item.process ? ` (${item.process})` : ''} — open in a browser pane`}
          onClick={() => onOpen(item.url)}
        >
          <span className="port-number">:{item.port}</span>
          <span className="port-process">{item.process || 'unknown process'}</span>
          <span className="port-open">↗</span>
        </button>
      ))}
    </div>
  );
}
