/**
 * Dev-only stub for the Tauri bridge.
 *
 * `pnpm dev` serves the UI in a plain browser, where `window.__TAURI_INTERNALS__`
 * does not exist and every command call throws. This stub answers the commands
 * the app reads on startup with empty data, so the shell renders for layout
 * work. It is a no-op inside the Tauri window and in production builds.
 */

type InvokeArgs = Record<string, unknown> | undefined;

const EMPTY: Record<string, unknown> = {
  load_repos: [],
  load_session: null,
  load_bots: [],
  load_bot_templates: [],
  load_bot_looks: { avatars: [], outfits: [] },
  load_bot_item_counts: {},
  load_bot_chats: { active_chat_id: null, chats: [] },
  load_bot_skills: { enabled: [], catalog: [] },
  load_bot_memory: [],
  load_bot_items: [],
  load_automations: [],
  load_groups: [],
  load_group_messages: [],
  load_tasks: [],
  load_hosts: [],
  list_ports: [],
  search_chats: [],
  list_plugins: [],
  notify: { shown: true },
  save_plugin: [],
  delete_plugin: [],
  load_integrations: { github_token: '', github_repo: '', linear_key: '' },
  list_github_issues: [],
  list_linear_issues: [],
  load_peer_state: { allow: false, port: 48620, token: '', peers: [] },
  get_bot_home: { home: '', soul: '', memory: '' },
  list_worktrees: [],
  git_status: [],
  git_branches: [],
  git_stash_list: [],
  git_log: [],
  git_log_file: [],
  git_blame: [],
  search_files: [],
  search_content: [],
  list_dir: [],
  read_file: { content: '', truncated: false },
  browser_open: '',
  browser_navigate: '',
  ping_peer: '',
  run_agent_prompt: '',
  run_peer_prompt: '',
};

export function installTauriDevStub(): void {
  const w = window as unknown as { __TAURI_INTERNALS__?: unknown };
  if (w.__TAURI_INTERNALS__) return;
  let nextCallback = 1;
  w.__TAURI_INTERNALS__ = {
    transformCallback(callback: unknown) {
      const id = nextCallback++;
      (window as unknown as Record<string, unknown>)[`_${id}`] = callback;
      return id;
    },
    invoke(command: string, _args?: InvokeArgs) {
      if (command in EMPTY) return Promise.resolve(EMPTY[command]);
      return Promise.resolve(command.startsWith('load_') ? [] : undefined);
    },
  };
}
