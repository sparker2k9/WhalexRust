# Whale v1

A new Whale desktop app built with Rust and Tauri. Windows first.
The UI is web code in a Windows WebView2 view. All app logic is Rust.

## What works now

- Open a git repository or any folder and save it to the app data folder. Folders that are not git repositories get one worktree entry and no Changes panel.
- List the worktrees of each saved repository.
- Create a new worktree and branch from the sidebar.
- Session restore: the app saves the open worktree, pane layout, and tabs to `session.json` in the app data folder. On the next start it restores them. Terminals start a new shell in the same folder. Agent tabs restore as plain terminals. Unsaved editor changes are lost.
- Browser pane: the Browser button opens a real web view in the pane with an address bar, back, forward, and reload. Local hosts like `localhost:3000` use http. Remote pages get no Whale access. The page hides while quick open is on screen.
- Search in files: the Search section uses `git grep` for text in tracked and untracked files (ignored files are left out). In folders that are not git repositories it walks the folder instead. Toggle `Aa` for match case and `W` for whole word. Click a result to open the file at that line.
- Command palette: press Ctrl+Shift+P (or the Commands button) to run an app action: new terminal, Claude, Codex, browser pane, split right or down, close tab, open file, or search in files.
- Quick open: press Ctrl+P (or the Open file button) to search files in the active worktree and open one.
- Split panes: side by side or stacked. Drag the divider to resize. Each pane has its own tab list.
- Tab reordering: drag a tab within a pane to move it, or drag it into another pane to move it there.
- Tab management: command palette has Close active tab, Close other tabs, Close tabs to the left, Close tabs to the right, Close all tabs, Reopen closed tab, and Duplicate active tab.
- Editor: command palette has Go to Line, Find in File, Format document, Search selection in files, Toggle read-only, Toggle render whitespace, and Toggle line highlight.
- Copy path: command palette has Copy active file path, which copies the open file's path to the clipboard.
- Image preview: opening an image file (png, jpg, gif, webp, svg, bmp, ico) shows the image instead of text.
- PDF preview: opening a PDF file shows it in an embedded viewer.
- Markdown preview: opening a Markdown file shows a preview/edit toggle.
- Editor font size: command palette has Increase/Decrease editor font size; the choice is saved.
- Word wrap: command palette has Toggle word wrap; the choice is saved.
- Minimap: command palette has Toggle minimap; the choice is saved.
- Line numbers: command palette has Toggle line numbers; the choice is saved.
- Auto save: command palette has Toggle auto save; when on, the editor saves 1 second after you stop typing; the choice is saved.
- Settings: gear button or command palette opens a settings panel for editor and terminal font sizes.
- Fullscreen: command palette has Toggle fullscreen and Toggle always on top.
- Sidebar: command palette has Toggle sidebar to show or hide the sidebar.
- Open terminals in tabs for the active worktree.
- Restart terminal: command palette has Restart terminal, which closes and reopens the active terminal with the same folder.
- Terminal copy/paste: Ctrl+Shift+C copies the selection, Ctrl+Shift+V pastes from the clipboard.
- Terminal clear: command palette has Clear terminal, which sends `clear` to the active terminal.
- Start Claude or Codex in a terminal tab from the toolbar.
- File explorer with lazy folder loading. Create files and folders at the worktree root, rename entries, and delete them (delete asks first).
- Reveal in explorer: opening a file expands its parent folders in the explorer tree.
- Collapse all: explorer tree tools has a collapse-all button (‹) that collapses all folders.
- Open in default app: explorer tree has an open-in-default-app button (↗) on each entry.
- Folder workspace refinements: sidebar shows folder icon (📁) for non-git workspaces; explorer auto-refreshes on window focus; hidden files toggle (click the dot icon in the tree tools).
- Monaco editor with syntax highlight, dirty marker, and Ctrl+S save.
- Changes panel: git status list, stage, unstage, commit, and diff view.
- Branch switcher: toolbar dropdown lists local branches and switches the active worktree's branch.
- Stash: Changes panel has Stash and Pop stash buttons, plus a stash count.
- Pull/Push: Changes panel has Pull and Push buttons.
- Commit history: toolbar Log button opens a modal showing recent commits (hash, subject, author, date).
- Agent chat: toolbar Chat button and command palette Open agent chat open a chat panel with message history, timestamps, character counter, and a typing indicator; sending opens a Claude terminal.
- Status bar: bottom bar shows cursor line/column, language, encoding, modified indicator, and auto-save state for the active editor.
- Bots: each bot has a home folder under app data `bots/<slug>/` with `SOUL.md`, `MEMORY.md`, `memory/`, plus generated `AGENTS.md`, `CLAUDE.md`, and `bot.json` (like old Whale). The sidebar Bots section lets you add, edit, pause, and delete bots. New bots can start from a template (Project briefing, Docs upkeep, Inbox triage, Research buddy): the template seeds SOUL.md and starter memory facts, and it adds a paused automation when the template has a schedule. Each bot has an avatar (a first-letter tile or a picked emoji) and an outfit badge, shown in the bot list and chat header and set in the bot edit form. Each bot has a Needs you list (stored in `items.json` in its home): add an item, mark it Done or Dismissed, or reopen it. The open count shows as a badge in the bot list and on the chat's Needs you button. Each bot can enable skills (status brief, issue triage, code review, release readiness, spec format). Enabled skills are written to `skills/<id>.md` in the bot home and listed in `skills.json`, and the bot is told to read them when they fit. Paired computers work over the local network. Turn on "Accept paired computers" in the Computers section (port 48620) and give the other computer the pairing code shown. On that other machine, add this computer's address, port, and code, then use Test to check. A remote group member can pick a paired computer; sending in the room then sends the prompt to that computer, which runs its agent and posts the reply. Only computers with the code can connect. The OS firewall may ask to allow the port.
- Project binding: a bot can bind to a project folder (picked in the edit form, or the open workspace), shown in its chat header and added to chat and automation prompts so it can work on that folder. Click a bot to open its chat panel with a SOUL editor, a Memory facts list (dated one-line facts parsed from MEMORY.md, with add and forget), and multiple chats (stored in the bot home `chats.json`, first one is Home chat). Chats can be added, renamed, and deleted; sending runs the bot agent and posts its reply in the chat. Paused bots cannot send.
- Automations: schedule a bot to run a task every N minutes and post the result in the bot's Home chat or a chosen chat (stored in `automations.json` in app data). The sidebar Automations section lets you add, edit, pause, delete, and Run now. Runs are checked every 30 seconds; failures show as a system message and as Failed in the list. Paused bots are skipped.
- Groups: sidebar Groups section lets you create a room with bots as members, optional remote members (paired computer name, agent), and a reply mode (all members or only @mentioned members). The room stores messages in `bots/group-<slug>/room.json`. Posting asks matching enabled bots: each runs its agent CLI (`claude -p` or `codex exec`) in its home folder with the room context, and its reply is posted to the room. Rooms have threads (separate message lists with a copied member list). Remote members are stored and shown, but are not reached yet because paired-computer transport is not built. A Reply as row can post manual bot or remote replies.
- Rename active tab: command palette entry renames the active tab via prompt.
- Blame: command palette has Blame active file, which opens a modal showing per-line commit, author, and date.
- File history: command palette has History of active file, which opens a modal showing the commits that touched that file.

## Look

The UI uses the Whale dark theme colors (near-black canvas, `#171717` panels, light primary buttons), the Geist font, pill-style tabs, and thin scrollbars. The font file is `src/assets/Geist-Variable.woff2`, copied from the Whale app.

## Requirements

- Rust toolchain (MSVC on Windows)
- Node.js and pnpm
- WebView2 runtime (already on Windows 10 and 11)

## Run (development)

```sh
pnpm install
pnpm tauri dev
```

## Build (Windows installer)

```sh
pnpm tauri build
```

## Checks

```sh
pnpm typecheck
cargo test --manifest-path src-tauri/Cargo.toml
```

## Layout

- `src/`: React UI. `App.tsx` is the workspace shell, `TerminalView.tsx` is the xterm terminal, `api.ts` calls Rust commands.
- `src-tauri/src/lib.rs`: Tauri setup and commands.
- `src-tauri/src/git.rs`: git worktree list, create, and porcelain parser.
- `src-tauri/src/repos.rs`: saved repository list.
- `src-tauri/src/pty.rs`: terminal sessions with portable-pty.

## Environment

- `WHALE_SHELL`: shell to start in terminals. Default is `pwsh.exe` if found, else `powershell.exe`.
