import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { BotAvatar } from './BotAvatar';
import {
  IconBell,
  IconBot,
  IconBranch,
  IconChat,
  IconCommand,
  IconGlobe,
  IconLayers,
  IconListChecks,
  IconPanelLeft,
  IconPanelRight,
  IconSearch,
  IconSliders,
  IconSplitColumn,
  IconSplitRow,
  IconTerminal,
  PromptMark,
} from './Icons';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Automations } from './Automations';
import { Peers } from './Peers';
import {
  addAutomation,
  addBot,
  addBotChatMessage,
  addBotItem,
  addBotMemoryFact,
  addGroup,
  addGroupMessage,
  addGroupThread,
  addPeer,
  addRepo,
  browserClose,
  deleteBotChat,
  forgetBotMemoryFact,
  getBotHome,
  loadAutomations,
  loadBotChats,
  loadBotItemCounts,
  loadBotItems,
  loadBotLooks,
  loadBotMemory,
  loadBotSkills,
  loadBotTemplates,
  loadGroupMessages,
  loadGroups,
  loadHosts,
  loadIntegrations,
  saveIntegrations,
  addHost,
  updateHost,
  removeHost,
  hostSshCommand,
  loadPeerState,
  newBotChat,
  onAutomationsChanged,
  pingPeer,
  removeAutomation,
  removeGroup,
  removeGroupThread,
  removePeer,
  renameBotChat,
  runAgentPrompt,
  runAutomationNow,
  runPeerPrompt,
  saveBotFile,
  setActiveBotChat,
  setAutomationEnabled,
  setBotItemStatus,
  setBotLook,
  setBotProject,
  setBotSkill,
  setPeerAllow,
  updateAutomation,
  updateBot,
  updateGroup,
  createWorktree,
  gitBranches,
  gitCheckout,
  gitCreateBranch,
  gitDeleteBranch,
  listWorktrees,
  loadBots,
  listPlugins,
  loadRepos,
  notify,
  loadSession,
  removeBot,
  removeRepo,
  saveSession,
  setBotEnabled,
  terminalWrite,
  Worktree,
  Branch,
  Automation,
  Bot,
  BotItem,
  BotLooks,
  BotSkills,
  BotTemplateInfo,
  BotChats,
  Group,
  Host,
  Integrations,
  Issue,
  GroupMessage,
  MemoryFact,
  Peer,
  PeerState,
  Plugin,
  RemoteMember,
} from './api';
import { TerminalView } from './TerminalView';
import { EditorView, languageFor } from './EditorView';
import { DiffView } from './DiffView';
import { Explorer } from './Explorer';
import { Changes } from './Changes';
import { PanesView } from './Panes';
import { QuickOpen } from './QuickOpen';
import { BrowserView } from './BrowserView';
import { CommandPalette } from './CommandPalette';
import type { Command } from './commands';
import { SearchPanel } from './SearchPanel';
import { Settings } from './Settings';
import { LogView } from './LogView';
import { BlameView } from './BlameView';
import { ChatPanel } from './ChatPanel';
import { Issues } from './Issues';
import { Ports } from './Ports';
import { SessionSearch } from './SessionSearch';
import { Bots } from './Bots';
import { Tasks } from './Tasks';
import { Groups } from './Groups';
import { GroupRoom } from './GroupRoom';
import {
  activateTabInPane,
  addTab,
  countTabs,
  findTab,
  findPane,
  findTabBy,
  firstPaneId,
  closeOtherTabs,
  closeTabsToLeft,
  closeTabsToRight,
  makePane,
  moveTab,
  moveTabToPane,
  renameTab,
  removeTab,
  replacePane,
  setSplitRatio,
  splitPane,
  updateTab,
} from './layout';
import type { LayoutNode, PaneNode, Tab } from './layout';
import { nextCounters, parseSession, sanitizeLayout } from './session';
import { basename, branchSlug, folderOf, joinPath } from './paths';
interface Workspace {
  repo: string;
  wt: Worktree;
}
interface Draft {
  repo: string;
  branch: string;
  path: string;
}
const AGENTS = [
  { id: 'claude', label: 'Claude', command: 'claude' },
  { id: 'codex', label: 'Codex', command: 'codex' },
];
type LeftNav = 'agents' | 'projects' | 'tasks' | 'automations';
const LEFT_SECTIONS: { id: LeftNav; label: string; icon: string }[] = [
  { id: 'agents', label: 'Agents', icon: 'A' },
  { id: 'projects', label: 'Projects', icon: 'P' },
  { id: 'tasks', label: 'Tasks', icon: 'T' },
  { id: 'automations', label: 'Automations', icon: 'R' },
];
const RIGHT_SECTIONS: { id: string; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'conversations', label: 'Conversations' },
  { id: 'skills', label: 'Skills' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'context', label: 'Context' },
];
function AgentsSidebar({
  bots,
  itemCounts,
  templates,
  looks,
  activeBotId,
  onAdd,
  onUpdate,
  onToggle,
  onRemove,
  onOpen,
  onRunTask,
  unread,
  automations,
  onAddAutomation,
  onToggleAutomation,
  onRemoveAutomation,
  onRunAutomation,
  onOpenGroup,
  groups,
  hosts,
  onAddHost,
  onUpdateHost,
  onRemoveHost,
  onConnectHost,
}: {
  bots: Bot[];
  itemCounts: Record<string, number>;
  templates: BotTemplateInfo[];
  looks: BotLooks | null;
  activeBotId: string | null;
  onAdd: (name: string, agent: string, templateId: string | null) => void;
  onUpdate: (
    id: string,
    name: string,
    agent: string,
    avatar: string,
    outfit: string,
    project: string,
  ) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onRemove: (id: string) => void;
  onOpen: (bot: Bot) => void;
  onRunTask: (task: { name: string; command: string }) => void;
  unread: Record<string, number>;
  automations: Automation[];
  onAddAutomation: (name: string, botId: string, prompt: string, everyMinutes: number, chatId: string | null) => void;
  onToggleAutomation: (id: string, enabled: boolean) => void;
  onRemoveAutomation: (id: string) => void;
  onRunAutomation: (id: string) => void;
  onOpenGroup: (group: Group) => void;
  groups: Group[];
  hosts: Host[];
  onAddHost: (name: string, address: string, port: number, user: string, identity: string) => void;
  onUpdateHost: (
    id: string,
    name: string,
    address: string,
    port: number,
    user: string,
    identity: string,
  ) => void;
  onRemoveHost: (id: string) => void;
  onConnectHost: (host: Host) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [leftNav, setLeftNav] = useState<LeftNav>('agents');
  const [query, setQuery] = useState('');
  const [tasksTab, setTasksTab] = useState<'tasks' | 'automations'>('tasks');
  const [hostDraft, setHostDraft] = useState<{
    id: string | null;
    name: string;
    address: string;
    port: string;
    user: string;
    identity: string;
  } | null>(null);
  function submitHost(e: React.FormEvent) {
    e.preventDefault();
    if (!hostDraft) return;
    const port = Number.parseInt(hostDraft.port, 10) || 22;
    if (hostDraft.id) {
      onUpdateHost(hostDraft.id, hostDraft.name, hostDraft.address, port, hostDraft.user, hostDraft.identity);
    } else {
      onAddHost(hostDraft.name, hostDraft.address, port, hostDraft.user, hostDraft.identity);
    }
    setHostDraft(null);
  }
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return bots;
    return bots.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.agent.toLowerCase().includes(q) ||
        (b.project ?? '').toLowerCase().includes(q),
    );
  }, [bots, query]);
  function toggleBot(id: string) {
    setExpanded((m) => ({ ...m, [id]: !m[id] }));
  }
  return (
    <div className="agents-sidebar">
      <div className="section">
        <div className="section-title">
          <span>Global navigation</span>
        </div>
        {LEFT_SECTIONS.map((s) => (
          <button key={s.id} className={`nav-row ${s.id === leftNav ? 'active' : ''}`} onClick={() => setLeftNav(s.id)}>
            <span className="nav-icon">{s.icon}</span>
            <span className="nav-label">{s.label}</span>
          </button>
        ))}
      </div>
      <div className="section">
        <div className="section-title">
          <span>Bots</span>
          <span className="section-actions">
            <button className="icon" title="Search bots" onClick={() => setQuery((q) => q === '' ? '  ' : '')}>
              ⌕
            </button>
            <button
              className="icon"
              title="New bot"
              onClick={() => onAdd('New bot', 'claude', null)}
            >
              +
            </button>
          </span>
        </div>
        {query.trim() && (
          <input
            className="search-box"
            placeholder="Search bots and conversations…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        {filtered.length === 0 && (
          <p className="hint">
            {query.trim() ? 'No bots match your search.' : 'No bots yet. Use + to add one.'}
          </p>
        )}
        {filtered.map((bot) => {
          const open = Boolean(expanded[bot.id]);
          const running = bot.enabled;
          return (
            <div key={bot.id} className="bot-node">
              <div className={`bot-node-head ${activeBotId === bot.id ? 'active' : ''}`}>
                <button className="nav-row" onClick={() => toggleBot(bot.id)}>
                  <span className="nav-icon">
                    <BotAvatar name={bot.name} avatar={bot.avatar ?? ''} outfit={bot.outfit ?? ''} looks={looks} size={20} />
                  </span>
                  <span className="nav-label">{bot.name}</span>
                  {(unread[bot.id] ?? 0) > 0 && (
                    <span className="unread-badge" title={`${unread[bot.id]} new replies`}>
                      {unread[bot.id]}
                    </span>
                  )}
                  <span className={`status-dot ${running ? 'on' : ''}`} />
                </button>
                <div className="bot-node-actions">
                  <button className="icon" title={running ? 'Pause bot' : 'Start bot'} onClick={() => onToggle(bot.id, !running)}>
                    {running ? '❙❙' : '▶'}
                  </button>
                  <button className="icon" title="Open conversation" onClick={() => onOpen(bot)}>▸</button>
                  <button className="icon" title="Edit bot" onClick={() => onUpdate(bot.id, bot.name, bot.agent, bot.avatar ?? '', bot.outfit ?? '', bot.project ?? '')}>✎</button>
                  <button className="icon" title="Delete bot" onClick={() => onRemove(bot.id)}>×</button>
                </div>
              </div>
              {open && (
                <div className="bot-node-body">
                  <div className="bot-node-meta">
                    <span>{bot.agent}</span>
                    {bot.project && <span>{bot.project}</span>}
                  </div>
                  {itemCounts[bot.id] > 0 && (
                    <div className="bot-needs">
                      <span className="status-dot warn" />
                      {itemCounts[bot.id]} item{itemCounts[bot.id] === 1 ? '' : 's'} need{itemCounts[bot.id] === 1 ? 's' : ''} your attention
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="section">
        <div className="section-title">
          <span>Groups</span>
          <span className="section-actions">
            <button
              className="icon"
              title="New group"
              onClick={() => onRunTask({ name: 'Group', command: 'whale' })}
            >
              +
            </button>
          </span>
        </div>
        {groups.length === 0 && <p className="hint">No groups yet. Create one from Agents.</p>}
        {groups.map((group) => (
          <button
            key={group.id}
            className="nav-row"
            onClick={() => onOpenGroup(group)}
          >
            <span className="nav-icon">G</span>
            <span className="nav-label">{group.name}</span>
            <span className="status-dot on" />
          </button>
        ))}
      </div>
      <div className="section">
        <div className="section-title">
          <span>Automations</span>
          <span className="section-actions">
            <button className="icon" title="New automation" onClick={() => onRunTask({ name: 'Automation', command: 'whale' })}>
              +
            </button>
          </span>
        </div>
        {automations.length === 0 && <p className="hint">No automations yet.</p>}
        {automations.map((auto) => (
          <div key={auto.id} className="bot-node">
            <div className="bot-node-head">
              <button className="nav-row" onClick={() => onRunAutomation(auto.id)}>
                <span className="nav-icon">R</span>
                <span className="nav-label">{auto.name}</span>
                <span className={`status-dot ${auto.enabled ? 'on' : ''}`} />
              </button>
              <div className="bot-node-actions">
                <button className="icon" title="Run now" onClick={() => onRunAutomation(auto.id)}>▶</button>
                <button className="icon" title="Enable or pause" onClick={() => onToggleAutomation(auto.id, !auto.enabled)}>
                  {auto.enabled ? '❙❙' : '▶'}
                </button>
                <button className="icon" title="Delete automation" onClick={() => onRemoveAutomation(auto.id)}>×</button>
              </div>
            </div>
            <div className="bot-node-meta">
              <span>{auto.bot_id}</span>
              {auto.chat_id && <span>auto chat</span>}
            </div>
          </div>
        ))}
      </div>
      <div className="section">
        <div className="section-title">
          <span>Hosts</span>
          <span className="section-actions">
            <button
              className="icon"
              title="New host"
              onClick={() =>
                setHostDraft({ id: null, name: '', address: '', port: '22', user: '', identity: '' })
              }
            >
              +
            </button>
          </span>
        </div>
        {hosts.length === 0 && !hostDraft && (
          <p className="hint">No remote hosts yet. Add one to open a terminal over SSH.</p>
        )}
        {hosts.map((host) => (
          <div key={host.id} className="bot-node">
            <div className="bot-node-head">
              <button
                className="nav-row"
                title={`ssh ${host.user ? `${host.user}@` : ''}${host.address}`}
                onClick={() => onConnectHost(host)}
              >
                <span className="nav-icon">{host.name.slice(0, 1).toUpperCase()}</span>
                <span className="nav-label">{host.name}</span>
                <span className="status-dot" />
              </button>
              <div className="bot-node-actions">
                <button className="icon" title="Open SSH terminal" onClick={() => onConnectHost(host)}>
                  ▸
                </button>
                <button
                  className="icon"
                  title="Edit host"
                  onClick={() =>
                    setHostDraft({
                      id: host.id,
                      name: host.name,
                      address: host.address,
                      port: String(host.port),
                      user: host.user,
                      identity: host.identity,
                    })
                  }
                >
                  ✎
                </button>
                <button className="icon" title="Remove host" onClick={() => onRemoveHost(host.id)}>
                  ×
                </button>
              </div>
            </div>
            <div className="bot-node-meta">
              <span>
                {host.user ? `${host.user}@` : ''}
                {host.address}
                {host.port !== 22 ? `:${host.port}` : ''}
              </span>
            </div>
          </div>
        ))}
        {hostDraft && (
          <form className="create" onSubmit={submitHost}>
            <input
              placeholder="name"
              value={hostDraft.name}
              onChange={(e) => setHostDraft({ ...hostDraft, name: e.target.value })}
            />
            <input
              autoFocus
              placeholder="address or IP"
              value={hostDraft.address}
              onChange={(e) => setHostDraft({ ...hostDraft, address: e.target.value })}
            />
            <input
              placeholder="user (optional)"
              value={hostDraft.user}
              onChange={(e) => setHostDraft({ ...hostDraft, user: e.target.value })}
            />
            <input
              placeholder="port"
              inputMode="numeric"
              value={hostDraft.port}
              onChange={(e) => setHostDraft({ ...hostDraft, port: e.target.value })}
            />
            <input
              placeholder="identity file (optional)"
              value={hostDraft.identity}
              onChange={(e) => setHostDraft({ ...hostDraft, identity: e.target.value })}
            />
            <div className="row">
              <button type="submit" className="primary" disabled={!hostDraft.address.trim()}>
                {hostDraft.id ? 'Save' : 'Add'}
              </button>
              <button type="button" onClick={() => setHostDraft(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
export default function App() {
  const [repos, setRepos] = useState<string[]>([]);
  const [worktrees, setWorktrees] = useState<Record<string, Worktree[]>>({});
  const [branches, setBranches] = useState<Branch[]>([]);
  const [layout, setLayout] = useState<LayoutNode>(() => makePane('p1'));
  const [activePaneId, setActivePaneId] = useState('p1');
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fontSize, setFontSize] = useState(() => {
    const saved = localStorage.getItem('whale-font');
    return saved ? parseInt(saved, 10) : 13;
  });
  const [termFontSize, setTermFontSize] = useState(() => {
    const saved = localStorage.getItem('whale-term-font');
    return saved ? parseInt(saved, 10) : 13;
  });
  const [wordWrap, setWordWrap] = useState(() => localStorage.getItem('whale-wordwrap') === 'on');
  const [minimap, setMinimap] = useState(() => localStorage.getItem('whale-minimap') === 'on');
  const [lineNumbers, setLineNumbers] = useState(() => localStorage.getItem('whale-linenumbers') !== 'off');
  const [autoSave, setAutoSave] = useState(() => localStorage.getItem('whale-autosave') === 'on');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [chatsOpen, setChatsOpen] = useState(false);
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  useEffect(() => {
    listPlugins()
      .then(setPlugins)
      .catch(() => setPlugins([]));
  }, []);
  const [integrations, setIntegrations] = useState<Integrations>({
    github_token: '',
    github_repo: '',
    linear_key: '',
  });
  const [logOpen, setLogOpen] = useState(false);
  const [logPath, setLogPath] = useState<string | null>(null);
  const [blamePath, setBlamePath] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [bots, setBots] = useState<Bot[]>([]);
  const botsRef = useRef<Bot[]>([]);
  botsRef.current = bots;
  const [notifyEnabled, setNotifyEnabled] = useState<boolean>(
    () => localStorage.getItem('whale-notify') !== 'off',
  );
  useEffect(() => {
    localStorage.setItem('whale-notify', notifyEnabled ? 'on' : 'off');
  }, [notifyEnabled]);
  const [botTemplates, setBotTemplates] = useState<BotTemplateInfo[]>([]);
  const [botLooks, setBotLooks] = useState<BotLooks | null>(null);
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [activeBot, setActiveBot] = useState<Bot | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const activeBotIdRef = useRef<string | null>(null);
  activeBotIdRef.current = activeBot ? activeBot.id : null;
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const [botFiles, setBotFiles] = useState<{ soul: string } | null>(null);
  const [memoryFacts, setMemoryFacts] = useState<MemoryFact[]>([]);
  const [botChats, setBotChats] = useState<BotChats | null>(null);
  const [botItems, setBotItems] = useState<BotItem[]>([]);
  const [botSkills, setBotSkills] = useState<BotSkills | null>(null);
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});
  const [peerState, setPeerState] = useState<PeerState | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [activeGroup, setActiveGroup] = useState<Group | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [groupMessages, setGroupMessages] = useState<GroupMessage[]>([]);
  const [groupNotice, setGroupNotice] = useState<string | null>(null);
  const [groupBusy, setGroupBusy] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ line: number; column: number } | null>(null);
  function sendToAgent(text: string) {
    if (activeBot) {
      addBotTerminal(activeBot, activeBot.name, text);
    } else if (workspace) {
      addTerminalTab('claude', 'Claude', undefined, text);
    }
  }
  async function addBotAction(name: string, agent: string, templateId: string | null) {
    try {
      setBots(await addBot(name, agent, templateId));
      if (templateId) setAutomations(await loadAutomations());
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function updateBotAction(
    id: string,
    name: string,
    agent: string,
    avatar: string,
    outfit: string,
    project: string,
  ) {
    try {
      setBots(await updateBot(id, name, agent));
      setBots(await setBotLook(id, avatar, outfit));
      setBots(await setBotProject(id, project));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function saveBotSoul(text: string) {
    if (!activeBot) return;
    try {
      await saveBotFile(activeBot.id, 'SOUL.md', text);
      setBotFiles((f) => (f ? { ...f, soul: text } : f));
    } catch (e) {
      setError(String(e));
    }
  }
  async function addMemoryFactAction(text: string, date: string) {
    if (!activeBot) return;
    try {
      setMemoryFacts(await addBotMemoryFact(activeBot.id, text, date));
    } catch (e) {
      setError(String(e));
    }
  }
  async function addItemAction(title: string, body: string) {
    if (!activeBot) return;
    try {
      setBotItems(await addBotItem(activeBot.id, title, body, null));
      setItemCounts(await loadBotItemCounts());
    } catch (e) {
      setError(String(e));
    }
  }
  async function setSkillAction(id: string, enabled: boolean) {
    if (!activeBot) return;
    try {
      setBotSkills(await setBotSkill(activeBot.id, id, enabled));
    } catch (e) {
      setError(String(e));
    }
  }
  async function setItemStatusAction(id: string, status: string) {
    if (!activeBot) return;
    try {
      setBotItems(await setBotItemStatus(activeBot.id, id, status));
      setItemCounts(await loadBotItemCounts());
    } catch (e) {
      setError(String(e));
    }
  }
  async function forgetMemoryFactAction(text: string) {
    if (!activeBot) return;
    try {
      setMemoryFacts(await forgetBotMemoryFact(activeBot.id, text));
    } catch (e) {
      setError(String(e));
    }
  }
  async function selectBotChat(chatId: string) {
    if (!activeBot) return;
    setBotChats((c) => (c ? { ...c, active_chat_id: chatId } : c));
    try {
      setBotChats(await setActiveBotChat(activeBot.id, chatId));
    } catch (e) {
      setError(String(e));
    }
  }
  async function newBotChatAction() {
    if (!activeBot) return;
    try {
      setBotChats(await newBotChat(activeBot.id, ''));
    } catch (e) {
      setError(String(e));
    }
  }
  async function renameBotChatAction(chatId: string, title: string) {
    if (!activeBot) return;
    try {
      setBotChats(await renameBotChat(activeBot.id, chatId, title));
    } catch (e) {
      setError(String(e));
    }
  }
  async function deleteBotChatAction(chatId: string) {
    if (!activeBot) return;
    try {
      setBotChats(await deleteBotChat(activeBot.id, chatId));
    } catch (e) {
      setError(String(e));
    }
  }
  const markUnread = useCallback((botId: string) => {
    setUnread((list) => ({ ...list, [botId]: (list[botId] ?? 0) + 1 }));
  }, []);
  function sendBotNotification(botId: string, body: string) {
    if (!notifyEnabled) return;
    if (document.hasFocus()) return;
    const bot = botsRef.current.find((b) => b.id === botId);
    void notify(bot?.name ?? 'Whale bot', body).catch(() => {});
  }
  const clearUnread = useCallback((botId: string) => {
    setUnread((list) => {
      if (!list[botId]) return list;
      const next = { ...list };
      delete next[botId];
      return next;
    });
  }, []);
  const unreadTotal = Object.values(unread).reduce((sum, n) => sum + n, 0);
  useEffect(() => {
    const handle = onAutomationsChanged((auto) => {
      if (!auto.last_run_at) return;
      const seen =
        document.hasFocus() && chatOpenRef.current && activeBotIdRef.current === auto.bot_id;
      if (seen) return;
      markUnread(auto.bot_id);
      void loadBotChats(auto.bot_id)
        .then((chats) => {
          const chat =
            chats.chats.find((c) => c.id === chats.active_chat_id) ??
            chats.chats[chats.chats.length - 1];
          const last = [...(chat?.messages ?? [])].reverse().find((m) => m.role !== 'user');
          sendBotNotification(auto.bot_id, last?.text ?? 'The bot finished a run.');
        })
        .catch(() => {
          sendBotNotification(auto.bot_id, 'The bot has a new message.');
        });
    });
    return () => {
      void handle.then((unlisten) => unlisten()).catch(() => {});
    };
  }, [markUnread, notifyEnabled]);
  async function sendBotChatMessage(text: string) {
    if (!activeBot) return;
    const bot = activeBot;
    const chats = botChats;
    const chatId = chats?.active_chat_id ?? chats?.chats[0]?.id;
    if (!chatId) return;
    setChatBusy(true);
    try {
      let state = await addBotChatMessage(bot.id, chatId, 'user', text);
      setBotChats(state);
      const chat = state.chats.find((c) => c.id === chatId);
      const recent = (chat?.messages ?? [])
        .slice(-10)
        .map((m) => `${m.role === 'user' ? 'Owner' : bot.name}: ${m.text.replace(/\s+/g, ' ')}`)
        .join(' | ');
      const projectNote = bot.project ? ` The project folder is ${bot.project}.` : '';
      const skillNote =
        botSkills && botSkills.enabled.length > 0
          ? ' Use your skills in the skills folder when they fit.'
          : '';
      const prompt = `Bot chat "${chat?.title ?? 'Chat'}". Recent messages: ${recent}. You are ${bot.name}. Reply to the latest message as ${bot.name}.${projectNote}${skillNote} To ask your owner for a decision, add a line [[needs-you: short title | details]].`;
      try {
        const reply = await runAgentPrompt(bot.home, bot.agent, prompt);
        state = await addBotChatMessage(bot.id, chatId, 'assistant', reply);
      } catch (e) {
        state = await addBotChatMessage(bot.id, chatId, 'system', `Could not reply — ${String(e)}`);
      }
      setBotChats(state);
      const seen =
        document.hasFocus() && chatOpenRef.current && activeBotIdRef.current === bot.id;
      if (!seen) {
        markUnread(bot.id);
        const reply = [...state.chats.find((c) => c.id === chatId)?.messages ?? []]
          .reverse()
          .find((m) => m.role === 'assistant');
        sendBotNotification(bot.id, reply?.text ?? 'The bot replied.');
      }
      setItemCounts(await loadBotItemCounts());
      setBotItems(await loadBotItems(bot.id));
    } catch (e) {
      setError(String(e));
    } finally {
      setChatBusy(false);
    }
  }
  async function addHostAction(
    name: string,
    address: string,
    port: number,
    user: string,
    identity: string,
  ) {
    try {
      setHosts(await addHost(name, address, port, user, identity));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function updateHostAction(
    id: string,
    name: string,
    address: string,
    port: number,
    user: string,
    identity: string,
  ) {
    try {
      setHosts(await updateHost(id, name, address, port, user, identity));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function removeHostAction(id: string) {
    try {
      setHosts(await removeHost(id));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function connectHostAction(host: Host) {
    try {
      const command = await hostSshCommand(host.id);
      addHostTerminal(host, command);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function addGroupAction(
    name: string,
    members: string[],
    replyMode: string,
    remoteMembers: RemoteMember[],
  ) {
    try {
      setGroups(await addGroup(name, members, replyMode, remoteMembers));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function updateGroupAction(
    id: string,
    name: string,
    members: string[],
    replyMode: string,
    remoteMembers: RemoteMember[],
  ) {
    try {
      setGroups(await updateGroup(id, name, members, replyMode, remoteMembers));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function removeGroupAction(id: string) {
    try {
      setGroups(await removeGroup(id));
      if (activeGroup?.id === id) {
        setActiveGroup(null);
        setActiveThreadId(null);
      }
    } catch (e) {
      setError(String(e));
    }
  }
  async function createGroupThread(title: string) {
    if (!activeGroup) return;
    try {
      const list = await addGroupThread(activeGroup.id, title);
      setGroups(list);
      const updated = list.find((g) => g.id === activeGroup.id);
      const created = updated?.threads[updated.threads.length - 1];
      if (created) setActiveThreadId(created.id);
      setGroupNotice(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function removeGroupThreadAction(threadId: string) {
    if (!activeGroup) return;
    try {
      const list = await removeGroupThread(activeGroup.id, threadId);
      setGroups(list);
      if (activeThreadId === threadId) setActiveThreadId(null);
      setGroupMessages(await loadGroupMessages(activeGroup.id));
    } catch (e) {
      setError(String(e));
    }
  }
  function groupPrompt(group: Group, bot: Bot, history: GroupMessage[], threadTitle?: string): string {
    const names = group.members
      .map((id) => bots.find((b) => b.id === id)?.name)
      .filter(Boolean)
      .join(', ');
    const remoteNames = (group.remote_members ?? [])
      .map((r) => `${r.name} (${r.computer})`)
      .join(', ');
    const allNames = [names, remoteNames].filter(Boolean).join(', ');
    const recent = history
      .slice(-10)
      .map((m) => `${m.author_name || m.author}: ${m.text.replace(/\s+/g, ' ')}`)
      .join(' | ');
    const roomLabel = threadTitle
      ? `Group room "${group.name}" thread "${threadTitle}"`
      : `Group room "${group.name}"`;
    return `${roomLabel}. Members: ${allNames}. Recent messages: ${recent}. You are ${bot.name}. Reply to the latest message as ${bot.name}.`;
  }
  function remotePrompt(
    group: Group,
    member: RemoteMember,
    history: GroupMessage[],
    threadTitle?: string,
  ): string {
    const names = group.members
      .map((id) => bots.find((b) => b.id === id)?.name)
      .filter(Boolean)
      .join(', ');
    const remoteNames = (group.remote_members ?? [])
      .map((r) => `${r.name} (${r.computer})`)
      .join(', ');
    const allNames = [names, remoteNames].filter(Boolean).join(', ');
    const recent = history
      .slice(-10)
      .map((m) => `${m.author_name || m.author}: ${m.text.replace(/\s+/g, ' ')}`)
      .join(' | ');
    const roomLabel = threadTitle
      ? `Group room "${group.name}" thread "${threadTitle}"`
      : `Group room "${group.name}"`;
    return `${roomLabel}. Members: ${allNames}. Recent messages: ${recent}. You are ${member.name} on computer ${member.computer}. Reply to the latest message as ${member.name}.`;
  }
  async function sendGroupMessage(text: string) {
    if (!activeGroup) return;
    const group = activeGroup;
    const threadId = activeThreadId;
    const thread = threadId ? group.threads.find((t) => t.id === threadId) ?? null : null;
    try {
      const history = await addGroupMessage(group.id, 'owner', 'You', text, threadId);
      setGroupMessages(history);
      const lower = text.toLowerCase();
      const memberIds = thread ? thread.members : group.members;
      const targets = memberIds
        .map((id) => bots.find((b) => b.id === id))
        .filter((b): b is Bot => Boolean(b && b.enabled))
        .filter((b) =>
          group.reply_mode === 'mentions' ? lower.includes(`@${b.name.toLowerCase()}`) : true,
        );
      const remoteTargets = (group.remote_members ?? []).filter((r) =>
        group.reply_mode === 'mentions' ? lower.includes(`@${r.name.toLowerCase()}`) : true,
      );
      const paired = remoteTargets
        .map((member) => ({
          member,
          peer: (peerState?.peers ?? []).find((p) => p.id === member.peer_id),
        }))
        .filter((x): x is { member: RemoteMember; peer: Peer } => Boolean(x.peer));
      const unpaired = remoteTargets.filter((member) => !paired.some((x) => x.member.id === member.id));
      if (targets.length === 0 && paired.length === 0) {
        setGroupNotice('No enabled member matched. Start a bot, pair a computer, or mention one with @Name.');
        return;
      }
      setGroupBusy(true);
      setGroupNotice(`Waiting for ${targets.length + paired.length} member(s)…`);
      const names = [...targets.map((b) => b.name), ...paired.map((x) => x.member.name)];
      const results = await Promise.allSettled([
        ...targets.map(async (bot) => {
          const reply = await runAgentPrompt(
            bot.home,
            bot.agent,
            groupPrompt(group, bot, history, thread?.title),
          );
          await addGroupMessage(group.id, bot.id, bot.name, reply, threadId);
        }),
        ...paired.map(async ({ member, peer }) => {
          const reply = await runPeerPrompt(
            peer.id,
            member.agent,
            remotePrompt(group, member, history, thread?.title),
          );
          await addGroupMessage(group.id, `remote:${member.id}`, member.name, reply, threadId);
        }),
      ]);
      const failed: string[] = [];
      results.forEach((r, i) => {
        if (r.status === 'rejected') failed.push(`${names[i]}: ${String(r.reason)}`);
      });
      for (const f of failed) {
        await addGroupMessage(group.id, 'system', 'Room', `Could not reply — ${f}`, threadId).catch(() => {});
      }
      setGroupMessages(await loadGroupMessages(group.id));
      const parts: string[] = [];
      const ok = results.filter((r) => r.status === 'fulfilled').length;
      if (ok > 0) parts.push(`${ok} reply(s) posted.`);
      if (unpaired.length > 0) {
        parts.push(
          `Remote members not reached (no paired computer): ${unpaired.map((r) => r.name).join(', ')}.`,
        );
      }
      if (failed.length > 0) parts.push(`${failed.length} failed.`);
      setGroupNotice(parts.join(' ') || null);
    } catch (e) {
      setError(String(e));
    } finally {
      setGroupBusy(false);
    }
  }
  async function postBotReply(author: string, authorName: string, text: string) {
    if (!activeGroup) return;
    try {
      const history = await addGroupMessage(activeGroup.id, author, authorName, text, activeThreadId);
      setGroupMessages(history);
      setGroupNotice(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function toggleBotAction(id: string, enabled: boolean) {
    try {
      setBots(await setBotEnabled(id, enabled));
    } catch (e) {
      setError(String(e));
    }
  }
  async function removeBotAction(id: string) {
    try {
      setBots(await removeBot(id));
      if (activeBot?.id === id) setActiveBot(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function allowPeersAction(allow: boolean) {
    try {
      setPeerState(await setPeerAllow(allow));
    } catch (e) {
      setError(String(e));
    }
  }
  async function addPeerAction(name: string, address: string, port: number, token: string) {
    try {
      setPeerState(await addPeer(name, address, port, token));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function removePeerAction(id: string) {
    try {
      setPeerState(await removePeer(id));
    } catch (e) {
      setError(String(e));
    }
  }
  async function addAutomationAction(
    name: string,
    botId: string,
    prompt: string,
    everyMinutes: number,
    chatId: string | null,
  ) {
    try {
      setAutomations(await addAutomation(name, botId, prompt, everyMinutes, chatId));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function updateAutomationAction(
    id: string,
    name: string,
    botId: string,
    prompt: string,
    everyMinutes: number,
    chatId: string | null,
  ) {
    try {
      setAutomations(await updateAutomation(id, name, botId, prompt, everyMinutes, chatId));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function toggleAutomationAction(id: string, enabled: boolean) {
    try {
      setAutomations(await setAutomationEnabled(id, enabled));
    } catch (e) {
      setError(String(e));
    }
  }
  async function removeAutomationAction(id: string) {
    try {
      setAutomations(await removeAutomation(id));
    } catch (e) {
      setError(String(e));
    }
  }
  async function runAutomationAction(id: string) {
    try {
      const updated = await runAutomationNow(id);
      setAutomations((list) => list.map((a) => (a.id === updated.id ? updated : a)));
      if (activeBot && updated.bot_id === activeBot.id) {
        setBotChats(await loadBotChats(activeBot.id));
        setMemoryFacts(await loadBotMemory(activeBot.id));
      }
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  const [revealPath, setRevealPath] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocus, setSearchFocus] = useState(0);
  const [sidebarVisible, setSidebarVisible] = useState(() => localStorage.getItem('whale-sidebar') !== 'hidden');
  const [rightSidebarVisible, setRightSidebarVisible] = useState(() => localStorage.getItem('whale-right-sidebar') !== 'hidden');
  const [bottomVisible, setBottomVisible] = useState(() => localStorage.getItem('whale-bottom') !== 'hidden');
  const [bottomTab, setBottomTab] = useState<'terminal' | 'output' | 'problems' | 'git'>(() =>
    (localStorage.getItem('whale-bottom-tab') as 'terminal' | 'output' | 'problems' | 'git') || 'terminal',
  );
  useEffect(() => {
    localStorage.setItem('whale-bottom-tab', bottomTab);
  }, [bottomTab]);
  const [bottomHeight, setBottomHeight] = useState(() => {
    const v = parseInt(localStorage.getItem('whale-bottom-height') || '200', 10);
    return Number.isFinite(v) ? Math.min(400, Math.max(120, v)) : 200;
  });
  const [leftWidth, setLeftWidth] = useState(() => {
    const v = parseInt(localStorage.getItem('whale-left-width') || '260', 10);
    return Number.isFinite(v) ? Math.min(420, Math.max(180, v)) : 260;
  });
  const [rightWidth, setRightWidth] = useState(() => {
    const v = parseInt(localStorage.getItem('whale-right-width') || '260', 10);
    return Number.isFinite(v) ? Math.min(420, Math.max(180, v)) : 260;
  });
  useEffect(() => {
    localStorage.setItem('whale-bottom', bottomVisible ? 'visible' : 'hidden');
  }, [bottomVisible]);
  useEffect(() => {
    function onResize() {
      if (window.innerWidth < 1200) {
        setSidebarVisible(false);
        setRightSidebarVisible(false);
      }
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useEffect(() => {
    localStorage.setItem('whale-bottom-height', String(bottomHeight));
  }, [bottomHeight]);
  useEffect(() => {
    localStorage.setItem('whale-left-width', String(leftWidth));
  }, [leftWidth]);
  useEffect(() => {
    localStorage.setItem('whale-right-width', String(rightWidth));
  }, [rightWidth]);
  const [rightTab, setRightTab] = useState<
    'explorer' | 'search' | 'changes' | 'tasks' | 'context' | 'agent' | 'ports'
  >(() => {
    const saved = localStorage.getItem('whale-right-tab');
    if (saved === 'ports') return 'ports';
    return (
      (saved as 'explorer' | 'search' | 'changes' | 'tasks' | 'context' | 'agent') || 'explorer'
    );
  });
  useEffect(() => {
    localStorage.setItem('whale-right-tab', rightTab);
  }, [rightTab]);
  const [changesRefresh, setChangesRefresh] = useState(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  useEffect(() => {
    localStorage.setItem('whale-font', String(fontSize));
  }, [fontSize]);
  useEffect(() => {
    localStorage.setItem('whale-term-font', String(termFontSize));
  }, [termFontSize]);
  useEffect(() => {
    localStorage.setItem('whale-wordwrap', wordWrap ? 'on' : 'off');
  }, [wordWrap]);
  useEffect(() => {
    localStorage.setItem('whale-minimap', minimap ? 'on' : 'off');
  }, [minimap]);
  useEffect(() => {
    localStorage.setItem('whale-sidebar', sidebarVisible ? 'visible' : 'hidden');
  }, [sidebarVisible]);
  useEffect(() => {
    localStorage.setItem('whale-right-sidebar', rightSidebarVisible ? 'visible' : 'hidden');
  }, [rightSidebarVisible]);
  useEffect(() => {
    localStorage.setItem('whale-linenumbers', lineNumbers ? 'on' : 'off');
  }, [lineNumbers]);
  useEffect(() => {
    localStorage.setItem('whale-autosave', autoSave ? 'on' : 'off');
  }, [autoSave]);
  const nextTab = useRef(1);
  const editorsRef = useRef<Map<string, any>>(new Map());
  const closedTabsRef = useRef<Tab[]>([]);
  const nextPane = useRef(2);
  const restored = useRef(false);
  const refresh = useCallback(async (repo: string) => {
    try {
      const list = await listWorktrees(repo);
      setWorktrees((map) => ({ ...map, [repo]: list }));
    } catch (e) {
      setError(String(e));
    }
  }, []);
  const refreshBranches = useCallback(async (repo: string) => {
    try {
      const list = await gitBranches(repo);
      setBranches(list);
    } catch {
      setBranches([]);
    }
  }, []);
  useEffect(() => {
    void (async () => {
      try {
        const list = await loadRepos();
        setRepos(list);
        await Promise.all(list.map(refresh));
      } catch (e) {
        setError(String(e));
      }
      try {
        const saved = parseSession(await loadSession());
        if (saved) {
          setWorkspace(saved.workspace);
          setLayout(saved.layout);
          setActivePaneId(
            findPane(saved.layout, saved.activePaneId) ? saved.activePaneId : firstPaneId(saved.layout),
          );
          const counters = nextCounters(saved.layout);
          nextTab.current = counters.tab;
          nextPane.current = counters.pane;
        }
      } catch (e) {
        setError(String(e));
      }
      restored.current = true;
    })();
  }, [refresh]);
  useEffect(() => {
    if (!workspace) return;
    refreshBranches(workspace.wt.path);
  }, [workspace, refreshBranches]);
  useEffect(() => {
    void loadBots()
      .then(setBots)
      .catch((e) => setError(String(e)));
    void loadGroups()
      .then(setGroups)
      .catch((e) => setError(String(e)));
    void loadAutomations()
      .then(setAutomations)
      .catch((e) => setError(String(e)));
    void loadBotTemplates()
      .then(setBotTemplates)
      .catch((e) => setError(String(e)));
    void loadBotLooks()
      .then(setBotLooks)
      .catch((e) => setError(String(e)));
    void loadPeerState()
      .then(setPeerState)
      .catch((e) => setError(String(e)));
    void loadHosts()
      .then(setHosts)
      .catch((e) => setError(String(e)));
    void loadIntegrations()
      .then(setIntegrations)
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(() => {
    const pending = onAutomationsChanged((auto) => {
      void loadAutomations()
        .then(setAutomations)
        .catch(() => {});
      if (activeBot && auto.bot_id === activeBot.id) {
        void loadBotChats(activeBot.id)
          .then(setBotChats)
          .catch(() => {});
        void loadBotMemory(activeBot.id)
          .then(setMemoryFacts)
          .catch(() => {});
        void loadBotItems(activeBot.id)
          .then(setBotItems)
          .catch(() => {});
      }
      void loadBotItemCounts()
        .then(setItemCounts)
        .catch(() => {});
    });
    return () => {
      void pending.then((fn) => fn()).catch(() => {});
    };
  }, [activeBot]);
  useEffect(() => {
    void loadBotItemCounts()
      .then(setItemCounts)
      .catch(() => {});
  }, [bots]);
  useEffect(() => {
    if (!activeBot) return;
    const found = bots.find((b) => b.id === activeBot.id);
    if (!found) setActiveBot(null);
    else if (found !== activeBot) setActiveBot(found);
  }, [bots, activeBot]);
  useEffect(() => {
    if (!activeBot) {
      setBotFiles(null);
      setMemoryFacts([]);
      setBotItems([]);
      setBotSkills(null);
      setBotChats(null);
      setChatBusy(false);
      return;
    }
    let cancelled = false;
    getBotHome(activeBot.id)
      .then((home) => {
        if (!cancelled) setBotFiles({ soul: home.soul });
      })
      .catch((e) => setError(String(e)));
    loadBotMemory(activeBot.id)
      .then((facts) => {
        if (!cancelled) setMemoryFacts(facts);
      })
      .catch((e) => setError(String(e)));
    loadBotItems(activeBot.id)
      .then((list) => {
        if (!cancelled) setBotItems(list);
      })
      .catch((e) => setError(String(e)));
    loadBotSkills(activeBot.id)
      .then((list) => {
        if (!cancelled) setBotSkills(list);
      })
      .catch((e) => setError(String(e)));
    loadBotChats(activeBot.id)
      .then((chats) => {
        if (!cancelled) setBotChats(chats);
      })
      .catch((e) => setError(String(e)));
    return () => {
      cancelled = true;
    };
  }, [activeBot]);
  useEffect(() => {
    if (!activeGroup) return;
    const found = groups.find((g) => g.id === activeGroup.id);
    if (!found) setActiveGroup(null);
    else if (found !== activeGroup) setActiveGroup(found);
  }, [groups, activeGroup]);
  useEffect(() => {
    if (!activeGroup) {
      setActiveThreadId(null);
      setGroupMessages([]);
      setGroupNotice(null);
      return;
    }
    let cancelled = false;
    loadGroupMessages(activeGroup.id)
      .then((messages) => {
        if (!cancelled) setGroupMessages(messages);
      })
      .catch((e) => setError(String(e)));
    return () => {
      cancelled = true;
    };
  }, [activeGroup]);
  useEffect(() => {
    if (!restored.current) return;
    const timer = window.setTimeout(() => {
      const data = { version: 1, workspace, layout: sanitizeLayout(layout), activePaneId };
      void saveSession(data).catch((e) => setError(String(e)));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [workspace, layout, activePaneId]);
  useEffect(() => {
    if (!findPane(layout, activePaneId)) {
      setActivePaneId(firstPaneId(layout));
    }
  }, [layout, activePaneId]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== 'p') return;
      if (!workspace) return;
      event.preventDefault();
      event.stopPropagation();
      setQuickOpen(true);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [workspace]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== 'p') return;
      event.preventDefault();
      event.stopPropagation();
      setQuickOpen(false);
      setCommandOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'b' && !event.shiftKey) {
        event.preventDefault();
        setSidebarVisible((v) => !v);
      } else if (key === 'b' && event.shiftKey) {
        event.preventDefault();
        setRightSidebarVisible((v) => !v);
      } else if (key === 'j' || key === '`') {
        event.preventDefault();
        setBottomVisible((v) => !v);
      } else if (key === 'k') {
        event.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  async function pickRepo() {
    try {
      const dir = await open({ directory: true, multiple: false, title: 'Open a git repository' });
      if (typeof dir !== 'string') return;
      const list = await addRepo(dir);
      setRepos(list);
      for (const r of list) await refresh(r);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function forgetRepo(repo: string) {
    try {
      const list = await removeRepo(repo);
      setRepos(list);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }
  async function switchBranch(branch: string) {
    if (!workspace) return;
    setBusy(true);
    try {
      await gitCheckout(workspace.wt.path, branch);
      await refreshBranches(workspace.wt.path);
      await refresh(workspace.wt.path);
      const list = await listWorktrees(workspace.wt.path);
      const updated = list.find((w) => w.path === workspace.wt.path);
      if (updated) setWorkspace({ repo: workspace.repo, wt: updated });
      setError(null);
      setBusy(false);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }
  async function createBranch() {
    if (!workspace) return;
    const name = window.prompt('New branch name:', '');
    if (name === null) return;
    const branch = name.trim();
    if (!branch) return;
    setBusy(true);
    try {
      await gitCreateBranch(workspace.wt.path, branch);
      await refreshBranches(workspace.wt.path);
      await refresh(workspace.wt.path);
      const list = await listWorktrees(workspace.wt.path);
      const updated = list.find((w) => w.path === workspace.wt.path);
      if (updated) setWorkspace({ repo: workspace.repo, wt: updated });
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function deleteBranchPrompt() {
    if (!workspace) return;
    const name = window.prompt('Branch to delete:', '');
    if (name === null) return;
    const branch = name.trim();
    if (!branch) return;
    setBusy(true);
    try {
      await gitDeleteBranch(workspace.wt.path, branch);
      await refreshBranches(workspace.wt.path);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function newTabId(): string {
    return `t${nextTab.current++}`;
  }
  function focusTab(paneId: string, tabId: string) {
    setActivePaneId(paneId);
    setLayout((tree) => activateTabInPane(tree, paneId, tabId));
  }
  function addToActivePane(tab: Tab) {
    setLayout((tree) => addTab(tree, activePaneId, tab));
  }
  function addBrowserTab(url = '') {
    if (!workspace) return;
    let title = 'Browser';
    if (url) {
      try {
        title = new URL(url).host || 'Browser';
      } catch {
        title = 'Browser';
      }
    }
    addToActivePane({
      id: newTabId(),
      kind: 'browser',
      title,
      cwd: workspace.wt.path,
      worktreeKey: workspace.wt.path,
      url,
    });
  }
  function setTabUrl(tabId: string, url: string) {
    let title = 'Browser';
    try {
      title = new URL(url).host || 'Browser';
    } catch {
      title = 'Browser';
    }
    setLayout((tree) =>
      updateTab(tree, tabId, (t) => (t.kind === 'browser' ? { ...t, url, title } : t)),
    );
  }
  function addTerminalTab(startup?: string, title?: string, cwd?: string, initialInput?: string) {
    if (!workspace) return;
    addToActivePane({
      id: newTabId(),
      kind: 'terminal',
      title: title ?? 'Terminal',
      cwd: cwd ?? workspace.wt.path,
      worktreeKey: workspace.wt.path,
      startup,
      initialInput,
    });
  }
  function addHostTerminal(host: Host, command: string) {
    addToActivePane({
      id: newTabId(),
      kind: 'terminal',
      title: host.name,
      cwd: workspace?.wt.path ?? '',
      worktreeKey: workspace?.wt.path ?? 'ssh',
      startup: command,
    });
  }
  function addBotTerminal(bot: Bot, title: string, prompt: string) {
    addToActivePane({
      id: newTabId(),
      kind: 'terminal',
      title,
      cwd: bot.home,
      worktreeKey: bot.home,
      startup: bot.agent,
      initialInput: prompt,
    });
  }
  function splitActive(direction: 'row' | 'column') {
    if (!workspace) return;
    const paneId = `p${nextPane.current++}`;
    const cwd = workspace.wt.path;
    const tab: Tab = {
      id: newTabId(),
      kind: 'terminal',
      title: 'Terminal',
      cwd,
      worktreeKey: cwd,
    };
    const newPane = { ...makePane(paneId), tabs: [tab], activeTabId: tab.id };
    const splitId = `s-${paneId}`;
    setLayout((tree) => splitPane(tree, activePaneId, splitId, newPane, direction));
    setActivePaneId(paneId);
  }
  function openWorktree(repo: string, wt: Worktree) {
    setWorkspace({ repo, wt });
    setChangesRefresh((n) => n + 1);
    const existing = findTabBy(layout, (t) => t.kind === 'terminal' && t.worktreeKey === wt.path);
    if (existing) {
      focusTab(existing.paneId, existing.tab.id);
      return;
    }
    const name = basename(wt.path);
    const title = wt.branch ? (wt.isMain ? `${wt.branch} (main)` : wt.branch) : name;
    addToActivePane({ id: newTabId(), kind: 'terminal', title, cwd: wt.path, worktreeKey: wt.path });
  }
  function openEditor(path: string) {
    openEditorAt(path, 1);
  }
  function openEditorAt(path: string, line: number) {
    if (!workspace) return;
    const existing = findTabBy(layout, (t) => t.kind === 'editor' && t.path === path);
    if (existing) {
      const { paneId, tab } = existing;
      setActivePaneId(paneId);
      setLayout((tree) =>
        activateTabInPane(
          updateTab(tree, tab.id, (t) =>
            t.kind === 'editor' ? { ...t, line, lineKey: (t.lineKey ?? 0) + 1 } : t,
          ),
          paneId,
          tab.id,
        ),
      );
      setRevealPath(path);
      return;
    }
    addToActivePane({
      id: newTabId(),
      kind: 'editor',
      title: basename(path),
      cwd: workspace.wt.path,
      worktreeKey: workspace.wt.path,
      path,
      dirty: false,
      line,
      lineKey: 1,
    });
    setRevealPath(path);
  }
  function openDiff(path: string, staged: boolean) {
    if (!workspace) return;
    const existing = findTabBy(
      layout,
      (t) =>
        t.kind === 'diff' &&
        t.path === path &&
        t.staged === staged &&
        t.worktreeKey === workspace.wt.path,
    );
    if (existing) {
      focusTab(existing.paneId, existing.tab.id);
      return;
    }
    addToActivePane({
      id: newTabId(),
      kind: 'diff',
      title: `${basename(path)}${staged ? ' (staged)' : ''}`,
      cwd: workspace.wt.path,
      worktreeKey: workspace.wt.path,
      path,
      staged,
    });
  }
  function setTabDirty(tabId: string, dirty: boolean) {
    setLayout((tree) => updateTab(tree, tabId, (t) => (t.kind === 'editor' ? { ...t, dirty } : t)));
  }
  function closeTab(tabId: string) {
    const target = findTabBy(layout, (t) => t.id === tabId);
    if (target?.tab) {
      closedTabsRef.current = [target.tab, ...closedTabsRef.current].slice(0, 10);
    }
    if (target?.tab.kind === 'browser') {
      void browserClose(tabId).catch(() => {});
    }
    setLayout((tree) => removeTab(tree, tabId));
  }
  function closeOtherTabsAction(tabId: string) {
    const pane = findTab(layout, tabId)?.paneId;
    if (!pane) return;
    const targetPane = findPane(layout, pane);
    if (!targetPane) return;
    for (const t of targetPane.tabs) {
      if (t.id !== tabId && t.kind === 'browser') {
        void browserClose(t.id).catch(() => {});
      }
    }
    setLayout((tree) => closeOtherTabs(tree, tabId));
  }
  function closeTabsToRightAction(tabId: string) {
    const pane = findTab(layout, tabId)?.paneId;
    if (!pane) return;
    const targetPane = findPane(layout, pane);
    if (!targetPane) return;
    const index = targetPane.tabs.findIndex((t) => t.id === tabId);
    for (let i = index + 1; i < targetPane.tabs.length; i++) {
      const t = targetPane.tabs[i];
      if (t.kind === 'browser') void browserClose(t.id).catch(() => {});
    }
    setLayout((tree) => closeTabsToRight(tree, tabId));
  }
  function closeTabsToLeftAction(tabId: string) {
    const pane = findTab(layout, tabId)?.paneId;
    if (!pane) return;
    const targetPane = findPane(layout, pane);
    if (!targetPane) return;
    const index = targetPane.tabs.findIndex((t) => t.id === tabId);
    for (let i = 0; i < index; i++) {
      const t = targetPane.tabs[i];
      if (t.kind === 'browser') void browserClose(t.id).catch(() => {});
    }
    setLayout((tree) => closeTabsToLeft(tree, tabId));
  }
  function runPlugin(plugin: Plugin) {
    if (plugin.kind === 'url') {
      addBrowserTab(plugin.target);
      return;
    }
    addTerminalTab(plugin.target, plugin.name);
  }
  async function openBotHit(botId: string, chatId: string) {
    const bot = bots.find((b) => b.id === botId);
    if (!bot) {
      setError('That bot is gone.');
      return;
    }
    setActiveBot(bot);
    setChatOpen(true);
    clearUnread(bot.id);
    if (chatId) {
      try {
        setBotChats(await setActiveBotChat(bot.id, chatId));
      } catch (e) {
        setError(String(e));
      }
    }
  }
  function openGroupHit(groupId: string, threadId: string) {
    const group = groups.find((g) => g.id === groupId);
    if (!group) {
      setError('That room is gone.');
      return;
    }
    setActiveGroup(group);
    setActiveThreadId(threadId || null);
  }
  async function startIssueWorkspace(issue: Issue) {
    if (!workspace) return;
    const repo = workspace.repo;
    const ref = issue.reference.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const slug = branchSlug(issue.title).replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    const branch = `issue-${ref}${slug ? `-${slug}` : ''}`;
    const path = joinPath(folderOf(repo), `${basename(repo)}-${branchSlug(branch)}`);
    setBusy(true);
    try {
      const created = await createWorktree(repo, path, branch);
      await refresh(repo);
      openWorktree(repo, created);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function startCreate(repo: string) {
    setDraft({ repo, branch: '', path: joinPath(folderOf(repo), `${basename(repo)}-`) });
  }
  function updateDraftBranch(branch: string) {
    if (!draft) return;
    const repoName = basename(draft.repo);
    const parent = folderOf(draft.repo);
    setDraft({
      ...draft,
      branch,
      path: joinPath(parent, branch.trim() ? `${repoName}-${branchSlug(branch)}` : `${repoName}-`),
    });
  }
  async function submitDraft(event: React.FormEvent) {
    event.preventDefault();
    if (!draft || busy || !draft.branch.trim()) return;
    setBusy(true);
    try {
      const created = await createWorktree(draft.repo, draft.path, draft.branch);
      await refresh(draft.repo);
      setDraft(null);
      setError(null);
      openWorktree(draft.repo, created);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const commands = useMemo<Command[]>(() => {
    if (!workspace) return [];
    const pane = findPane(layout, activePaneId);
    const activeTabId = pane?.activeTabId ?? null;
    return [
      {
        id: 'find-chats',
        title: 'Search all bot chats and rooms',
        keywords: 'find history session conversation',
        run: () => setChatsOpen(true),
      },
      {
        id: 'terminal',
        title: 'New terminal',
        keywords: 'shell tab',
        run: () => addTerminalTab(undefined, 'Terminal'),
      },
      {
        id: 'claude',
        title: 'New Claude terminal',
        keywords: 'agent',
        run: () => addTerminalTab('claude', 'Claude'),
      },
      {
        id: 'codex',
        title: 'New Codex terminal',
        keywords: 'agent',
        run: () => addTerminalTab('codex', 'Codex'),
      },
      {
        id: 'browser',
        title: 'New browser pane',
        keywords: 'web url',
        run: addBrowserTab,
      },
      {
        id: 'quick-open',
        title: 'Open file…',
        hint: 'Ctrl+P',
        keywords: 'quick open find',
        run: () => setQuickOpen(true),
      },
      {
        id: 'search',
        title: 'Search in files',
        keywords: 'grep text find',
        run: () => setSearchFocus((n) => n + 1),
      },
      {
        id: 'split-row',
        title: 'Split pane right',
        keywords: 'vertical side by side',
        run: () => splitActive('row'),
      },
      {
        id: 'split-column',
        title: 'Split pane down',
        keywords: 'horizontal stacked',
        run: () => splitActive('column'),
      },
      {
        id: 'rename-tab',
        title: 'Rename active tab',
        keywords: 'rename tab title',
        run: () => {
          if (!activeTabId) return;
          const found = findTab(layout, activeTabId);
          const current = found?.tab.title ?? '';
          const next = window.prompt('New tab title:', current);
          if (next === null || next.trim() === '') return;
          setLayout((l) => renameTab(l, activeTabId, next.trim()));
        },
      },
      {
        id: 'close-tab',
        title: 'Close active tab',
        keywords: 'tab close',
        run: () => {
          if (activeTabId) closeTab(activeTabId);
        },
      },
      {
        id: 'close-other-tabs',
        title: 'Close other tabs',
        keywords: 'tab close others',
        run: () => {
          if (activeTabId) closeOtherTabsAction(activeTabId);
        },
      },
      {
        id: 'close-tabs-left',
        title: 'Close tabs to the left',
        keywords: 'close tabs left',
        run: () => {
          if (activeTabId) closeTabsToLeftAction(activeTabId);
        },
      },
      {
        id: 'duplicate-tab',
        title: 'Duplicate active tab',
        keywords: 'duplicate clone tab',
        run: () => {
          if (!activeTabId) return;
          const tab = findTab(layout, activeTabId)?.tab;
          if (!tab) return;
          if (tab.kind === 'terminal') {
            addTerminalTab(undefined, tab.title);
          } else if (tab.kind === 'editor') {
            openEditorAt(tab.path, 1);
          } else if (tab.kind === 'browser') {
            addBrowserTab();
          }
        },
      },
      {
        id: 'close-tabs-right',
        title: 'Close tabs to the right',
        keywords: 'tab close right',
        run: () => {
          if (activeTabId) closeTabsToRightAction(activeTabId);
        },
      },
      {
        id: 'goto-line',
        title: 'Go to Line',
        keywords: 'line jump go',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          if (editor) editor.trigger('whale', 'editor.action.gotoLine', {});
        },
      },
      {
        id: 'find-in-file',
        title: 'Find in File',
        keywords: 'find search text',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          if (editor) editor.trigger('whale', 'actions.find', {});
        },
      },
      {
        id: 'toggle-always-on-top',
        title: 'Toggle always on top',
        keywords: 'always on top window pin',
        run: () => {
          const win = getCurrentWindow();
          win.isAlwaysOnTop().then((v) => win.setAlwaysOnTop(!v));
        },
      },
      {
        id: 'toggle-fullscreen',
        title: 'Toggle fullscreen',
        keywords: 'fullscreen maximize window',
        run: () => {
          if (document.fullscreenElement) {
            void document.exitFullscreen();
          } else {
            void document.documentElement.requestFullscreen();
          }
        },
      },
      {
        id: 'toggle-sidebar',
        title: 'Toggle sidebar',
        keywords: 'sidebar panel toggle',
        run: () => setSidebarVisible((v) => !v),
      },
      {
        id: 'toggle-right-sidebar',
        title: 'Toggle right sidebar',
        keywords: 'right sidebar panel toggle explorer',
        run: () => setRightSidebarVisible((v) => !v),
      },
      {
        id: 'settings',
        title: 'Settings',
        keywords: 'preferences font size',
        run: () => setSettingsOpen(true),
      },
      {
        id: 'font-increase',
        title: 'Increase editor font size',
        keywords: 'font size bigger',
        run: () => setFontSize((s) => Math.min(24, s + 1)),
      },
      {
        id: 'font-decrease',
        title: 'Decrease editor font size',
        keywords: 'font size smaller',
        run: () => setFontSize((s) => Math.max(10, s - 1)),
      },
      {
        id: 'toggle-wordwrap',
        title: 'Toggle word wrap',
        keywords: 'wrap lines editor',
        run: () => setWordWrap((w) => !w),
      },
      {
        id: 'toggle-minimap',
        title: 'Toggle minimap',
        keywords: 'minimap overview code',
        run: () => setMinimap((m) => !m),
      },
      {
        id: 'toggle-linenumbers',
        title: 'Toggle line numbers',
        keywords: 'line numbers editor',
        run: () => setLineNumbers((n) => !n),
      },
      {
        id: 'toggle-autosave',
        title: 'Toggle auto save',
        keywords: 'auto save editor',
        run: () => setAutoSave((s) => !s),
      },
      {
        id: 'blame-file',
        title: 'Blame active file',
        keywords: 'blame git author',
        run: () => {
          if (!activeTabId) return;
          const tab = findTab(layout, activeTabId)?.tab;
          if (tab?.kind === 'editor') setBlamePath(tab.path);
        },
      },
      {
        id: 'file-history',
        title: 'History of active file',
        keywords: 'history log file commits',
        run: () => {
          if (!activeTabId) return;
          const tab = findTab(layout, activeTabId)?.tab;
          if (tab?.kind === 'editor') {
            setLogPath(tab.path);
            setLogOpen(false);
          }
        },
      },
      {
        id: 'search-selection',
        title: 'Search selection in files',
        keywords: 'search selection selected text',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          const sel = editor?.getSelection?.();
          const model = editor?.getModel?.();
          if (!sel || !model) return;
          const text = model.getValueInRange(sel).trim();
          if (!text) return;
          setSearchQuery(text);
          setSearchFocus((n) => n + 1);
        },
      },
      {
        id: 'restart-terminal',
        title: 'Restart terminal',
        keywords: 'terminal restart shell',
        run: () => {
          if (!workspace || !activeTabId) return;
          const found = findTab(layout, activeTabId);
          if (!found || found.tab.kind !== 'terminal') return;
          const cwd = found.tab.cwd;
          void browserClose(found.tab.id).catch(() => {});
          setLayout((tree) => removeTab(tree, found.tab.id));
          // Add new terminal after a tick to ensure pane is cleared
          setTimeout(() => {
            addToActivePane({
              id: newTabId(),
              kind: 'terminal',
              title: 'Terminal',
              cwd,
              worktreeKey: workspace.wt.path,
            });
          }, 0);
        },
      },
      {
        id: 'toggle-linehighlight',
        title: 'Toggle line highlight',
        keywords: 'line highlight cursor',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          if (!editor) return;
          const current = editor.getOption('renderLineHighlight') as string;
          editor.updateOptions({ renderLineHighlight: current === 'none' ? 'line' : 'none' });
        },
      },
      {
        id: 'toggle-whitespace',
        title: 'Toggle render whitespace',
        keywords: 'whitespace spaces render',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          if (!editor) return;
          const current = editor.getOption('renderWhitespace') as string;
          editor.updateOptions({ renderWhitespace: current === 'none' ? 'all' : 'none' });
        },
      },
      {
        id: 'toggle-whitespace',
        title: 'Toggle render whitespace',
        keywords: 'whitespace spaces render',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          if (!editor) return;
          const current = editor.getOption('renderWhitespace') as string;
          editor.updateOptions({ renderWhitespace: current === 'none' ? 'all' : 'none' });
        },
      },
      {
        id: 'toggle-whitespace',
        title: 'Toggle render whitespace',
        keywords: 'whitespace spaces render',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          if (!editor) return;
          const current = editor.getOption('renderWhitespace') as string;
          editor.updateOptions({ renderWhitespace: current === 'none' ? 'all' : 'none' });
        },
      },
      {
        id: 'toggle-readonly',
        title: 'Toggle read-only',
        keywords: 'readonly read only edit',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          if (!editor) return;
          const current = editor.getOption('readOnly') as boolean;
          editor.updateOptions({ readOnly: !current });
        },
      },
      {
        id: 'copy-path',
        title: 'Copy active file path',
        keywords: 'copy path clipboard',
        run: () => {
          if (!activeTabId) return;
          const tab = findTab(layout, activeTabId)?.tab;
          if (tab && (tab.kind === 'editor' || tab.kind === 'diff')) {
            void navigator.clipboard.writeText(tab.path);
          }
        },
      },
      {
        id: 'format-document',
        title: 'Format document',
        keywords: 'format prettier document',
        run: () => {
          const editor = activeTabId ? editorsRef.current.get(activeTabId) : null;
          if (editor) editor.trigger('whale', 'editor.action.formatDocument', {});
        },
      },
      {
        id: 'agent-chat',
        title: 'Open agent chat',
        keywords: 'chat agent claude codex',
        run: () => {
          setActiveBot(null);
          setChatOpen(true);
        },
      },
      {
        id: 'clear-terminal',
        title: 'Clear terminal',
        keywords: 'clear screen terminal',
        run: () => {
          if (!activeTabId) return;
          const tab = findTab(layout, activeTabId)?.tab;
          if (tab?.kind === 'terminal') void terminalWrite(tab.id, 'clear\r');
        },
      },
      {
        id: 'create-branch',
        title: 'Create branch',
        keywords: 'git branch create checkout',
        run: () => {
          void createBranch();
        },
      },
      {
        id: 'delete-branch',
        title: 'Delete branch',
        keywords: 'git branch delete remove',
        run: () => {
          void deleteBranchPrompt();
        },
      },
      {
        id: 'reopen-closed-tab',
        title: 'Reopen closed tab',
        keywords: 'reopen closed tab undo',
        run: () => {
          const tab = closedTabsRef.current.shift();
          if (!tab || !workspace) return;
          addToActivePane({ ...tab, id: newTabId() });
        },
      },
      {
        id: 'close-all-tabs',
        title: 'Close all tabs',
        keywords: 'close tabs all',
        run: () => {
          function collectPanes(node: LayoutNode): PaneNode[] {
            if (node.kind === 'pane') return [node];
            return [...collectPanes(node.first), ...collectPanes(node.second)];
          }
          const panes = collectPanes(layout);
          for (const pane of panes) {
            for (const tab of pane.tabs) {
              if (tab.kind === 'browser') void browserClose(tab.id);
            }
          }
          function clearNode(node: LayoutNode): LayoutNode {
            if (node.kind === 'pane') return { ...node, tabs: [], activeTabId: null };
            return { ...node, first: clearNode(node.first), second: clearNode(node.second) };
          }
          setLayout(clearNode(layout));
        },
      },
      ...plugins.map((plugin) => ({
        id: `plugin-${plugin.id}`,
        title: plugin.description ? `${plugin.name} — ${plugin.description}` : plugin.name,
        keywords: `plugin ${plugin.keywords} ${plugin.kind}`,
        run: () => runPlugin(plugin),
      })),
    ];
  }, [
    workspace,
    layout,
    activePaneId,
    fontSize,
    wordWrap,
    minimap,
    lineNumbers,
    autoSave,
    plugins,
  ]);
  const hasTabs = countTabs(layout) > 0;
  const activePane = findPane(layout, activePaneId);
  const activeTabId = activePane?.activeTabId ?? null;
  const activeTab = activeTabId ? findTab(layout, activeTabId)?.tab ?? null : null;
  useEffect(() => {
    setCursorPos(null);
  }, [activeTabId]);
  const [activity, setActivity] = useState<'workspace' | 'agents'>(() =>
    (localStorage.getItem('whale-activity') as 'workspace' | 'agents') || 'workspace',
  );
  useEffect(() => {
    localStorage.setItem('whale-activity', activity);
  }, [activity]);
  return (
    <div
      className="app"
      style={{
        gridTemplateColumns: `var(--rail-width) ${sidebarVisible ? `${leftWidth}px` : '0px'} minmax(0, 1fr) ${rightSidebarVisible ? `${rightWidth}px` : '0px'}`,
        gridTemplateRows: bottomVisible ? `36px minmax(0, 1fr) ${bottomHeight}px 24px` : `36px minmax(0, 1fr) 24px`,
      }}
    >
      <header className="titlebar">
        <div className="tb-left">
          <span className="tb-logo" title="Whale">
            <PromptMark size={17} />
          </span>
          <span className="tb-name">whale</span>
          <span className="tb-sep" />
          <button
            className={`tb-icon ${sidebarVisible ? 'active' : ''}`}
            title="Toggle left sidebar (Ctrl+B)"
            onClick={() => setSidebarVisible((v) => !v)}
          >
            <IconPanelLeft size={15} />
          </button>
          {workspace && (
            <span className="tb-path" title={workspace.wt.path}>
              <span className="tb-repo">{basename(workspace.repo)}</span>
              <span className="tb-slash">/</span>
              <span className="tb-branch">
                <IconBranch size={12} />
                {workspace.wt.branch ?? basename(workspace.wt.path)}
              </span>
            </span>
          )}
        </div>
        <div className="tb-right">
          <span className={`tb-online ${bots.some((b) => b.enabled) ? 'on' : ''}`}>
            <span className="dot" />
            {bots.filter((b) => b.enabled).length} agents
          </span>
          <span className="tb-sep" />
          <button className="tb-icon" title="Search in files (Ctrl+Shift+F)" onClick={() => setSearchFocus((n) => n + 1)}>
            <IconSearch size={15} />
          </button>
          <button className="tb-icon" title="Command palette (Ctrl+Shift+P)" onClick={() => setCommandOpen(true)}>
            <IconCommand size={15} />
          </button>
          <button
            className={`tb-icon ${rightSidebarVisible ? 'active' : ''}`}
            title="Toggle right sidebar"
            onClick={() => setRightSidebarVisible((v) => !v)}
          >
            <IconPanelRight size={15} />
          </button>
          <button className="tb-icon" title="Settings" onClick={() => setSettingsOpen(true)}>
            <IconSliders size={15} />
          </button>
        </div>
      </header>
      <nav className="rail">
        <button
          className={`rail-btn ${activity === 'workspace' ? 'active' : ''}`}
          title="Workspace"
          onClick={() => {
            setActivity('workspace');
            setSidebarVisible(true);
          }}
        >
          <IconLayers size={18} />
        </button>
        <button
          className={`rail-btn ${activity === 'agents' ? 'active' : ''}`}
          title="Agents"
          onClick={() => {
            setActivity('agents');
            setSidebarVisible(true);
          }}
        >
          <IconBot size={18} />
        </button>
        <span className="rail-spacer" />
        <button
          className="rail-btn"
          title={
            unreadTotal > 0
              ? `${unreadTotal} new repl${unreadTotal === 1 ? 'y' : 'ies'}`
              : `${bots.filter((b) => b.enabled).length} agents online`
          }
          onClick={() => {
            setActivity('agents');
            setSidebarVisible(true);
          }}
        >
          <IconBell size={18} />
          {unreadTotal > 0 && <span className="unread-dot" />}
        </button>
      </nav>
      {sidebarVisible && (
      <aside className="sidebar left">
        {activity === 'workspace' && (
          <>
            <button className="primary open-repo" onClick={pickRepo}>
              <IconSearch size={13} /> Open repository
            </button>
          </>
        )}

        {activity === 'workspace' && (
        <div className="section">
          <div className="section-title">Worktrees</div>
          {repos.length === 0 && <p className="hint">No repositories yet. Add a git repository to start.</p>}
          {repos.map((repo) => (
            <section key={repo} className="repo">
              <header className="repo-head">
                <span className="repo-name" title={repo}>
                  {basename(repo)}
                </span>
                <button className="icon" title="Remove from list" onClick={() => forgetRepo(repo)}>
                  ×
                </button>
              </header>
              {(worktrees[repo] ?? []).map((wt) => (
                <button
                  key={wt.path}
                  className={`wt ${workspace?.wt.path === wt.path ? 'active' : ''}`}
                  title={wt.path}
                  onClick={() => openWorktree(repo, wt)}
                >
                  {wt.isGit ? (
                    <span className="wt-branch">
                      {wt.branch ?? (wt.isDetached ? 'detached HEAD' : wt.isBare ? 'bare' : 'worktree')}
                    </span>
                  ) : (
                    <span className="wt-folder">📁</span>
                  )}
                  <span className="wt-path">{basename(wt.path)}</span>
                </button>
              ))}
              {(worktrees[repo] ?? []).some((w) => w.isGit) && (draft?.repo === repo ? (
                <form className="create" onSubmit={submitDraft}>
                  <input
                    autoFocus
                    placeholder="new branch name"
                    value={draft.branch}
                    disabled={busy}
                    onChange={(e) => updateDraftBranch(e.target.value)}
                  />
                  <input
                    placeholder="folder path"
                    value={draft.path}
                    disabled={busy}
                    onChange={(e) => setDraft({ ...draft, path: e.target.value })}
                  />
                  <div className="row">
                    <button type="submit" className="primary" disabled={busy || !draft.branch.trim()}>
                      {busy ? 'Creating…' : 'Create'}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setDraft(null)}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <button className="ghost" onClick={() => startCreate(repo)}>
                  + New worktree
                </button>
              ))}
            </section>
          ))}
        </div>
        )}
        {activity === 'agents' && (
          <>
            <div className="section">
              <div className="section-title">Agents</div>
              <AgentsSidebar
                bots={bots}
                itemCounts={itemCounts}
                templates={botTemplates}
                looks={botLooks}
                activeBotId={activeBot?.id ?? null}
                onAdd={addBotAction}
                onUpdate={updateBotAction}
                onToggle={toggleBotAction}
                onRemove={removeBotAction}
                onOpen={(bot) => {
                  setActiveBot(bot);
                  setChatOpen(true);
                  clearUnread(bot.id);
                }}
                onRunTask={(task) => addTerminalTab(task.command, task.name, workspace?.wt.path)}
                automations={automations}
                unread={unread}
                hosts={hosts}
                onAddHost={addHostAction}
                onUpdateHost={updateHostAction}
                onRemoveHost={removeHostAction}
                onConnectHost={(host) => void connectHostAction(host)}
                onAddAutomation={addAutomationAction}
                onToggleAutomation={toggleAutomationAction}
                onRemoveAutomation={removeAutomationAction}
                onRunAutomation={runAutomationAction}
              onOpenGroup={(group) => { setActiveGroup(group); setActiveThreadId(null); }}
              groups={groups}
              />
            </div>
          </>
        )}
        <div
          className="resize-handle resize-handle-v"
          onMouseDown={(e) => {
            e.preventDefault();
            const startX = e.clientX;
            const startW = leftWidth;
            function onMove(ev: MouseEvent) {
              setLeftWidth(Math.min(420, Math.max(180, startW + (ev.clientX - startX))));
            }
            function onUp() {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
            }
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
          }}
        />
            </aside>
      )}
      <main className="main">
        <div className="toolbar">
          <div className="toolbar-branch">
            <span className="prompt-mark">❯</span>
            {workspace && branches.length > 0 ? (
              <select
                className="branch-select"
                value={branches.find((b) => b.current)?.name ?? ''}
                onChange={(e) => switchBranch(e.target.value)}
                disabled={busy}
              >
                {branches.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name}{b.current ? ' (current)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="toolbar-title" title={workspace?.wt.path}>
                {workspace ? workspace.wt.branch ?? basename(workspace.wt.path) : 'no worktree selected'}
              </span>
            )}
            {workspace && branches.length > 0 && (
              <span className="toolbar-branch-actions">
                <button className="icon" disabled={busy} title="Create branch" onClick={() => void createBranch()}>
                  +
                </button>
                <button className="icon" disabled={busy} title="Delete branch" onClick={() => void deleteBranchPrompt()}>
                  ×
                </button>
              </span>
            )}
          </div>
          <div className="toolbar-actions">
            <button className="cmd-btn" disabled={!workspace} title="Quick open (Ctrl+P)" onClick={() => setQuickOpen(true)}>
              <IconSearch size={13} /> open
            </button>
            <button className="cmd-btn" title="Command palette (Ctrl+Shift+P)" onClick={() => setCommandOpen(true)}>
              <IconCommand size={13} /> cmd
            </button>
            <span className="toolbar-sep" />
            <button className="cmd-btn icon-only" disabled={!workspace} title="Split side by side" onClick={() => splitActive('row')}>
              <IconSplitRow size={14} />
            </button>
            <button className="cmd-btn icon-only" disabled={!workspace} title="Split stacked" onClick={() => splitActive('column')}>
              <IconSplitColumn size={14} />
            </button>
            <span className="toolbar-sep" />
            <button className="cmd-btn" disabled={!workspace} title="New terminal" onClick={() => addTerminalTab(undefined, 'Terminal')}>
              <IconTerminal size={13} /> terminal
            </button>
            {AGENTS.map((agent) => (
              <button key={agent.id} className="cmd-btn" disabled={!workspace} onClick={() => addTerminalTab(agent.command, agent.label)}>
                {agent.label.toLowerCase()}
              </button>
            ))}
            <button className="cmd-btn" disabled={!workspace} title="Open a browser pane" onClick={() => addBrowserTab()}>
              <IconGlobe size={13} /> browser
            </button>
            <button className="cmd-btn" disabled={!workspace} title="Open agent chat" onClick={() => { setActiveBot(null); setChatOpen(true); }}>
              <IconChat size={13} /> chat
            </button>
            <span className="toolbar-sep" />
            <button className="cmd-btn" title="Search all bot chats and rooms" onClick={() => setChatsOpen(true)}>
              <IconSearch size={13} /> find
            </button>
            <button className="cmd-btn" title="GitHub and Linear issues" onClick={() => setIssuesOpen(true)}>
              <IconListChecks size={13} /> issues
            </button>
            <button className="cmd-btn" disabled={!workspace} title="Commit history" onClick={() => { setLogPath(null); setLogOpen(true); }}>
              log
            </button>
          </div>
        </div>
        {error && (
          <div className="error" title="Click to dismiss" onClick={() => setError(null)}>
            {error}
          </div>
        )}
        <div className="panes">
          {!hasTabs ? (
            <div className="empty">
              <span className="empty-mark">
                <PromptMark size={30} />
              </span>
              <h1>whale</h1>
              <p>
                <span className="prompt-mark">❯</span> open a repository, pick a worktree to start
              </p>
            </div>
          ) : (
            <PanesView
              tree={layout}
              activePaneId={activePaneId}
              actions={{
                activatePane: setActivePaneId,
                activateTab: focusTab,
                closeTab,
                moveTab: (tabId, beforeTabId) => setLayout((tree) => moveTab(tree, tabId, beforeTabId)),
                moveTabToPane: (tabId, targetPaneId, beforeTabId) =>
                  setLayout((tree) => moveTabToPane(tree, tabId, targetPaneId, beforeTabId)),
                setRatio: (splitId, ratio) => setLayout((tree) => setSplitRatio(tree, splitId, ratio)),
                renderTab: (tab, active) => (
                  <>
                    {tab.kind === 'terminal' && (
                      <TerminalView id={tab.id} cwd={tab.cwd} active={active} fontSize={termFontSize} startup={tab.startup} initialInput={tab.initialInput} />
                    )}
                    {tab.kind === 'editor' && (
                      <EditorView
                        path={tab.path}
                        active={active}
                        tabId={tab.id}
                        fontSize={fontSize}
                        wordWrap={wordWrap}
                        minimap={minimap}
                        lineNumbers={lineNumbers}
                        autoSave={autoSave}
                        revealLine={tab.line}
                        revealKey={tab.lineKey}
                        onDirtyChange={(dirty) => setTabDirty(tab.id, dirty)}
                        onEditorReady={(editor) => {
                          if (editor) editorsRef.current.set(tab.id, editor);
                          else editorsRef.current.delete(tab.id);
                        }}
                        onCursorChange={(line, column) => setCursorPos({ line, column })}
                      />
                    )}
                    {tab.kind === 'diff' && (
                      <DiffView cwd={tab.cwd} path={tab.path} staged={tab.staged} active={active} />
                    )}
                    {tab.kind === 'browser' && (
                      <BrowserView
                        id={tab.id}
                        initialUrl={tab.url}
                        visible={active && !quickOpen && !commandOpen}
                        onUrlChange={(url) => setTabUrl(tab.id, url)}
                      />
                    )}
                  </>
                ),
              }}
            />
          )}
        </div>
      </main>
      <footer className="statusbar">
        <div className="status-left">
          {workspace ? (
            <span className="status-chip" title={workspace.wt.path}>
              <IconBranch size={11} />
              {workspace.wt.branch ?? basename(workspace.wt.path)}
            </span>
          ) : (
            <span className="status-chip dim">no workspace</span>
          )}
          <span className={`status-chip ${bots.some((b) => b.enabled) ? 'ok' : 'dim'}`}>
            <span className="dot" />
            {bots.filter((b) => b.enabled).length} agents
          </span>
          {activeTab?.kind === 'editor' && cursorPos && (
            <span className="status-chip dim">
              {cursorPos.line}:{cursorPos.column}
            </span>
          )}
          {activeTab?.kind === 'editor' && <span className="status-chip dim">{languageFor(activeTab.path)}</span>}
          {activeTab?.kind === 'editor' && <span className="status-chip dim">utf-8</span>}
          {activeTab?.kind === 'editor' && activeTab.dirty && (
            <span className="status-chip warn">● modified</span>
          )}
          {activeTab?.kind === 'editor' && autoSave && <span className="status-chip dim">auto-save</span>}
          {!activeTab && <span className="status-chip dim">ready</span>}
        </div>
        <div className="status-right">
          <span className="status-chip dim">Ctrl+P open</span>
          <span className="status-chip dim">Ctrl+Shift+P cmd</span>
        </div>
      </footer>
      {bottomVisible && (
        <section className="bottom-panel">
          <div
            className="resize-handle resize-handle-h"
            onMouseDown={(e) => {
              e.preventDefault();
              const startY = e.clientY;
              const startH = bottomHeight;
              function onMove(ev: MouseEvent) {
                setBottomHeight(Math.min(400, Math.max(120, startH - (ev.clientY - startY))));
              }
              function onUp() {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
              }
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
          />
          <div className="bottom-tabs">
            {(['terminal', 'output', 'problems', 'git'] as const).map((t) => (
              <button
                key={t}
                className={`bottom-tab ${bottomTab === t ? 'active' : ''}`}
                onClick={() => setBottomTab(t)}
              >
                {t}
              </button>
            ))}
            <span style={{ flex: 1 }} />
            <button className="icon" title="Close bottom panel" onClick={() => setBottomVisible(false)}>
              ×
            </button>
          </div>
          <div className="bottom-body">
            {bottomTab === 'terminal' &&
              (workspace ? (
                <TerminalView id="bottom-term" cwd={workspace.wt.path} active={true} fontSize={termFontSize} />
              ) : (
                <div className="pane-empty">Open a repository to use the terminal.</div>
              ))}
            {bottomTab === 'output' && <div className="pane-empty">No output yet.</div>}
            {bottomTab === 'problems' && <div className="pane-empty">No problems detected.</div>}
            {bottomTab === 'git' &&
              (workspace ? (
                <Changes
                  worktree={workspace.wt.path}
                  isGit={workspace.wt.isGit}
                  refreshSignal={changesRefresh}
                  onOpenDiff={openDiff}
                  onOpenFile={openEditor}
                />
              ) : (
                <div className="pane-empty">Open a repository.</div>
              ))}
          </div>
        </section>
      )}
      {rightSidebarVisible && (
        <aside className="sidebar right">
          {workspace ? (
            <>
              <div className="right-tabs">
                {(['explorer', 'search', 'changes', 'tasks', 'context', 'agent', 'ports'] as const).map((t) => (
                  <button
                    key={t}
                    className={`right-tab ${rightTab === t ? 'active' : ''}`}
                    onClick={() => setRightTab(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {rightTab === 'explorer' && (
                <div className="section">
                  <div className="section-title">
                    Explorer <span className="section-sub">{basename(workspace.wt.path)}</span>
                  </div>
                  <Explorer root={workspace.wt.path} onOpenFile={openEditor} revealPath={revealPath} />
                </div>
              )}
              {rightTab === 'search' && (
                <div className="section">
                  <div className="section-title">Search</div>
                  <SearchPanel
                    worktree={workspace.wt.path}
                    focusSignal={searchFocus}
                    initialQuery={searchQuery}
                    onOpenHit={(path, line) => openEditorAt(path, line)}
                  />
                </div>
              )}
              {rightTab === 'changes' && (
                <div className="section">
                  <div className="section-title">Changes</div>
                  <Changes
                    worktree={workspace.wt.path}
                    isGit={workspace.wt.isGit}
                    refreshSignal={changesRefresh}
                    onOpenDiff={openDiff}
                    onOpenFile={openEditor}
                  />
                </div>
              )}
              {rightTab === 'tasks' && (
                <div className="section">
                  <div className="section-title">Tasks</div>
                  <Tasks
                    worktree={workspace.wt.path}
                    onRun={(task) => addTerminalTab(task.command, task.name, workspace.wt.path)}
                  />
                </div>
              )}
              {rightTab === 'context' && (
                <div className="section">
                  <div className="section-title">Context</div>
                  <div className="panel-muted">Project: {basename(workspace.repo)}</div>
                  <div className="panel-muted">Worktree: {workspace.wt.path}</div>
                  <div className="panel-muted">Branch: {workspace.wt.branch ?? 'detached'}</div>
                </div>
              )}
              {rightTab === 'ports' && (
                <div className="section">
                  <div className="section-title">Ports</div>
                  <Ports onOpen={(url) => addBrowserTab(url)} />
                </div>
              )}
              {rightTab === 'agent' && (
                <div className="section">
                  <div className="section-title">Agent details</div>
                  {activeBot ? (
                    <>
                      <div className="panel-muted">Name: {activeBot.name}</div>
                      <div className="panel-muted">Agent: {activeBot.agent}</div>
                      <div className="panel-muted">Project: {activeBot.project || activeBot.folder}</div>
                      <div className="panel-muted">Status: {activeBot.enabled ? 'running' : 'paused'}</div>
                    </>
                  ) : (
                    <div className="panel-muted">Select a bot to see details.</div>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <p className="hint">Open a repository to see explorer, search, changes and tasks.</p>
              <div className="section">
                <div className="section-title">Ports</div>
                <Ports onOpen={(url) => addBrowserTab(url)} />
              </div>
            </>
          )}
        <div
          className="resize-handle resize-handle-v resize-handle-left"
          onMouseDown={(e) => {
            e.preventDefault();
            const startX = e.clientX;
            const startW = rightWidth;
            function onMove(ev: MouseEvent) {
              setRightWidth(Math.min(420, Math.max(180, startW - (ev.clientX - startX))));
            }
            function onUp() {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
            }
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
          }}
        />
        </aside>
      )}
      {quickOpen && workspace && (
        <QuickOpen
          worktree={workspace.wt.path}
          onPick={(rel) => {
            setQuickOpen(false);
            openEditor(joinPath(workspace.wt.path, rel));
          }}
          onClose={() => setQuickOpen(false)}
        />
      )}
      {commandOpen && <CommandPalette commands={commands} onClose={() => setCommandOpen(false)} />}
      {settingsOpen && (
        <Settings
          fontSize={fontSize}
          termFontSize={termFontSize}
          onFontSize={setFontSize}
          onTermFontSize={setTermFontSize}
          notifyEnabled={notifyEnabled}
          onNotifyEnabled={setNotifyEnabled}
          integrations={integrations}
          onSaveIntegrations={(githubToken, githubRepo, linearKey) => {
            void saveIntegrations(githubToken, githubRepo, linearKey)
              .then(setIntegrations)
              .catch((e) => setError(String(e)));
          }}
          onPluginsChange={setPlugins}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {chatsOpen && (
        <SessionSearch
          onOpenBot={(botId, chatId) => void openBotHit(botId, chatId)}
          onOpenGroup={openGroupHit}
          onClose={() => setChatsOpen(false)}
        />
      )}
      {issuesOpen && (
        <Issues
          repoPath={workspace?.wt.path ?? null}
          canStart={Boolean(workspace)}
          onStart={(issue) => {
            setIssuesOpen(false);
            void startIssueWorkspace(issue);
          }}
          onClose={() => setIssuesOpen(false)}
        />
      )}
      {(logOpen || logPath) && workspace && (
        <LogView
          worktree={workspace.wt.path}
          path={logPath ?? undefined}
          onClose={() => {
            setLogOpen(false);
            setLogPath(null);
          }}
        />
      )}
      {blamePath && workspace && (
        <BlameView worktree={workspace.wt.path} path={blamePath} onClose={() => setBlamePath(null)} />
      )}
      {activeGroup && (
        <GroupRoom
          group={activeGroup}
          bots={bots}
          threadId={activeThreadId}
          messages={groupMessages}
          notice={groupNotice}
          busy={groupBusy}
          onSelectThread={(id) => {
            setActiveThreadId(id);
            setGroupNotice(null);
          }}
          onCreateThread={(title) => { void createGroupThread(title); }}
          onRemoveThread={(id) => { void removeGroupThreadAction(id); }}
          onSend={(text) => { void sendGroupMessage(text); }}
          onReply={(author, authorName, text) => { void postBotReply(author, authorName, text); }}
          onClose={() => setActiveGroup(null)}
        />
      )}
      {chatOpen && (
        <ChatPanel
          title={activeBot ? activeBot.name : undefined}
          subtitle={activeBot ? `${activeBot.agent} · ${activeBot.project || activeBot.folder}` : undefined}
          avatar={activeBot ? activeBot.avatar : undefined}
          outfit={activeBot ? activeBot.outfit : undefined}
          looks={botLooks}
          storageId={activeBot?.id}
          disabled={activeBot ? !activeBot.enabled : false}
          disabledReason={activeBot && !activeBot.enabled ? 'This bot is paused. Start it to send messages.' : undefined}
          soul={activeBot ? (botFiles?.soul ?? '') : undefined}
          memoryFacts={activeBot ? memoryFacts : undefined}
          onSaveSoul={activeBot ? saveBotSoul : undefined}
          onAddMemoryFact={activeBot ? (text, date) => { void addMemoryFactAction(text, date); } : undefined}
          onForgetMemoryFact={activeBot ? (text) => { void forgetMemoryFactAction(text); } : undefined}
          items={activeBot ? botItems : undefined}
          onAddItem={activeBot ? (title, body) => { void addItemAction(title, body); } : undefined}
          onSetItemStatus={activeBot ? (id, status) => { void setItemStatusAction(id, status); } : undefined}
          skills={activeBot ? (botSkills ?? undefined) : undefined}
          onSetSkill={activeBot ? (id, enabled) => { void setSkillAction(id, enabled); } : undefined}
          chats={activeBot ? (botChats?.chats ?? []) : undefined}
          activeChatId={activeBot ? (botChats?.active_chat_id ?? null) : undefined}
          messages={
            activeBot
              ? (botChats?.chats.find((c) => c.id === botChats.active_chat_id)?.messages ?? [])
              : undefined
          }
          busy={activeBot ? chatBusy : undefined}
          onSelectChat={activeBot ? (chatId) => { void selectBotChat(chatId); } : undefined}
          onNewChat={activeBot ? () => { void newBotChatAction(); } : undefined}
          onRenameChat={activeBot ? (chatId, title) => { void renameBotChatAction(chatId, title); } : undefined}
          onDeleteChat={activeBot ? (chatId) => { void deleteBotChatAction(chatId); } : undefined}
          onSend={activeBot ? (text) => { void sendBotChatMessage(text); } : sendToAgent}
          onClose={() => setChatOpen(false)}
        />
      )}
    </div>
  );
}
