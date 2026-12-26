mod agents;
mod automations;
mod bots;
mod browser;
mod fs;
mod git;
mod groups;
mod hosts;
mod issues;
mod looks;
mod notify;
mod peers;
mod plugins;
mod ports;
mod pty;
mod repos;
mod search;
mod session;
mod sessions;
mod skills;
mod tasks;
mod templates;

use pty::PtyManager;
use repos::RepoStore;
use tauri::Manager;

#[tauri::command]
fn list_worktrees(repo: String) -> Result<Vec<git::Worktree>, String> {
    git::list_worktrees(&repo)
}

#[tauri::command]
fn create_worktree(repo: String, path: String, branch: String) -> Result<git::Worktree, String> {
    git::create_worktree(&repo, &path, &branch)
}

#[tauri::command]
fn load_repos(store: tauri::State<RepoStore>) -> Vec<String> {
    store.list()
}

#[tauri::command]
fn add_repo(store: tauri::State<RepoStore>, path: String) -> Result<Vec<String>, String> {
    store.add(&path)
}

#[tauri::command]
fn remove_repo(store: tauri::State<RepoStore>, path: String) -> Result<Vec<String>, String> {
    store.remove(&path)
}

#[tauri::command]
fn git_status(repo: String) -> Result<Vec<git::ChangedFile>, String> {
    git::status(&repo)
}

#[tauri::command]
fn git_diff(repo: String, path: String, staged: bool) -> Result<String, String> {
    git::diff(&repo, &path, staged)
}

#[tauri::command]
fn git_stage(repo: String, path: String) -> Result<(), String> {
    git::stage(&repo, &path)
}

#[tauri::command]
fn git_unstage(repo: String, path: String) -> Result<(), String> {
    git::unstage(&repo, &path)
}

#[tauri::command]
fn git_revert(repo: String, path: String) -> Result<(), String> {
    git::revert_file(&repo, &path)
}

#[tauri::command]
fn git_commit(repo: String, message: String) -> Result<(), String> {
    git::commit(&repo, &message)
}

#[tauri::command]
fn git_branches(repo: String) -> Result<Vec<git::Branch>, String> {
    git::list_branches(&repo)
}

#[tauri::command]
fn git_checkout(repo: String, branch: String) -> Result<(), String> {
    git::checkout_branch(&repo, &branch)
}

#[tauri::command]
fn git_create_branch(repo: String, branch: String) -> Result<(), String> {
    git::create_branch(&repo, &branch)
}

#[tauri::command]
fn git_delete_branch(repo: String, branch: String) -> Result<(), String> {
    git::delete_branch(&repo, &branch)
}

#[tauri::command]
fn git_stash(repo: String) -> Result<(), String> {
    git::stash(&repo)
}

#[tauri::command]
fn git_stash_pop(repo: String) -> Result<(), String> {
    git::stash_pop(&repo)
}

#[tauri::command]
fn git_stash_list(repo: String) -> Result<Vec<String>, String> {
    git::stash_list(&repo)
}

#[tauri::command]
fn git_pull(repo: String) -> Result<String, String> {
    git::pull(&repo)
}

#[tauri::command]
fn git_push(repo: String) -> Result<String, String> {
    git::push(&repo)
}

#[tauri::command]
fn git_log(repo: String, count: Option<usize>) -> Result<Vec<git::Commit>, String> {
    git::log(&repo, count.unwrap_or(50))
}

#[tauri::command]
fn git_log_file(repo: String, path: String, count: Option<usize>) -> Result<Vec<git::Commit>, String> {
    git::log_file(&repo, &path, count.unwrap_or(50))
}

#[tauri::command]
fn git_blame(repo: String, path: String) -> Result<Vec<git::BlameLine>, String> {
    git::blame(&repo, &path)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PtyManager::default())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(RepoStore::new(dir.join("repos.json")));
            app.manage(session::SessionStore::new(dir.join("session.json")));
            let bot_store =
                std::sync::Arc::new(bots::BotStore::new(dir.join("bots.json"), dir.join("bots")));
            app.manage(bot_store.clone());
            let automation_store = std::sync::Arc::new(automations::AutomationStore::new(
                dir.join("automations.json"),
            ));
            app.manage(automation_store.clone());
            automations::spawn_scheduler(bot_store, automation_store, app.handle().clone());
            let peer_store = std::sync::Arc::new(peers::PeerStore::new(
                dir.join("peers.json"),
                dir.join("peer-work"),
            ));
            app.manage(peer_store.clone());
            peers::PeerStore::start_if_allowed(&peer_store);
            app.manage(groups::GroupStore::new(dir.join("groups.json"), dir.join("bots")));
            app.manage(hosts::HostStore::new(dir.join("hosts.json")));
            app.manage(issues::IntegrationStore::new(dir.join("integrations.json")));
            app.manage(std::sync::Arc::new(plugins::PluginStore::new(
                dir.join("plugins.json"),
            )));
            Ok(())
        })
        .    invoke_handler(tauri::generate_handler![
            list_worktrees,
            create_worktree,
            load_repos,
            add_repo,
            remove_repo,
            git_status,
            git_diff,
            git_stage,
                         git_unstage,
             git_revert,
            git_commit,
            git_branches,
            git_checkout,
            git_create_branch,
            git_delete_branch,
            git_stash,
            git_stash_pop,
            git_stash_list,
            git_pull,
            git_push,
            git_log,
            git_log_file,
            git_blame,
            fs::list_dir,
            fs::read_file,
            fs::write_file,
            fs::create_entry,
            fs::rename_entry,
            fs::delete_entry,
            fs::open_in_default_app,
            fs::search_files,
            session::load_session,
            session::save_session,
            browser::browser_open,
            browser::browser_navigate,
            browser::browser_set_bounds,
            browser::browser_set_visible,
            browser::browser_action,
            browser::browser_pick_element,
            browser::browser_close,
            search::search_content,
            bots::load_bots,
            bots::add_bot,
            bots::update_bot,
            bots::set_bot_enabled,
            bots::set_bot_look,
            bots::set_bot_project,
            looks::load_bot_looks,
            bots::get_bot_home,
            bots::save_bot_file,
            bots::remove_bot,
            bots::load_bot_chats,
            bots::new_bot_chat,
            bots::rename_bot_chat,
            bots::delete_bot_chat,
            bots::set_active_bot_chat,
            bots::add_bot_chat_message,
            bots::load_bot_items,
            bots::add_bot_item,
            bots::set_bot_item_status,
            bots::remove_bot_item,
            bots::load_bot_item_counts,
            bots::load_bot_skills,
            bots::set_bot_skill,
            bots::load_bot_memory,
            bots::add_bot_memory_fact,
            bots::forget_bot_memory_fact,
            templates::load_bot_templates,
            skills::load_bot_skill_catalog,
            tasks::load_tasks,
            automations::load_automations,
            automations::add_automation,
            automations::update_automation,
            automations::set_automation_enabled,
            automations::remove_automation,
            automations::run_automation_now,
            groups::load_groups,
            hosts::load_hosts,
            hosts::add_host,
            hosts::update_host,
            hosts::remove_host,
            hosts::host_ssh_command,
            issues::load_integrations,
            issues::save_integrations,
            issues::list_github_issues,
            issues::list_linear_issues,
            ports::list_ports,
            sessions::search_chats,
            plugins::list_plugins,
            plugins::save_plugin,
            plugins::delete_plugin,
            notify::notify,
            groups::add_group,
            groups::update_group,
            groups::remove_group,
            groups::load_group_messages,
            groups::add_group_message,
            groups::add_group_thread,
            groups::remove_group_thread,
            peers::load_peer_state,
            peers::add_peer,
            peers::remove_peer,
            peers::set_peer_allow,
            peers::ping_peer,
            peers::run_peer_prompt,
            agents::run_agent_prompt,
            pty::terminal_open,
            pty::terminal_write,
            pty::terminal_resize,
            pty::terminal_close,
        ])

        .run(tauri::generate_context!())
        .expect("error while running Whale");
}
