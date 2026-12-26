import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export interface Worktree {
  path: string;
  branch: string | null;
  head: string;
  isMain: boolean;
  isDetached: boolean;
  isBare: boolean;
  prunable: boolean;
  isGit: boolean;
}

export interface ChangedFile {
  path: string;
  status: string;
  staged: boolean;
  untracked: boolean;
}

export interface DirEntry {
  name: string;
  path: string;
  isDir: boolean;
}

export interface FileText {
  content: string;
  truncated: boolean;
}

export interface TerminalOutput {
  id: string;
  data: string;
}

export const listWorktrees = (repo: string) => invoke<Worktree[]>('list_worktrees', { repo });
export const createWorktree = (repo: string, path: string, branch: string) =>
  invoke<Worktree>('create_worktree', { repo, path, branch });

export const loadRepos = () => invoke<string[]>('load_repos');
export const addRepo = (path: string) => invoke<string[]>('add_repo', { path });
export const removeRepo = (path: string) => invoke<string[]>('remove_repo', { path });

export const listDir = (path: string) => invoke<DirEntry[]>('list_dir', { path });
export const readFile = (path: string) => invoke<FileText>('read_file', { path });
export const writeFile = (path: string, content: string) => invoke<void>('write_file', { path, content });
export const createEntry = (root: string, rel: string, dir: boolean) =>
  invoke<string>('create_entry', { root, rel, dir });
export const renameEntry = (root: string, from: string, to: string) =>
  invoke<string>('rename_entry', { root, from, to });
export const deleteEntry = (root: string, rel: string) => invoke<void>('delete_entry', { root, rel });
export const openInDefaultApp = (path: string) => invoke<void>('open_in_default_app', { path });
export const searchFiles = (root: string) => invoke<string[]>('search_files', { root });

export const gitStatus = (repo: string) => invoke<ChangedFile[]>('git_status', { repo });
export const gitDiff = (repo: string, path: string, staged: boolean) =>
  invoke<string>('git_diff', { repo, path, staged });
export const gitStage = (repo: string, path: string) => invoke<void>('git_stage', { repo, path });
export const gitUnstage = (repo: string, path: string) => invoke<void>('git_unstage', { repo, path });
export const gitRevert = (repo: string, path: string) => invoke<void>('git_revert', { repo, path });
export const gitCommit = (repo: string, message: string) => invoke<void>('git_commit', { repo, message });

export interface Branch {
  name: string;
  current: boolean;
}

export const gitBranches = (repo: string) => invoke<Branch[]>('git_branches', { repo });
export const gitCheckout = (repo: string, branch: string) => invoke<void>('git_checkout', { repo, branch });
export const gitCreateBranch = (repo: string, branch: string) => invoke<void>('git_create_branch', { repo, branch });
export const gitDeleteBranch = (repo: string, branch: string) => invoke<void>('git_delete_branch', { repo, branch });

export const gitStash = (repo: string) => invoke<void>('git_stash', { repo });
export const gitStashPop = (repo: string) => invoke<void>('git_stash_pop', { repo });
export const gitStashList = (repo: string) => invoke<string[]>('git_stash_list', { repo });

export const gitPull = (repo: string) => invoke<string>('git_pull', { repo });
export const gitPush = (repo: string) => invoke<string>('git_push', { repo });

export interface Commit {
  hash: string;
  shortHash: string;
  subject: string;
  author: string;
  date: string;
}

export const gitLog = (repo: string, count?: number) => invoke<Commit[]>('git_log', { repo, count: count ?? null });
export const gitLogFile = (repo: string, path: string, count?: number) =>
  invoke<Commit[]>('git_log_file', { repo, path, count: count ?? null });
export interface BlameLine {
  line: number;
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  text: string;
}

export const gitBlame = (repo: string, path: string) => invoke<BlameLine[]>('git_blame', { repo, path });

export const terminalOpen = (id: string, cwd: string, cols: number, rows: number, startup?: string) =>
  invoke<void>('terminal_open', { id, cwd, cols, rows, startup: startup ?? null });
export const terminalWrite = (id: string, data: string) => invoke<void>('terminal_write', { id, data });
export const terminalResize = (id: string, cols: number, rows: number) =>
  invoke<void>('terminal_resize', { id, cols, rows });
export const terminalClose = (id: string) => invoke<void>('terminal_close', { id });

export const onTerminalOutput = (cb: (payload: TerminalOutput) => void) =>
  listen<TerminalOutput>('terminal://output', (e) => cb(e.payload));
export const onTerminalExit = (cb: (id: string) => void) =>
  listen<string>('terminal://exit', (e) => cb(e.payload));

export const loadSession = () => invoke<unknown>('load_session');
export const saveSession = (data: unknown) => invoke<void>('save_session', { data });

export interface BrowserNavigated {
  id: string;
  url: string;
}

export const browserOpen = (id: string, url: string, x: number, y: number, width: number, height: number) =>
  invoke<string>('browser_open', { id, url, x, y, width, height });
export const browserNavigate = (id: string, url: string) =>
  invoke<string>('browser_navigate', { id, url });
export const browserSetBounds = (id: string, x: number, y: number, width: number, height: number) =>
  invoke<void>('browser_set_bounds', { id, x, y, width, height });
export const browserSetVisible = (id: string, visible: boolean) =>
  invoke<void>('browser_set_visible', { id, visible });
export const browserAction = (id: string, action: 'back' | 'forward' | 'reload') =>
  invoke<void>('browser_action', { id, action });
export const browserPickElement = (id: string, enabled: boolean) =>
  invoke<void>('browser_pick_element', { id, enabled });
export const browserClose = (id: string) => invoke<void>('browser_close', { id });
export const onBrowserNavigated = (cb: (payload: BrowserNavigated) => void) =>
  listen<BrowserNavigated>('browser://navigated', (e) => cb(e.payload));

export interface Bot {
  id: string;
  name: string;
  folder: string;
  agent: string;
  enabled: boolean;
  avatar: string;
  outfit: string;
  project: string;
  home: string;
  created_at: number;
  updated_at: number;
}

export interface BotHome {
  home: string;
  soul: string;
  memory: string;
}

export const loadBots = () => invoke<Bot[]>('load_bots');
export interface BotTemplateInfo {
  id: string;
  name: string;
  category: string;
  line: string;
  every_minutes: number | null;
}

export interface OutfitInfo {
  id: string;
  label: string;
  badge: string;
}

export interface BotLooks {
  avatars: string[];
  outfits: OutfitInfo[];
}

export const loadBotLooks = () => invoke<BotLooks>('load_bot_looks');
export const setBotLook = (id: string, avatar: string, outfit: string) =>
  invoke<Bot[]>('set_bot_look', { id, avatar, outfit });
export const setBotProject = (id: string, project: string) =>
  invoke<Bot[]>('set_bot_project', { id, project });
export const loadBotTemplates = () => invoke<BotTemplateInfo[]>('load_bot_templates');
export const addBot = (name: string, agent: string, templateId: string | null) =>
  invoke<Bot[]>('add_bot', { name, agent, template_id: templateId });
export const updateBot = (id: string, name: string, agent: string) =>
  invoke<Bot[]>('update_bot', { id, name, agent });
export const setBotEnabled = (id: string, enabled: boolean) =>
  invoke<Bot[]>('set_bot_enabled', { id, enabled });
export const getBotHome = (id: string) => invoke<BotHome>('get_bot_home', { id });
export const saveBotFile = (id: string, file: string, text: string) =>
  invoke<void>('save_bot_file', { id, file, text });
export const removeBot = (id: string) => invoke<Bot[]>('remove_bot', { id });

export interface BotChatMessage {
  id: string;
  role: string;
  text: string;
  at: number;
}

export interface BotChat {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
  messages: BotChatMessage[];
}

export interface BotChats {
  active_chat_id: string | null;
  chats: BotChat[];
}

export interface MemoryFact {
  line: number;
  date: string | null;
  text: string;
  source: string | null;
}

export const loadBotMemory = (id: string) => invoke<MemoryFact[]>('load_bot_memory', { id });
export const addBotMemoryFact = (id: string, text: string, date: string) =>
  invoke<MemoryFact[]>('add_bot_memory_fact', { id, text, date });
export const forgetBotMemoryFact = (id: string, text: string) =>
  invoke<MemoryFact[]>('forget_bot_memory_fact', { id, text });

export interface SkillInfo {
  id: string;
  name: string;
  line: string;
}

export interface BotSkills {
  enabled: string[];
  catalog: SkillInfo[];
}

export const loadBotSkills = (id: string) => invoke<BotSkills>('load_bot_skills', { id });
export const setBotSkill = (id: string, skillId: string, enabled: boolean) =>
  invoke<BotSkills>('set_bot_skill', { id, skill_id: skillId, enabled });

export const loadBotChats = (id: string) => invoke<BotChats>('load_bot_chats', { id });
export const newBotChat = (id: string, title: string) =>
  invoke<BotChats>('new_bot_chat', { id, title });
export const renameBotChat = (id: string, chatId: string, title: string) =>
  invoke<BotChats>('rename_bot_chat', { id, chat_id: chatId, title });
export const deleteBotChat = (id: string, chatId: string) =>
  invoke<BotChats>('delete_bot_chat', { id, chat_id: chatId });
export const setActiveBotChat = (id: string, chatId: string) =>
  invoke<BotChats>('set_active_bot_chat', { id, chat_id: chatId });
export const addBotChatMessage = (id: string, chatId: string, role: string, text: string) =>
  invoke<BotChats>('add_bot_chat_message', { id, chat_id: chatId, role, text });

export interface BotItem {
  id: string;
  title: string;
  body: string;
  status: string;
  chat_id: string | null;
  created_at: number;
  updated_at: number;
}

export const loadBotItems = (id: string) => invoke<BotItem[]>('load_bot_items', { id });
export const addBotItem = (id: string, title: string, body: string, chatId: string | null) =>
  invoke<BotItem[]>('add_bot_item', { id, title, body, chat_id: chatId });
export const setBotItemStatus = (id: string, itemId: string, status: string) =>
  invoke<BotItem[]>('set_bot_item_status', { id, item_id: itemId, status });
export const removeBotItem = (id: string, itemId: string) =>
  invoke<BotItem[]>('remove_bot_item', { id, item_id: itemId });
export const loadBotItemCounts = () => invoke<Record<string, number>>('load_bot_item_counts');

export interface GroupThread {
  id: string;
  title: string;
  members: string[];
  created_at: number;
}

export interface RemoteMember {
  id: string;
  name: string;
  agent: string;
  computer: string;
  peer_id?: string | null;
}

export interface Peer {
  id: string;
  name: string;
  address: string;
  port: number;
  token: string;
  created_at: number;
}

export interface PeerState {
  allow: boolean;
  port: number;
  token: string;
  peers: Peer[];
}

export const loadPeerState = () => invoke<PeerState>('load_peer_state');
export const addPeer = (name: string, address: string, port: number, token: string) =>
  invoke<PeerState>('add_peer', { name, address, port, token });
export const removePeer = (id: string) => invoke<PeerState>('remove_peer', { id });
export const setPeerAllow = (allow: boolean) => invoke<PeerState>('set_peer_allow', { allow });
export const pingPeer = (id: string) => invoke<string>('ping_peer', { id });
export const runPeerPrompt = (id: string, agent: string, prompt: string) =>
  invoke<string>('run_peer_prompt', { id, agent, prompt });

export interface Group {
  id: string;
  name: string;
  folder: string;
  members: string[];
  reply_mode: string;
  threads: GroupThread[];
  remote_members: RemoteMember[];
  created_at: number;
  updated_at: number;
}

export interface GroupMessage {
  id: string;
  author: string;
  author_name: string;
  text: string;
  at: number;
  thread_id: string | null;
}

export const loadGroups = () => invoke<Group[]>('load_groups');
export const addGroup = (
  name: string,
  members: string[],
  replyMode: string,
  remoteMembers: RemoteMember[],
) => invoke<Group[]>('add_group', { name, members, reply_mode: replyMode, remote_members: remoteMembers });
export const updateGroup = (
  id: string,
  name: string,
  members: string[],
  replyMode: string,
  remoteMembers: RemoteMember[],
) =>
  invoke<Group[]>('update_group', {
    id,
    name,
    members,
    reply_mode: replyMode,
    remote_members: remoteMembers,
  });
export const removeGroup = (id: string) => invoke<Group[]>('remove_group', { id });
export const addGroupThread = (id: string, title: string) =>
  invoke<Group[]>('add_group_thread', { id, title });
export const removeGroupThread = (id: string, threadId: string) =>
  invoke<Group[]>('remove_group_thread', { id, thread_id: threadId });
export const loadGroupMessages = (id: string) => invoke<GroupMessage[]>('load_group_messages', { id });
export const addGroupMessage = (
  id: string,
  author: string,
  authorName: string,
  text: string,
  threadId: string | null,
) =>
  invoke<GroupMessage[]>('add_group_message', {
    id,
    author,
    author_name: authorName,
    text,
    thread_id: threadId,
  });

export const runAgentPrompt = (cwd: string, agent: string, prompt: string) =>
  invoke<string>('run_agent_prompt', { cwd, agent, prompt });

export interface Task {
  name: string;
  command: string;
}

export const loadTasks = (root: string) => invoke<Task[]>('load_tasks', { root });

export interface AutomationRun {
  at: number;
  ok: boolean;
  text: string;
}

export interface Automation {
  id: string;
  name: string;
  bot_id: string;
  prompt: string;
  every_minutes: number;
  chat_id: string | null;
  enabled: boolean;
  created_at: number;
  updated_at: number;
  last_run_at: number | null;
  last_ok: boolean | null;
  runs: AutomationRun[];
}

export const loadAutomations = () => invoke<Automation[]>('load_automations');
export const addAutomation = (
  name: string,
  botId: string,
  prompt: string,
  everyMinutes: number,
  chatId: string | null,
) =>
  invoke<Automation[]>('add_automation', {
    name,
    bot_id: botId,
    prompt,
    every_minutes: everyMinutes,
    chat_id: chatId,
  });
export const updateAutomation = (
  id: string,
  name: string,
  botId: string,
  prompt: string,
  everyMinutes: number,
  chatId: string | null,
) =>
  invoke<Automation[]>('update_automation', {
    id,
    name,
    bot_id: botId,
    prompt,
    every_minutes: everyMinutes,
    chat_id: chatId,
  });
export const setAutomationEnabled = (id: string, enabled: boolean) =>
  invoke<Automation[]>('set_automation_enabled', { id, enabled });
export const removeAutomation = (id: string) => invoke<Automation[]>('remove_automation', { id });
export const runAutomationNow = (id: string) => invoke<Automation>('run_automation_now', { id });
export function onAutomationsChanged(cb: (auto: Automation) => void) {
  return listen<Automation>('automations-changed', (e) => cb(e.payload));
}

export interface Host {
  id: string;
  name: string;
  address: string;
  port: number;
  user: string;
  identity: string;
  created_at: number;
}

export const loadHosts = () => invoke<Host[]>('load_hosts');
export const addHost = (name: string, address: string, port: number, user: string, identity: string) =>
  invoke<Host[]>('add_host', { name, address, port, user, identity });
export const updateHost = (
  id: string,
  name: string,
  address: string,
  port: number,
  user: string,
  identity: string,
) => invoke<Host[]>('update_host', { id, name, address, port, user, identity });
export const removeHost = (id: string) => invoke<Host[]>('remove_host', { id });
export const hostSshCommand = (id: string) => invoke<string>('host_ssh_command', { id });

export interface PortInfo {
  port: number;
  address: string;
  pid: number;
  process: string;
  url: string;
}

export const listPorts = () => invoke<PortInfo[]>('list_ports');

export interface ChatHit {
  kind: string;
  owner_id: string;
  owner_name: string;
  chat_id: string;
  chat_title: string;
  role: string;
  snippet: string;
  at: number;
}

export const searchChats = (query: string) => invoke<ChatHit[]>('search_chats', { query });

export interface Plugin {
  id: string;
  name: string;
  description: string;
  /// "url" opens a browser pane, "command" opens a terminal tab.
  kind: string;
  target: string;
  keywords: string;
  created_at: number;
}

/// Show a desktop notification. The title must not be empty.
export const notify = (title: string, body: string) =>
  invoke<{ shown: boolean }>('notify', { title, body });

export const listPlugins = () => invoke<Plugin[]>('list_plugins');
export const savePlugin = (plugin: Plugin) => invoke<Plugin[]>('save_plugin', { plugin });
export const deletePlugin = (id: string) => invoke<Plugin[]>('delete_plugin', { id });

export interface Integrations {
  github_token: string;
  github_repo: string;
  linear_key: string;
}

export interface Issue {
  id: string;
  source: string;
  reference: string;
  title: string;
  url: string;
  state: string;
  labels: string[];
}

export const loadIntegrations = () => invoke<Integrations>('load_integrations');
export const saveIntegrations = (githubToken: string, githubRepo: string, linearKey: string) =>
  invoke<Integrations>('save_integrations', {
    github_token: githubToken,
    github_repo: githubRepo,
    linear_key: linearKey,
  });
export const listGithubIssues = (repoPath: string) =>
  invoke<Issue[]>('list_github_issues', { repo_path: repoPath });
export const listLinearIssues = () => invoke<Issue[]>('list_linear_issues');

export interface SearchHit {
  path: string;
  line: number;
  column: number;
  text: string;
}

export const searchContent = (root: string, query: string, caseSensitive: boolean, wholeWord: boolean) =>
  invoke<SearchHit[]>('search_content', { root, query, caseSensitive, wholeWord });
