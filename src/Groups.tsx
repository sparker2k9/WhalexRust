import { useState } from 'react';
import type { Bot, Group, Peer, RemoteMember } from './api';

interface GroupsProps {
  groups: Group[];
  bots: Bot[];
  peers: Peer[];
  activeGroupId: string | null;
  onAdd: (name: string, members: string[], replyMode: string, remoteMembers: RemoteMember[]) => void;
  onUpdate: (
    id: string,
    name: string,
    members: string[],
    replyMode: string,
    remoteMembers: RemoteMember[],
  ) => void;
  onRemove: (id: string) => void;
  onOpen: (group: Group) => void;
}

const AGENTS = [
  { id: 'claude', label: 'Claude' },
  { id: 'codex', label: 'Codex' },
];

export function Groups({ groups, bots, peers, activeGroupId, onAdd, onUpdate, onRemove, onOpen }: GroupsProps) {
  const [mode, setMode] = useState<'list' | 'add' | 'edit'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [replyMode, setReplyMode] = useState('all');
  const [remoteMembers, setRemoteMembers] = useState<RemoteMember[]>([]);
  const [remoteName, setRemoteName] = useState('');
  const [remoteAgent, setRemoteAgent] = useState('claude');
  const [remoteComputer, setRemoteComputer] = useState('');
  const [remotePeer, setRemotePeer] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);

  function resetForm() {
    setMode('list');
    setEditingId(null);
    setName('');
    setMembers([]);
    setReplyMode('all');
    setRemoteMembers([]);
    setRemoteName('');
    setRemoteAgent('claude');
    setRemoteComputer('');
    setRemotePeer('');
  }

  function startAdd() {
    resetForm();
    setMode('add');
  }

  function startEdit(group: Group) {
    setMode('edit');
    setEditingId(group.id);
    setName(group.name);
    setMembers([...group.members]);
    setReplyMode(group.reply_mode || 'all');
    setRemoteMembers([...(group.remote_members ?? [])]);
    setConfirmId(null);
  }

  function toggleMember(id: string) {
    setMembers((list) => (list.includes(id) ? list.filter((m) => m !== id) : [...list, id]));
  }

  function addRemoteMember() {
    const n = remoteName.trim();
    if (!n) return;
    setRemoteMembers((list) => [
      ...list,
      {
        id: '',
        name: n,
        agent: remoteAgent,
        computer: remoteComputer.trim() || 'remote',
        peer_id: remotePeer || null,
      },
    ]);
    setRemoteName('');
    setRemoteComputer('');
    setRemotePeer('');
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || (members.length === 0 && remoteMembers.length === 0)) return;
    if (mode === 'edit' && editingId) {
      onUpdate(editingId, name, members, replyMode, remoteMembers);
    } else {
      onAdd(name, members, replyMode, remoteMembers);
    }
    resetForm();
  }

  const canSave = name.trim().length > 0 && (members.length > 0 || remoteMembers.length > 0);

  return (
    <div className="bots">
      {groups.length === 0 && mode === 'list' && (
        <p className="hint">No groups yet. Add a group with bots as members.</p>
      )}
      {groups.map((group) => {
        const count = group.members.length + (group.remote_members?.length ?? 0);
        return (
          <div key={group.id}>
            <div className={`bot-row ${activeGroupId === group.id ? 'active' : ''}`}>
              <button className="bot-name" title={group.folder} onClick={() => onOpen(group)}>
                <span>{group.name}</span>
                <span className="bot-meta">
                  {count} {count === 1 ? 'bot' : 'bots'}
                </span>
              </button>
              <button className="icon" title="Edit group" onClick={() => startEdit(group)}>
                ✎
              </button>
              <button className="icon" title="Delete group" onClick={() => setConfirmId(group.id)}>
                ×
              </button>
            </div>
            {confirmId === group.id && (
              <div className="tree-confirm">
                Delete this group and its room?
                <button
                  className="danger"
                  onClick={() => {
                    onRemove(group.id);
                    setConfirmId(null);
                  }}
                >
                  Delete
                </button>
                <button onClick={() => setConfirmId(null)}>Cancel</button>
              </div>
            )}
          </div>
        );
      })}
      {mode !== 'list' ? (
        <form className="create" onSubmit={submit}>
          <input autoFocus placeholder="group name" value={name} onChange={(e) => setName(e.target.value)} />
          <select value={replyMode} onChange={(e) => setReplyMode(e.target.value)}>
            <option value="all">All members reply</option>
            <option value="mentions">Only @mentioned members reply</option>
          </select>
          <div className="member-list">
            {bots.length === 0 && <div className="hint">Add a bot first.</div>}
            {bots.map((bot) => (
              <label key={bot.id} className="member-row">
                <input
                  type="checkbox"
                  checked={members.includes(bot.id)}
                  onChange={() => toggleMember(bot.id)}
                />
                <span>{bot.name}</span>
                <span className="bot-meta">
                  {bot.agent}
                  {bot.enabled ? '' : ' (paused)'}
                </span>
              </label>
            ))}
          </div>
          {remoteMembers.length > 0 && (
            <div className="member-list">
              {remoteMembers.map((m, i) => (
                <div key={`${m.id}-${i}`} className="member-row">
                  <span>{m.name}</span>
                  <span className="bot-meta">
                    {m.agent} · {peers.find((p) => p.id === m.peer_id)?.name ?? m.computer}
                  </span>
                  <button
                    type="button"
                    className="icon"
                    title="Remove remote member"
                    onClick={() => setRemoteMembers((list) => list.filter((_, idx) => idx !== i))}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="remote-add">
            <div className="hint">Remote members (paired computer)</div>
            <div className="row">
              <input
                placeholder="name"
                value={remoteName}
                onChange={(e) => setRemoteName(e.target.value)}
              />
              <input
                placeholder="computer"
                value={remoteComputer}
                onChange={(e) => setRemoteComputer(e.target.value)}
              />
            </div>
            <div className="row">
              <select value={remoteAgent} onChange={(e) => setRemoteAgent(e.target.value)}>
                {AGENTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              <select
                value={remotePeer}
                onChange={(e) => {
                  const id = e.target.value;
                  setRemotePeer(id);
                  const peer = peers.find((p) => p.id === id);
                  if (peer && !remoteComputer.trim()) setRemoteComputer(peer.name);
                }}
              >
                <option value="">no paired computer</option>
                {peers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button type="button" onClick={addRemoteMember} disabled={!remoteName.trim()}>
                Add remote
              </button>
            </div>
          </div>
          <div className="row">
            <button type="submit" className="primary" disabled={!canSave}>
              {mode === 'edit' ? 'Save' : 'Add'}
            </button>
            <button type="button" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button className="ghost" onClick={startAdd} disabled={bots.length === 0}>
          + New group
        </button>
      )}
    </div>
  );
}
