use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::State;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RemoteMember {
    #[serde(default)]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub agent: String,
    #[serde(default)]
    pub computer: String,
    #[serde(default)]
    pub peer_id: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GroupThread {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub members: Vec<String>,
    #[serde(default)]
    pub created_at: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Group {
    pub id: String,
    pub name: String,
    pub folder: String,
    #[serde(default)]
    pub members: Vec<String>,
    #[serde(default = "default_reply_mode")]
    pub reply_mode: String,
    #[serde(default)]
    pub threads: Vec<GroupThread>,
    #[serde(default)]
    pub remote_members: Vec<RemoteMember>,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GroupMessage {
    pub id: String,
    pub author: String,
    #[serde(default)]
    pub author_name: String,
    pub text: String,
    #[serde(default)]
    pub at: u64,
    #[serde(default)]
    pub thread_id: Option<String>,
}

fn default_reply_mode() -> String {
    "all".to_string()
}

pub struct GroupStore {
    path: PathBuf,
    root: PathBuf,
    groups: Mutex<Vec<Group>>,
    messages_lock: Mutex<()>,
}

impl GroupStore {
    pub fn new(path: PathBuf, root: PathBuf) -> Self {
        let groups: Vec<Group> = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        for group in &groups {
            let home = root.join(&group.folder);
            if let Err(e) = std::fs::create_dir_all(&home) {
                eprintln!("could not prepare group home: {e}");
            }
        }
        Self { path, root, groups: Mutex::new(groups), messages_lock: Mutex::new(()) }
    }

    pub fn list(&self) -> Vec<Group> {
        self.groups.lock().unwrap().clone()
    }

    fn save(&self, groups: &[Group]) -> Result<(), String> {
        let text = serde_json::to_string_pretty(groups).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, text).map_err(|e| format!("could not save groups: {e}"))
    }

    fn home_for(&self, id: &str) -> Result<PathBuf, String> {
        let groups = self.groups.lock().unwrap();
        let group = groups
            .iter()
            .find(|g| g.id == id)
            .ok_or_else(|| "group not found".to_string())?;
        Ok(self.root.join(&group.folder))
    }

    pub fn add(
        &self,
        name: &str,
        members: Vec<String>,
        reply_mode: &str,
        remote_members: Vec<RemoteMember>,
    ) -> Result<Vec<Group>, String> {
        let name = name.trim();
        if name.is_empty() {
            return Err("group name is required".to_string());
        }
        let members = clean_members(members);
        let remote_members = clean_remote_members(remote_members);
        if members.is_empty() && remote_members.is_empty() {
            return Err("group needs at least one member".to_string());
        }
        let mut groups = self.groups.lock().unwrap();
        let mut used: Vec<String> = groups.iter().map(|g| g.folder.clone()).collect();
        let base = format!("group-{}", slugify(name));
        let mut folder = unique_slug(&base, &used);
        while self.root.join(&folder).exists() {
            used.push(folder);
            folder = unique_slug(&base, &used);
        }
        let home = self.root.join(&folder);
        std::fs::create_dir_all(&home).map_err(|e| format!("could not create group home: {e}"))?;
        let room = home.join("room.json");
        if !room.exists() {
            let _ = std::fs::write(&room, "[]");
        }
        let now = now_ms();
        let id = next_group_id(&groups);
        groups.push(Group {
            id,
            name: name.to_string(),
            folder,
            members,
            reply_mode: normalize_reply_mode(reply_mode),
            threads: Vec::new(),
            remote_members,
            created_at: now,
            updated_at: now,
        });
        self.save(&groups)?;
        Ok(groups.clone())
    }

    pub fn update(
        &self,
        id: &str,
        name: &str,
        members: Vec<String>,
        reply_mode: &str,
        remote_members: Vec<RemoteMember>,
    ) -> Result<Vec<Group>, String> {
        let name = name.trim();
        if name.is_empty() {
            return Err("group name is required".to_string());
        }
        let members = clean_members(members);
        let remote_members = clean_remote_members(remote_members);
        if members.is_empty() && remote_members.is_empty() {
            return Err("group needs at least one member".to_string());
        }
        let mut groups = self.groups.lock().unwrap();
        let group = groups
            .iter_mut()
            .find(|g| g.id == id)
            .ok_or_else(|| "group not found".to_string())?;
        group.name = name.to_string();
        group.members = members;
        group.reply_mode = normalize_reply_mode(reply_mode);
        group.remote_members = remote_members;
        group.updated_at = now_ms();
        self.save(&groups)?;
        Ok(groups.clone())
    }

    pub fn remove(&self, id: &str) -> Result<Vec<Group>, String> {
        let mut groups = self.groups.lock().unwrap();
        let removed = groups.iter().find(|g| g.id == id).cloned();
        groups.retain(|g| g.id != id);
        self.save(&groups)?;
        if let Some(group) = removed {
            let home = self.root.join(&group.folder);
            if is_valid_slug(&group.folder)
                && group.folder.starts_with("group-")
                && home.starts_with(&self.root)
                && home != self.root
            {
                let _ = std::fs::remove_dir_all(&home);
            }
        }
        Ok(groups.clone())
    }

    pub fn add_thread(&self, id: &str, title: &str) -> Result<Vec<Group>, String> {
        let mut groups = self.groups.lock().unwrap();
        let group = groups
            .iter_mut()
            .find(|g| g.id == id)
            .ok_or_else(|| "group not found".to_string())?;
        let n = group
            .threads
            .iter()
            .filter_map(|t| t.id.strip_prefix('t').and_then(|x| x.parse::<u64>().ok()))
            .max()
            .unwrap_or(0)
            + 1;
        let title = title.trim();
        let title = if title.is_empty() {
            format!("Thread {n}")
        } else {
            title.chars().take(80).collect()
        };
        group.threads.push(GroupThread {
            id: format!("t{n}"),
            title,
            members: group.members.clone(),
            created_at: now_ms(),
        });
        group.updated_at = now_ms();
        self.save(&groups)?;
        Ok(groups.clone())
    }

    pub fn remove_thread(&self, id: &str, thread_id: &str) -> Result<Vec<Group>, String> {
        let home = {
            let mut groups = self.groups.lock().unwrap();
            let group = groups
                .iter_mut()
                .find(|g| g.id == id)
                .ok_or_else(|| "group not found".to_string())?;
            group.threads.retain(|t| t.id != thread_id);
            group.updated_at = now_ms();
            let folder = group.folder.clone();
            self.save(&groups)?;
            self.root.join(folder)
        };
        let _guard = self.messages_lock.lock().unwrap();
        let path = home.join("room.json");
        if let Ok(text) = std::fs::read_to_string(&path) {
            if let Ok(mut messages) = serde_json::from_str::<Vec<GroupMessage>>(&text) {
                messages.retain(|m| m.thread_id.as_deref() != Some(thread_id));
                if let Ok(body) = serde_json::to_string_pretty(&messages) {
                    let _ = std::fs::write(&path, body);
                }
            }
        }
        Ok(self.list())
    }

    pub fn messages(&self, id: &str) -> Result<Vec<GroupMessage>, String> {
        let home = self.home_for(id)?;
        let text = std::fs::read_to_string(home.join("room.json")).unwrap_or_default();
        if text.trim().is_empty() {
            return Ok(Vec::new());
        }
        Ok(serde_json::from_str(&text).unwrap_or_default())
    }

    pub fn add_message(
        &self,
        id: &str,
        author: &str,
        author_name: &str,
        text: &str,
        thread_id: Option<String>,
    ) -> Result<Vec<GroupMessage>, String> {
        let text = text.trim();
        if text.is_empty() {
            return Err("message is empty".to_string());
        }
        let home = self.home_for(id)?;
        let _guard = self.messages_lock.lock().unwrap();
        std::fs::create_dir_all(&home).map_err(|e| format!("could not create group home: {e}"))?;
        let path = home.join("room.json");
        let mut messages: Vec<GroupMessage> = std::fs::read_to_string(&path)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        let seq = messages
            .iter()
            .filter_map(|m| m.id.strip_prefix('m').and_then(|n| n.parse::<u64>().ok()))
            .max()
            .unwrap_or(0)
            + 1;
        let thread_id = thread_id.filter(|t| !t.trim().is_empty());
        messages.push(GroupMessage {
            id: format!("m{seq}"),
            author: author.to_string(),
            author_name: author_name.trim().to_string(),
            text: text.to_string(),
            at: now_ms(),
            thread_id,
        });
        let body = serde_json::to_string_pretty(&messages).map_err(|e| e.to_string())?;
        std::fs::write(&path, body).map_err(|e| format!("could not save messages: {e}"))?;
        Ok(messages)
    }
}

fn clean_members(members: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for member in members {
        let member = member.trim().to_string();
        if !member.is_empty() && !out.iter().any(|m| m == &member) {
            out.push(member);
        }
    }
    out
}

fn normalize_agent(agent: &str) -> String {
    let agent = agent.trim();
    if agent.is_empty() {
        "claude".to_string()
    } else {
        agent.to_string()
    }
}

fn clean_remote_members(list: Vec<RemoteMember>) -> Vec<RemoteMember> {
    let mut out: Vec<RemoteMember> = Vec::new();
    for item in list {
        let name = item.name.trim().to_string();
        if name.is_empty() {
            continue;
        }
        let computer = if item.computer.trim().is_empty() {
            "remote".to_string()
        } else {
            item.computer.trim().to_string()
        };
        let mut id = item.id.trim().to_string();
        if id.is_empty() || out.iter().any(|m| m.id == id) {
            let max = out
                .iter()
                .filter_map(|m| m.id.strip_prefix('r').and_then(|n| n.parse::<u64>().ok()))
                .max()
                .unwrap_or(0);
            id = format!("r{}", max + 1);
        }
        let peer_id = item
            .peer_id
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty());
        out.push(RemoteMember {
            id,
            name,
            agent: normalize_agent(&item.agent),
            computer,
            peer_id,
        });
    }
    out
}

fn normalize_reply_mode(mode: &str) -> String {
    if mode.trim() == "mentions" {
        "mentions".to_string()
    } else {
        "all".to_string()
    }
}

fn next_group_id(groups: &[Group]) -> String {
    let max = groups
        .iter()
        .filter_map(|g| g.id.strip_prefix('g').and_then(|n| n.parse::<u64>().ok()))
        .max()
        .unwrap_or(0);
    format!("g{}", max + 1)
}

fn is_valid_slug(value: &str) -> bool {
    if value.is_empty() || value.ends_with('-') {
        return false;
    }
    let mut prev_dash = false;
    for (i, ch) in value.chars().enumerate() {
        if ch.is_ascii_lowercase() || ch.is_ascii_digit() {
            prev_dash = false;
        } else if ch == '-' && i > 0 && !prev_dash {
            prev_dash = true;
        } else {
            return false;
        }
    }
    true
}

fn slugify(name: &str) -> String {
    let mut slug = String::new();
    let mut prev_dash = false;
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !slug.is_empty() && !prev_dash {
            slug.push('-');
            prev_dash = true;
        }
    }
    while slug.ends_with('-') {
        slug.pop();
    }
    if slug.is_empty() {
        "group".to_string()
    } else {
        slug
    }
}

fn unique_slug(base: &str, used: &[String]) -> String {
    let mut candidate = base.to_string();
    let mut n = 2;
    loop {
        if !used.iter().any(|f| f == &candidate) {
            return candidate;
        }
        candidate = format!("{base}-{n}");
        n += 1;
    }
}

#[tauri::command]
pub fn load_groups(store: State<GroupStore>) -> Vec<Group> {
    store.list()
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_group(
    store: State<GroupStore>,
    name: String,
    members: Vec<String>,
    reply_mode: String,
    remote_members: Vec<RemoteMember>,
) -> Result<Vec<Group>, String> {
    store.add(&name, members, &reply_mode, remote_members)
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_group(
    store: State<GroupStore>,
    id: String,
    name: String,
    members: Vec<String>,
    reply_mode: String,
    remote_members: Vec<RemoteMember>,
) -> Result<Vec<Group>, String> {
    store.update(&id, &name, members, &reply_mode, remote_members)
}

#[tauri::command]
pub fn remove_group(store: State<GroupStore>, id: String) -> Result<Vec<Group>, String> {
    store.remove(&id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_group_thread(store: State<GroupStore>, id: String, title: String) -> Result<Vec<Group>, String> {
    store.add_thread(&id, &title)
}

#[tauri::command(rename_all = "snake_case")]
pub fn remove_group_thread(
    store: State<GroupStore>,
    id: String,
    thread_id: String,
) -> Result<Vec<Group>, String> {
    store.remove_thread(&id, &thread_id)
}

#[tauri::command]
pub fn load_group_messages(store: State<GroupStore>, id: String) -> Result<Vec<GroupMessage>, String> {
    store.messages(&id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_group_message(
    store: State<GroupStore>,
    id: String,
    author: String,
    author_name: String,
    text: String,
    thread_id: Option<String>,
) -> Result<Vec<GroupMessage>, String> {
    store.add_message(&id, &author, &author_name, &text, thread_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn group_home_and_messages_persist() {
        let dir = std::env::temp_dir().join(format!("whale-v1-groups-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = GroupStore::new(dir.join("groups.json"), dir.join("bots"));
        let groups = store
            .add(
                "Release Team",
                vec!["b1".into(), "b2".into()],
                "mentions",
                vec![RemoteMember {
                    id: String::new(),
                    name: "Mira".into(),
                    agent: "codex".into(),
                    computer: "laptop".into(),
                    peer_id: Some("p1".into()),
                }],
            )
            .unwrap();
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].folder, "group-release-team");
        assert_eq!(groups[0].reply_mode, "mentions");
        assert_eq!(groups[0].remote_members[0].id, "r1");
        assert_eq!(groups[0].remote_members[0].peer_id.as_deref(), Some("p1"));
        let home = dir.join("bots").join(&groups[0].folder);
        assert!(home.join("room.json").exists());
        store.add_message(&groups[0].id, "owner", "You", "Ship it", None).unwrap();
        let with_thread = store.add_thread(&groups[0].id, "Release").unwrap();
        let thread_id = with_thread[0].threads[0].id.clone();
        store
            .add_message(&groups[0].id, "b1", "One", "In thread", Some(thread_id.clone()))
            .unwrap();
        let reopened = GroupStore::new(dir.join("groups.json"), dir.join("bots"));
        let all = reopened.messages(&groups[0].id).unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].thread_id, None);
        assert_eq!(all[1].thread_id.as_deref(), Some(thread_id.as_str()));
        reopened.remove_thread(&groups[0].id, &thread_id).unwrap();
        assert_eq!(reopened.messages(&groups[0].id).unwrap().len(), 1);
        let left = reopened.remove(&groups[0].id).unwrap();
        assert!(left.is_empty());
        assert!(!home.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
