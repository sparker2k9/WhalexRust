import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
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
  listWorktrees,
  loadBots,
  loadRepos,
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
  GroupMessage,
  MemoryFact,
  Peer,
  PeerState,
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
import { Bots } from './Bots';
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
  const [logOpen, setLogOpen] = useState(false);
  const [logPath, setLogPath] = useState<string | null>(null);
  const [blamePath, setBlamePath] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [bots, setBots] = useState<Bot[]>([]);
  const [botTemplates, setBotTemplates] = useState<BotTemplateInfo[]>([]);
  const [botLooks, setBotLooks] = useState<BotLooks | null>(null);
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [activeBot, setActiveBot] = useState<Bot | null>(null);
  const [botFiles, setBotFiles] = useState<{ soul: string } | null>(null);
  const [memoryFacts, setMemoryFacts] = useState<MemoryFact[]>([]);
  const [botChats, setBotChats] = useState<BotChats | null>(null);
  const [botItems, setBotItems] = useState<BotItem[]>([]);
  const [botSkills, setBotSkills] = useState<BotSkills | null>(null);
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});
  const [peerState, setPeerState] = useState<PeerState | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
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
      const prompt = `Bot chat "${chat?.title ?? 'Chat'}". Recent messages: ${recent}. You are ${bot.name}. Reply to the latest message as ${bot.name}.${projectNote}${skillNote}`;
      try {
        const reply = await runAgentPrompt(bot.home, bot.agent, prompt);
        state = await addBotChatMessage(bot.id, chatId, 'assistant', reply);
      } catch (e) {
        state = await addBotChatMessage(bot.id, chatId, 'system', `Could not reply — ${String(e)}`);
      }
      setBotChats(state);
    } catch (e) {
      setError(String(e));
    } finally {
      setChatBusy(false);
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
      }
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

  function addBrowserTab() {
    if (!workspace) return;
    addToActivePane({
      id: newTabId(),
      kind: 'browser',
      title: 'Browser',
      cwd: workspace.wt.path,
      worktreeKey: workspace.wt.path,
      url: '',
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
    ];
  }, [workspace, layout, activePaneId, fontSize, wordWrap, minimap, lineNumbers, autoSave]);

  const hasTabs = countTabs(layout) > 0;
  const activePane = findPane(layout, activePaneId);
  const activeTabId = activePane?.activeTabId ?? null;
  const activeTab = activeTabId ? findTab(layout, activeTabId)?.tab ?? null : null;

  useEffect(() => {
    setCursorPos(null);
  }, [activeTabId]);

  return (
    <div className="app">
      {sidebarVisible && (
      <aside className="sidebar">
        <div className="brand">Whale</div>
        <button className="primary open-repo" onClick={pickRepo}>
          Open repository
        </button>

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

        <div className="section">
          <div className="section-title">Bots</div>
          <Bots
            bots={bots}
            templates={botTemplates}
            looks={botLooks}
            itemCounts={itemCounts}
            workspacePath={workspace?.wt.path ?? null}
            activeBotId={activeBot?.id ?? null}
            onAdd={addBotAction}
            onUpdate={updateBotAction}
            onToggle={toggleBotAction}
            onRemove={removeBotAction}
            onOpen={(bot) => {
              setActiveBot(bot);
              setChatOpen(true);
            }}
          />
        </div>

        <div className="section">
          <div className="section-title">Groups</div>
          <Groups
            groups={groups}
            bots={bots}
            peers={peerState?.peers ?? []}
            activeGroupId={activeGroup?.id ?? null}
            onAdd={addGroupAction}
            onUpdate={updateGroupAction}
            onRemove={removeGroupAction}
            onOpen={(group) => {
              setActiveGroup(group);
              setActiveThreadId(null);
            }}
          />
        </div>

        <div className="section">
          <div className="section-title">Computers</div>
          <Peers
            state={peerState}
            onAllow={(allow) => {
              void allowPeersAction(allow);
            }}
            onAdd={(name, address, port, token) => {
              void addPeerAction(name, address, port, token);
            }}
            onRemove={(id) => {
              void removePeerAction(id);
            }}
            onPing={pingPeer}
          />
        </div>

        <div className="section">
          <div className="section-title">Automations</div>
          <Automations
            automations={automations}
            bots={bots}
            onAdd={(name, botId, prompt, everyMinutes, chatId) => {
              void addAutomationAction(name, botId, prompt, everyMinutes, chatId);
            }}
            onUpdate={(id, name, botId, prompt, everyMinutes, chatId) => {
              void updateAutomationAction(id, name, botId, prompt, everyMinutes, chatId);
            }}
            onToggle={(id, enabled) => {
              void toggleAutomationAction(id, enabled);
            }}
            onRemove={(id) => {
              void removeAutomationAction(id);
            }}
            onRunNow={runAutomationAction}
          />
        </div>

        {workspace && (
          <>
            <div className="section">
              <div className="section-title">
                Explorer <span className="section-sub">{basename(workspace.wt.path)}</span>
              </div>
                             <Explorer root={workspace.wt.path} onOpenFile={openEditor} revealPath={revealPath} />
            </div>
            <div className="section">
              <div className="section-title">Search</div>
              <SearchPanel
                worktree={workspace.wt.path}
                focusSignal={searchFocus}
                initialQuery={searchQuery}
                onOpenHit={(path, line) => openEditorAt(path, line)}
              />
            </div>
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
          </>
        )}
            </aside>
      )}
      <main className="main">
        <div className="toolbar">
          <span className="toolbar-title" title={workspace?.wt.path}>
            {workspace ? workspace.wt.branch ?? basename(workspace.wt.path) : 'No worktree selected'}
          </span>
          {workspace && branches.length > 0 && (
            <select
              value={branches.find((b) => b.current)?.name ?? ''}
              onChange={(e) => switchBranch(e.target.value)}
              disabled={busy}
              style={{ background: 'var(--bg-raised)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 8px' }}
            >
              {branches.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}{b.current ? ' (current)' : ''}
                </option>
              ))}
            </select>
          )}
          <div className="toolbar-actions">
            <button title="Command palette (Ctrl+Shift+P)" onClick={() => setCommandOpen(true)}>
              Commands
            </button>
            <span className="toolbar-sep" />
            <button disabled={!workspace} title="Quick open (Ctrl+P)" onClick={() => setQuickOpen(true)}>
              Open file…
            </button>
            <span className="toolbar-sep" />
            <button disabled={!workspace} title="Split side by side" onClick={() => splitActive('row')}>
              Split →
            </button>
            <button disabled={!workspace} title="Split stacked" onClick={() => splitActive('column')}>
              Split ↓
            </button>
            <span className="toolbar-sep" />
            <button disabled={!workspace} onClick={() => addTerminalTab(undefined, 'Terminal')}>
              Terminal
            </button>
            {AGENTS.map((agent) => (
              <button key={agent.id} disabled={!workspace} onClick={() => addTerminalTab(agent.command, agent.label)}>
                {agent.label}
              </button>
            ))}
            <span className="toolbar-sep" />
            <button disabled={!workspace} title="Open a browser pane" onClick={addBrowserTab}>
              Browser
            </button>
            <button disabled={!workspace} title="Open agent chat" onClick={() => { setActiveBot(null); setChatOpen(true); }}>
              Chat
            </button>
            <span className="toolbar-sep" />
            <button disabled={!workspace} title="Commit history" onClick={() => { setLogPath(null); setLogOpen(true); }}>
              Log
            </button>
            <span className="toolbar-sep" />
            <button title="Settings" onClick={() => setSettingsOpen(true)}>
              ⚙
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
              <h1>Whale</h1>
              <p>Open a repository. Pick a worktree to start a terminal.</p>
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
        <div className="statusbar" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '2px 10px', fontSize: 11, color: 'var(--text-dim)', borderTop: '1px solid var(--border)', background: 'var(--bg-raised)' }}>
          {activeTab?.kind === 'editor' && cursorPos && (
            <span>Ln {cursorPos.line}, Col {cursorPos.column}</span>
          )}
          {activeTab?.kind === 'editor' && (
            <span>{languageFor(activeTab.path)}</span>
          )}
          {activeTab?.kind === 'editor' && (
            <span>UTF-8</span>
          )}
          {activeTab?.kind === 'editor' && activeTab.dirty && (
            <span style={{ color: 'var(--warn, #e2b340)' }}>● Modified</span>
          )}
          {activeTab?.kind === 'editor' && autoSave && (
            <span>Auto-save on</span>
          )}
          {!activeTab && <span>Ready</span>}
        </div>
      </main>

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
          onClose={() => setSettingsOpen(false)}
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
