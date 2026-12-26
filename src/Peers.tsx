import { useState } from 'react';
import type { Peer, PeerState } from './api';

interface PeersProps {
  state: PeerState | null;
  onAllow: (allow: boolean) => void;
  onAdd: (name: string, address: string, port: number, token: string) => void;
  onRemove: (id: string) => void;
  onPing: (id: string) => Promise<string>;
}

function copyText(text: string) {
  void navigator.clipboard?.writeText(text).catch(() => {});
}

export function Peers({ state, onAllow, onAdd, onRemove, onPing }: PeersProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [port, setPort] = useState(String(state?.port ?? 48620));
  const [token, setToken] = useState('');
  const [pingResults, setPingResults] = useState<Record<string, string>>({});
  const [pinging, setPinging] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const canPair = address.trim().length > 0 && token.trim().length >= 6;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canPair) return;
    onAdd(name, address, Number(port), token);
    setName('');
    setAddress('');
    setToken('');
  }

  async function ping(peer: Peer) {
    setPinging(peer.id);
    try {
      const text = await onPing(peer.id);
      setPingResults((r) => ({ ...r, [peer.id]: text || 'OK' }));
    } catch (e) {
      setPingResults((r) => ({ ...r, [peer.id]: String(e) }));
    } finally {
      setPinging(null);
    }
  }

  return (
    <div className="bots">
      {!state ? (
        <p className="hint">Loading…</p>
      ) : (
        <>
          <label className="member-row" title="Open a local port so paired computers can reach this one">
            <input type="checkbox" checked={state.allow} onChange={(e) => onAllow(e.target.checked)} />
            <span>Accept paired computers</span>
            <span className="bot-meta">port {state.port}</span>
          </label>
          <div className="peer-code">
            <span className="hint">Code</span>
            <code title="Give this code to the other computer">{state.token}</code>
            <button className="icon" title="Copy pairing code" onClick={() => copyText(state.token)}>
              ⧉
            </button>
          </div>
          <div className="hint">
            Local network only. Turn this on, then pair this computer on the other one with its address,
            port {state.port}, and this code.
          </div>
          {state.peers.map((peer) => (
            <div key={peer.id}>
              <div className="bot-row">
                <span className="bot-name">
                  <span className="bot-name-main">
                    <span className="bot-name-text">{peer.name}</span>
                  </span>
                  <span className="bot-meta">
                    {peer.address}:{peer.port}
                  </span>
                </span>
                <button
                  className="icon"
                  title="Test connection"
                  disabled={pinging === peer.id}
                  onClick={() => {
                    void ping(peer);
                  }}
                >
                  {pinging === peer.id ? '…' : '⚡'}
                </button>
                <button className="icon" title="Remove computer" onClick={() => setConfirmId(peer.id)}>
                  ×
                </button>
              </div>
              {pingResults[peer.id] && (
                <div className="auto-last" title={pingResults[peer.id]}>
                  {pingResults[peer.id]}
                </div>
              )}
              {confirmId === peer.id && (
                <div className="tree-confirm">
                  Remove this paired computer?
                  <button
                    className="danger"
                    onClick={() => {
                      onRemove(peer.id);
                      setConfirmId(null);
                    }}
                  >
                    Remove
                  </button>
                  <button onClick={() => setConfirmId(null)}>Cancel</button>
                </div>
              )}
            </div>
          ))}
          <form className="create" onSubmit={submit}>
            <div className="hint">Pair another computer</div>
            <input placeholder="name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
            <input
              placeholder="address or IP"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <div className="row">
              <input
                placeholder="port"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                style={{ width: 80, flex: 'none' }}
              />
              <input
                placeholder="pairing code"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>
            <div className="row">
              <button type="submit" className="primary" disabled={!canPair}>
                Pair
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
