use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::automations::AutomationStore;
use crate::skills;
use crate::templates;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Bot {
    pub id: String,
    pub name: String,
    pub folder: String,
    pub agent: String,
    pub enabled: bool,
    #[serde(default)]
    pub avatar: String,
    #[serde(default)]
    pub outfit: String,
    #[serde(default)]
    pub project: String,
    #[serde(default)]
    pub home: String,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Serialize)]
pub struct BotHome {
    pub home: String,
    pub soul: String,
    pub memory: String,
}

#[derive(Serialize)]
pub struct BotSkills {
    pub enabled: Vec<String>,
    pub catalog: Vec<skills::SkillInfo>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct MemoryFact {
    pub line: usize,
    pub date: Option<String>,
    pub text: String,
    pub source: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ChatMessage {
    pub id: String,
    pub role: String,
    pub text: String,
    #[serde(default)]
    pub at: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BotChat {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub updated_at: u64,
    #[serde(default)]
    pub messages: Vec<ChatMessage>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BotChats {
    #[serde(default)]
    pub active_chat_id: Option<String>,
    #[serde(default)]
    pub chats: Vec<BotChat>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BotItem {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub chat_id: Option<String>,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Deserialize)]
struct LegacyBot {
    id: String,
    name: String,
    #[serde(default)]
    agent: String,
    #[serde(default)]
    folder: String,
    #[serde(default = "default_true")]
    enabled: bool,
    #[serde(default)]
    avatar: String,
    #[serde(default)]
    outfit: String,
    #[serde(default)]
    project: String,
    #[serde(default)]
    instructions: String,
    #[serde(default)]
    memory: String,
    #[serde(default)]
    created_at: u64,
    #[serde(default)]
    updated_at: u64,
}

fn default_true() -> bool {
    true
}

pub struct BotStore {
    path: PathBuf,
    root: PathBuf,
    bots: Mutex<Vec<Bot>>,
    chats_lock: Mutex<()>,
    items_lock: Mutex<()>,
    skills_lock: Mutex<()>,
}

impl BotStore {
    pub fn new(path: PathBuf, root: PathBuf) -> Self {
        let legacy: Vec<LegacyBot> = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        let mut bots: Vec<Bot> = Vec::new();
        let mut used: Vec<String> = Vec::new();
        for item in legacy {
            let raw_folder = if is_valid_slug(&item.folder) {
                item.folder.clone()
            } else {
                slugify(&item.name)
            };
            let folder = unique_slug(&raw_folder, &used);
            used.push(folder.clone());
            let home = root.join(&folder);
            let name = if item.name.trim().is_empty() {
                "Bot".to_string()
            } else {
                item.name.trim().to_string()
            };
            let bot = Bot {
                id: item.id,
                name: name.clone(),
                folder,
                agent: normalize_agent(&item.agent),
                enabled: item.enabled,
                avatar: item.avatar,
                outfit: item.outfit,
                project: item.project,
                home: home.to_string_lossy().to_string(),
                created_at: item.created_at,
                updated_at: item.updated_at,
            };
            let soul_override = if item.instructions.trim().is_empty() {
                None
            } else {
                Some(format!("# {name}\n\n{}\n", item.instructions.trim()))
            };
            let memory_override = if item.memory.trim().is_empty() {
                None
            } else {
                Some(item.memory)
            };
            if let Err(e) = sync_home(&home, &bot, soul_override.as_deref(), memory_override.as_deref()) {
                eprintln!("could not prepare bot home: {e}");
            }
            bots.push(bot);
        }
        let store = Self {
            path,
            root,
            bots: Mutex::new(bots),
            chats_lock: Mutex::new(()),
            items_lock: Mutex::new(()),
            skills_lock: Mutex::new(()),
        };
        let list = store.list();
        let _ = store.save(&list);
        store
    }

    pub fn list(&self) -> Vec<Bot> {
        self.bots.lock().unwrap().clone()
    }

    pub fn get(&self, id: &str) -> Option<Bot> {
        self.bots.lock().unwrap().iter().find(|b| b.id == id).cloned()
    }

    fn save(&self, bots: &[Bot]) -> Result<(), String> {
        let text = serde_json::to_string_pretty(bots).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, text).map_err(|e| format!("could not save bots: {e}"))
    }

    #[cfg(test)]
    pub fn add(&self, name: &str, agent: &str) -> Result<Vec<Bot>, String> {
        self.add_with_template(name, agent, None)
    }

    pub fn add_with_template(
        &self,
        name: &str,
        agent: &str,
        template: Option<&templates::BotTemplate>,
    ) -> Result<Vec<Bot>, String> {
        let name = name.trim();
        if name.is_empty() {
            return Err("bot name is required".to_string());
        }
        let mut bots = self.bots.lock().unwrap();
        let mut used: Vec<String> = bots.iter().map(|b| b.folder.clone()).collect();
        let base = slugify(name);
        let mut folder = unique_slug(&base, &used);
        while self.root.join(&folder).exists() {
            used.push(folder);
            folder = unique_slug(&base, &used);
        }
        let home = self.root.join(&folder);
        let id = next_id(&bots);
        let now = now_ms();
        let bot = Bot {
            id,
            name: name.to_string(),
            folder,
            agent: normalize_agent(agent),
            enabled: true,
            avatar: template.map(|t| t.avatar.to_string()).unwrap_or_default(),
            outfit: String::new(),
            project: String::new(),
            home: home.to_string_lossy().to_string(),
            created_at: now,
            updated_at: now,
        };
        let soul = template.map(|t| templates::soul_for(name, t));
        let memory = template.and_then(templates::memory_for);
        sync_home(&home, &bot, soul.as_deref(), memory.as_deref())?;
        if let Some(tpl) = template {
            let enabled: Vec<String> = tpl
                .skills
                .iter()
                .filter(|id| skills::get(id).is_some())
                .map(|id| id.to_string())
                .collect();
            for id in &enabled {
                if let Some(skill) = skills::get(id) {
                    let _ = write_skill_file(&home, &skill);
                }
            }
            let _ = write_enabled_skills(&home, &enabled);
        }
        bots.push(bot);
        self.save(&bots)?;
        Ok(bots.clone())
    }

    pub fn update(&self, id: &str, name: &str, agent: &str) -> Result<Vec<Bot>, String> {
        let name = name.trim();
        if name.is_empty() {
            return Err("bot name is required".to_string());
        }
        let mut bots = self.bots.lock().unwrap();
        let bot = bots
            .iter_mut()
            .find(|b| b.id == id)
            .ok_or_else(|| "bot not found".to_string())?;
        bot.name = name.to_string();
        bot.agent = normalize_agent(agent);
        bot.updated_at = now_ms();
        let snapshot = bot.clone();
        sync_home(Path::new(&snapshot.home), &snapshot, None, None)?;
        self.save(&bots)?;
        Ok(bots.clone())
    }

    pub fn set_project(&self, id: &str, project: &str) -> Result<Vec<Bot>, String> {
        let project = project.trim();
        if !project.is_empty() && !Path::new(project).is_dir() {
            return Err(format!("folder does not exist: {project}"));
        }
        let mut bots = self.bots.lock().unwrap();
        let bot = bots
            .iter_mut()
            .find(|b| b.id == id)
            .ok_or_else(|| "bot not found".to_string())?;
        bot.project = project.to_string();
        bot.updated_at = now_ms();
        self.save(&bots)?;
        Ok(bots.clone())
    }

    pub fn set_look(&self, id: &str, avatar: &str, outfit: &str) -> Result<Vec<Bot>, String> {
        let avatar = avatar.trim();
        if avatar.chars().count() > 8 {
            return Err("avatar is too long".to_string());
        }
        let outfit = outfit.trim();
        if !crate::looks::is_known_outfit(outfit) {
            return Err("unknown outfit".to_string());
        }
        let mut bots = self.bots.lock().unwrap();
        let bot = bots
            .iter_mut()
            .find(|b| b.id == id)
            .ok_or_else(|| "bot not found".to_string())?;
        bot.avatar = avatar.to_string();
        bot.outfit = outfit.to_string();
        bot.updated_at = now_ms();
        self.save(&bots)?;
        Ok(bots.clone())
    }

    pub fn set_enabled(&self, id: &str, enabled: bool) -> Result<Vec<Bot>, String> {
        let mut bots = self.bots.lock().unwrap();
        let bot = bots
            .iter_mut()
            .find(|b| b.id == id)
            .ok_or_else(|| "bot not found".to_string())?;
        bot.enabled = enabled;
        bot.updated_at = now_ms();
        self.save(&bots)?;
        Ok(bots.clone())
    }

    pub fn remove(&self, id: &str) -> Result<Vec<Bot>, String> {
        let mut bots = self.bots.lock().unwrap();
        let removed = bots.iter().find(|b| b.id == id).cloned();
        bots.retain(|b| b.id != id);
        self.save(&bots)?;
        if let Some(bot) = removed {
            let home = PathBuf::from(&bot.home);
            if is_valid_slug(&bot.folder) && home.starts_with(&self.root) && home != self.root {
                let _ = std::fs::remove_dir_all(&home);
            }
        }
        Ok(bots.clone())
    }

    pub fn read_home(&self, id: &str) -> Result<BotHome, String> {
        let home = {
            let bots = self.bots.lock().unwrap();
            let bot = bots
                .iter()
                .find(|b| b.id == id)
                .ok_or_else(|| "bot not found".to_string())?;
            PathBuf::from(&bot.home)
        };
        let soul = std::fs::read_to_string(home.join("SOUL.md")).unwrap_or_default();
        let memory = std::fs::read_to_string(home.join("MEMORY.md")).unwrap_or_default();
        Ok(BotHome {
            home: home.to_string_lossy().to_string(),
            soul,
            memory,
        })
    }

    pub fn write_file(&self, id: &str, file: &str, text: &str) -> Result<(), String> {
        if file != "SOUL.md" && file != "MEMORY.md" {
            return Err("unknown bot file".to_string());
        }
        let home = {
            let bots = self.bots.lock().unwrap();
            let bot = bots
                .iter()
                .find(|b| b.id == id)
                .ok_or_else(|| "bot not found".to_string())?;
            PathBuf::from(&bot.home)
        };
        std::fs::create_dir_all(&home).map_err(|e| format!("could not create bot home: {e}"))?;
        std::fs::write(home.join(file), text).map_err(|e| format!("could not save {file}: {e}"))
    }

    fn bot_home(&self, id: &str) -> Result<PathBuf, String> {
        let bots = self.bots.lock().unwrap();
        let bot = bots
            .iter()
            .find(|b| b.id == id)
            .ok_or_else(|| "bot not found".to_string())?;
        Ok(PathBuf::from(&bot.home))
    }

    pub fn load_memory(&self, id: &str) -> Result<Vec<MemoryFact>, String> {
        let home = self.bot_home(id)?;
        let text = std::fs::read_to_string(home.join("MEMORY.md")).unwrap_or_else(|_| memory_seed());
        Ok(parse_facts(&text))
    }

    pub fn add_memory_fact(&self, id: &str, text: &str, date: &str) -> Result<Vec<MemoryFact>, String> {
        let text: String = text.replace(['\r', '\n'], " ").trim().to_string();
        if text.is_empty() {
            return Err("fact is empty".to_string());
        }
        let home = self.bot_home(id)?;
        std::fs::create_dir_all(&home).map_err(|e| format!("could not create bot home: {e}"))?;
        let path = home.join("MEMORY.md");
        let before = std::fs::read_to_string(&path).unwrap_or_else(|_| memory_seed());
        let facts = parse_facts(&before);
        let key = normalize_fact(&text);
        if facts.iter().any(|f| normalize_fact(&f.text) == key) {
            return Ok(facts);
        }
        let line = match sanitize_date(date) {
            Some(d) => format!("- {d} {text}"),
            None => format!("- {text}"),
        };
        let mut lines: Vec<&str> = before.lines().collect();
        let updated = match facts.iter().map(|f| f.line).min() {
            Some(at) => {
                lines.insert(at, &line);
                let mut out = lines.join("\n");
                out.push('\n');
                out
            }
            None => {
                let body = before.trim_end();
                if body.is_empty() {
                    format!("{line}\n")
                } else {
                    format!("{body}\n\n{line}\n")
                }
            }
        };
        std::fs::write(&path, &updated).map_err(|e| format!("could not save MEMORY.md: {e}"))?;
        Ok(parse_facts(&updated))
    }

    pub fn forget_memory_fact(&self, id: &str, text: &str) -> Result<Vec<MemoryFact>, String> {
        let home = self.bot_home(id)?;
        let path = home.join("MEMORY.md");
        let before = std::fs::read_to_string(&path).unwrap_or_default();
        let facts = parse_facts(&before);
        let key = normalize_fact(text);
        let Some(target) = facts.iter().find(|f| normalize_fact(&f.text) == key) else {
            return Ok(facts);
        };
        let mut lines: Vec<&str> = before.lines().collect();
        lines.remove(target.line);
        let mut updated = lines.join("\n");
        if !updated.is_empty() {
            updated.push('\n');
        }
        std::fs::write(&path, &updated).map_err(|e| format!("could not save MEMORY.md: {e}"))?;
        Ok(parse_facts(&updated))
    }

    fn chats_path(&self, id: &str) -> Result<PathBuf, String> {
        let bots = self.bots.lock().unwrap();
        let bot = bots
            .iter()
            .find(|b| b.id == id)
            .ok_or_else(|| "bot not found".to_string())?;
        Ok(PathBuf::from(&bot.home).join("chats.json"))
    }

    pub fn load_chats(&self, id: &str) -> Result<BotChats, String> {
        let path = self.chats_path(id)?;
        let _guard = self.chats_lock.lock().unwrap();
        let mut chats = read_chats(&path);
        ensure_seed_chat(&mut chats);
        write_chats(&path, &chats)?;
        Ok(chats)
    }

    pub fn new_chat(&self, id: &str, title: &str) -> Result<BotChats, String> {
        let path = self.chats_path(id)?;
        let _guard = self.chats_lock.lock().unwrap();
        let mut chats = read_chats(&path);
        ensure_seed_chat(&mut chats);
        let n = chats
            .chats
            .iter()
            .filter_map(|c| c.id.strip_prefix('c').and_then(|x| x.parse::<u64>().ok()))
            .max()
            .unwrap_or(0)
            + 1;
        let title = title.trim();
        let title = if title.is_empty() {
            format!("Chat {n}")
        } else {
            title.chars().take(64).collect()
        };
        let now = now_ms();
        chats.chats.push(BotChat {
            id: format!("c{n}"),
            title,
            created_at: now,
            updated_at: now,
            messages: Vec::new(),
        });
        chats.active_chat_id = Some(format!("c{n}"));
        write_chats(&path, &chats)?;
        Ok(chats)
    }

    pub fn rename_chat(&self, id: &str, chat_id: &str, title: &str) -> Result<BotChats, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("chat title is required".to_string());
        }
        let path = self.chats_path(id)?;
        let _guard = self.chats_lock.lock().unwrap();
        let mut chats = read_chats(&path);
        let chat = chats
            .chats
            .iter_mut()
            .find(|c| c.id == chat_id)
            .ok_or_else(|| "chat not found".to_string())?;
        chat.title = title.chars().take(64).collect();
        chat.updated_at = now_ms();
        write_chats(&path, &chats)?;
        Ok(chats)
    }

    pub fn delete_chat(&self, id: &str, chat_id: &str) -> Result<BotChats, String> {
        let path = self.chats_path(id)?;
        let _guard = self.chats_lock.lock().unwrap();
        let mut chats = read_chats(&path);
        if chats.chats.len() <= 1 {
            return Err("cannot delete the last chat".to_string());
        }
        chats.chats.retain(|c| c.id != chat_id);
        if chats.active_chat_id.as_deref() == Some(chat_id) {
            chats.active_chat_id = chats.chats.first().map(|c| c.id.clone());
        }
        write_chats(&path, &chats)?;
        Ok(chats)
    }

    pub fn set_active_chat(&self, id: &str, chat_id: &str) -> Result<BotChats, String> {
        let path = self.chats_path(id)?;
        let _guard = self.chats_lock.lock().unwrap();
        let mut chats = read_chats(&path);
        ensure_seed_chat(&mut chats);
        if !chats.chats.iter().any(|c| c.id == chat_id) {
            return Err("chat not found".to_string());
        }
        chats.active_chat_id = Some(chat_id.to_string());
        write_chats(&path, &chats)?;
        Ok(chats)
    }

    pub fn add_chat_message(
        &self,
        id: &str,
        chat_id: &str,
        role: &str,
        text: &str,
    ) -> Result<BotChats, String> {
        let (text, needs) = if role == "assistant" {
            extract_needs_you(text)
        } else {
            (text.trim().to_string(), Vec::new())
        };
        let text = if text.trim().is_empty() && !needs.is_empty() {
            format!("Needs you: {}", needs[0].0)
        } else {
            text.trim().to_string()
        };
        if text.is_empty() {
            return Err("message is empty".to_string());
        }
        let path = self.chats_path(id)?;
        let _guard = self.chats_lock.lock().unwrap();
        let mut chats = read_chats(&path);
        let chat = chats
            .chats
            .iter_mut()
            .find(|c| c.id == chat_id)
            .ok_or_else(|| "chat not found".to_string())?;
        let seq = chat
            .messages
            .iter()
            .filter_map(|m| m.id.strip_prefix('m').and_then(|n| n.parse::<u64>().ok()))
            .max()
            .unwrap_or(0)
            + 1;
        let now = now_ms();
        chat.messages.push(ChatMessage {
            id: format!("m{seq}"),
            role: role.to_string(),
            text: text.to_string(),
            at: now,
        });
        chat.updated_at = now;
        write_chats(&path, &chats)?;
        for (title, body) in needs {
            let _ = self.add_item(id, &title, &body, Some(chat_id.to_string()));
        }
        Ok(chats)
    }

    pub fn load_skills(&self, id: &str) -> Result<BotSkills, String> {
        let home = self.bot_home(id)?;
        let enabled = read_enabled_skills(&home)
            .into_iter()
            .filter(|s| skills::get(s).is_some())
            .collect();
        Ok(BotSkills { enabled, catalog: skills::list() })
    }

    pub fn set_skill(&self, id: &str, skill_id: &str, enabled: bool) -> Result<BotSkills, String> {
        let skill = skills::get(skill_id).ok_or_else(|| "unknown skill".to_string())?;
        let home = self.bot_home(id)?;
        let _guard = self.skills_lock.lock().unwrap();
        let mut ids = read_enabled_skills(&home);
        if enabled {
            if !ids.iter().any(|s| s == skill_id) {
                ids.push(skill_id.to_string());
            }
            write_skill_file(&home, &skill)?;
        } else {
            ids.retain(|s| s != skill_id);
            let path = home.join("skills").join(format!("{skill_id}.md"));
            let _ = std::fs::remove_file(path);
        }
        ids.sort();
        write_enabled_skills(&home, &ids)?;
        Ok(BotSkills { enabled: ids, catalog: skills::list() })
    }

    fn items_path(&self, id: &str) -> Result<PathBuf, String> {
        self.bot_home(id).map(|h| h.join("items.json"))
    }

    pub fn load_items(&self, id: &str) -> Result<Vec<BotItem>, String> {
        let path = self.items_path(id)?;
        let _guard = self.items_lock.lock().unwrap();
        Ok(read_items(&path))
    }

    pub fn add_item(
        &self,
        id: &str,
        title: &str,
        body: &str,
        chat_id: Option<String>,
    ) -> Result<Vec<BotItem>, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("item title is required".to_string());
        }
        let path = self.items_path(id)?;
        let _guard = self.items_lock.lock().unwrap();
        let mut items = read_items(&path);
        let next = items
            .iter()
            .filter_map(|i| i.id.strip_prefix('i').and_then(|n| n.parse::<u64>().ok()))
            .max()
            .unwrap_or(0)
            + 1;
        let now = now_ms();
        items.insert(
            0,
            BotItem {
                id: format!("i{next}"),
                title: title.chars().take(120).collect(),
                body: body.trim().chars().take(4000).collect(),
                status: "open".to_string(),
                chat_id: chat_id.map(|c| c.trim().to_string()).filter(|c| !c.is_empty()),
                created_at: now,
                updated_at: now,
            },
        );
        write_items(&path, &items)?;
        Ok(items)
    }

    pub fn set_item_status(&self, id: &str, item_id: &str, status: &str) -> Result<Vec<BotItem>, String> {
        let status = status.trim();
        if !matches!(status, "open" | "done" | "dismissed") {
            return Err("unknown item status".to_string());
        }
        let path = self.items_path(id)?;
        let _guard = self.items_lock.lock().unwrap();
        let mut items = read_items(&path);
        let item = items
            .iter_mut()
            .find(|i| i.id == item_id)
            .ok_or_else(|| "item not found".to_string())?;
        item.status = status.to_string();
        item.updated_at = now_ms();
        write_items(&path, &items)?;
        Ok(items)
    }

    pub fn remove_item(&self, id: &str, item_id: &str) -> Result<Vec<BotItem>, String> {
        let path = self.items_path(id)?;
        let _guard = self.items_lock.lock().unwrap();
        let mut items = read_items(&path);
        items.retain(|i| i.id != item_id);
        write_items(&path, &items)?;
        Ok(items)
    }

    pub fn item_counts(&self) -> std::collections::HashMap<String, usize> {
        let mut counts = std::collections::HashMap::new();
        for bot in self.list() {
            let open = read_items(&PathBuf::from(&bot.home).join("items.json"))
                .iter()
                .filter(|i| i.status == "open")
                .count();
            if open > 0 {
                counts.insert(bot.id, open);
            }
        }
        counts
    }
}

fn extract_needs_you(text: &str) -> (String, Vec<(String, String)>) {
    let mut needs = Vec::new();
    let mut kept: Vec<&str> = Vec::new();
    for raw in text.lines() {
        let trimmed = raw.trim();
        let parsed = trimmed
            .strip_prefix("[[needs-you:")
            .and_then(|rest| rest.strip_suffix("]]"));
        if let Some(inner) = parsed {
            let mut parts = inner.splitn(2, '|');
            let title = parts.next().unwrap_or("").trim();
            let body = parts.next().unwrap_or("").trim();
            if !title.is_empty() && needs.len() < 5 {
                needs.push((
                    title.chars().take(120).collect(),
                    body.chars().take(4000).collect(),
                ));
                continue;
            }
        }
        kept.push(raw);
    }
    (kept.join("\n").trim().to_string(), needs)
}

fn skills_path(home: &Path) -> PathBuf {
    home.join("skills.json")
}

fn read_enabled_skills(home: &Path) -> Vec<String> {
    std::fs::read_to_string(skills_path(home))
        .ok()
        .and_then(|text| serde_json::from_str::<Vec<String>>(&text).ok())
        .unwrap_or_default()
}

fn write_enabled_skills(home: &Path, ids: &[String]) -> Result<(), String> {
    std::fs::create_dir_all(home).map_err(|e| format!("could not create bot home: {e}"))?;
    let text = serde_json::to_string_pretty(ids).map_err(|e| e.to_string())?;
    std::fs::write(skills_path(home), text).map_err(|e| format!("could not save skills: {e}"))
}

fn write_skill_file(home: &Path, skill: &skills::SkillDoc) -> Result<(), String> {
    let dir = home.join("skills");
    std::fs::create_dir_all(&dir).map_err(|e| format!("could not create skills folder: {e}"))?;
    std::fs::write(
        dir.join(format!("{}.md", skill.info.id)),
        skills::doc_text(skill),
    )
    .map_err(|e| format!("could not save skill: {e}"))
}

fn read_items(path: &Path) -> Vec<BotItem> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn write_items(path: &Path, items: &[BotItem]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("could not create bot home: {e}"))?;
    }
    let text = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    std::fs::write(path, text).map_err(|e| format!("could not save items: {e}"))
}

fn read_chats(path: &Path) -> BotChats {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_else(|| BotChats { active_chat_id: None, chats: Vec::new() })
}

fn write_chats(path: &Path, chats: &BotChats) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("could not create bot home: {e}"))?;
    }
    let text = serde_json::to_string_pretty(chats).map_err(|e| e.to_string())?;
    std::fs::write(path, text).map_err(|e| format!("could not save chats: {e}"))
}

fn ensure_seed_chat(chats: &mut BotChats) {
    if chats.chats.is_empty() {
        let now = now_ms();
        chats.chats.push(BotChat {
            id: "c1".to_string(),
            title: "Home chat".to_string(),
            created_at: now,
            updated_at: now,
            messages: Vec::new(),
        });
    }
    let active_ok = chats
        .active_chat_id
        .as_deref()
        .map(|id| chats.chats.iter().any(|c| c.id == id))
        .unwrap_or(false);
    if !active_ok {
        chats.active_chat_id = chats.chats.first().map(|c| c.id.clone());
    }
}

const MEMORY_SEED_INTRO: &str = "One line per fact, newest first. Longer notes go in memory/<topic>.md.";
const SOURCE_SEP: &str = " · from: ";

fn normalize_fact(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn sanitize_date(date: &str) -> Option<String> {
    let date = date.trim();
    let bytes = date.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    for (i, b) in bytes.iter().enumerate() {
        if i == 4 || i == 7 {
            continue;
        }
        if !b.is_ascii_digit() {
            return None;
        }
    }
    Some(date.to_string())
}

fn parse_fact(raw: &str) -> Option<MemoryFact> {
    let plain = raw.trim();
    if plain.is_empty() || plain == MEMORY_SEED_INTRO {
        return None;
    }
    if plain.starts_with('#') || plain.starts_with('|') || plain.starts_with("<!--") {
        return None;
    }
    if plain.chars().all(|c| matches!(c, '*' | '_' | '=' | ':' | '-' | ' ')) {
        return None;
    }
    let trimmed = raw.trim_start();
    let body = if let Some(rest) = trimmed.strip_prefix("- ") {
        rest.trim()
    } else if let Some(rest) = trimmed.strip_prefix("* ") {
        rest.trim()
    } else {
        plain
    };
    if body.is_empty() {
        return None;
    }
    let (date, rest) = split_fact_date(body);
    let (text, source) = match rest.rfind(SOURCE_SEP) {
        Some(at) if at > 0 => {
            let source = rest[at + SOURCE_SEP.len()..].trim();
            (
                rest[..at].trim().to_string(),
                if source.is_empty() {
                    None
                } else {
                    Some(source.to_string())
                },
            )
        }
        _ => (rest.trim().to_string(), None),
    };
    if text.is_empty() {
        return None;
    }
    Some(MemoryFact { line: 0, date, text, source })
}

fn split_fact_date(body: &str) -> (Option<String>, &str) {
    let prefix: String = body.chars().take(10).collect();
    if prefix.len() != 10 || sanitize_date(&prefix).is_none() {
        return (None, body);
    }
    let rest = &body[10..];
    let trimmed = rest.trim_start_matches([' ', ':', '-', '\t']);
    if trimmed.len() == rest.len() {
        return (None, body);
    }
    (Some(prefix), trimmed.trim_start_matches('\u{2014}').trim_start())
}

fn parse_facts(text: &str) -> Vec<MemoryFact> {
    let mut facts = Vec::new();
    let mut in_fence = false;
    for (i, raw) in text.lines().enumerate() {
        let plain = raw.trim();
        if plain.starts_with("```") || plain.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        if let Some(mut fact) = parse_fact(raw) {
            fact.line = i;
            facts.push(fact);
        }
    }
    facts
}

fn normalize_agent(agent: &str) -> String {
    let agent = agent.trim();
    if agent.is_empty() {
        "claude".to_string()
    } else {
        agent.to_string()
    }
}

fn next_id(bots: &[Bot]) -> String {
    let max = bots
        .iter()
        .filter_map(|b| b.id.strip_prefix('b').and_then(|n| n.parse::<u64>().ok()))
        .max()
        .unwrap_or(0);
    format!("b{}", max + 1)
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
        "bot".to_string()
    } else {
        slug
    }
}

fn unique_slug(base: &str, used: &[String]) -> String {
    let base = if base.is_empty() { "bot".to_string() } else { base.to_string() };
    let mut candidate = base.clone();
    let mut n = 2;
    loop {
        if !used.iter().any(|f| f == &candidate) {
            return candidate;
        }
        candidate = format!("{base}-{n}");
        n += 1;
    }
}

fn starter_soul(name: &str) -> String {
    format!(
        "# {name}\n\nDescribe {name} here: what it is for, how it talks, and what it must never do.\n"
    )
}

fn memory_seed() -> String {
    "# Memory\n\nOne line per fact, newest first. Longer notes go in memory/<topic>.md.\n".to_string()
}

fn agents_md(bot: &Bot) -> String {
    format!(
        "# {}\n\nYou are {}, a bot that runs in Whale. This folder is your home.\n\n- SOUL.md says who you are and how you work. Change it only when your owner asks.\n- MEMORY.md is your memory: one line per fact, details in memory/<topic>.md.\n- Skill notes are in skills/<name>.md; read the one that fits the task.\n- To ask your owner for a decision, write a line [[needs-you: short title | details]] in your reply. Whale moves it into their Needs you list.\n\nWhale writes this file, CLAUDE.md and bot.json; edits to them are replaced.\n",
        bot.name, bot.name
    )
}

fn bot_json(bot: &Bot) -> String {
    let value = serde_json::json!({
        "id": bot.id,
        "name": bot.name,
        "agent": bot.agent,
    });
    format!("{}\n", serde_json::to_string_pretty(&value).unwrap_or_default())
}

fn write_if_missing(path: &Path, text: String) -> Result<(), String> {
    if path.exists() {
        return Ok(());
    }
    std::fs::write(path, text).map_err(|e| format!("could not write {}: {e}", path.display()))
}

fn write_generated(path: &Path, text: &str) -> Result<(), String> {
    if std::fs::read_to_string(path).ok().as_deref() == Some(text) {
        return Ok(());
    }
    std::fs::write(path, text).map_err(|e| format!("could not write {}: {e}", path.display()))
}

fn sync_home(
    home: &Path,
    bot: &Bot,
    soul_override: Option<&str>,
    memory_override: Option<&str>,
) -> Result<(), String> {
    std::fs::create_dir_all(home.join("memory"))
        .map_err(|e| format!("could not create bot home: {e}"))?;
    let soul = soul_override
        .map(|s| s.to_string())
        .unwrap_or_else(|| starter_soul(&bot.name));
    write_if_missing(&home.join("SOUL.md"), soul)?;
    let memory = memory_override
        .map(|s| s.to_string())
        .unwrap_or_else(memory_seed);
    write_if_missing(&home.join("MEMORY.md"), memory)?;
    write_generated(&home.join("AGENTS.md"), &agents_md(bot))?;
    write_generated(&home.join("CLAUDE.md"), "@AGENTS.md\n")?;
    write_generated(&home.join("bot.json"), &bot_json(bot))?;
    Ok(())
}

#[tauri::command]
pub fn load_bots(store: State<Arc<BotStore>>) -> Vec<Bot> {
    store.list()
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_bot(
    store: State<Arc<BotStore>>,
    auto_store: State<Arc<AutomationStore>>,
    name: String,
    agent: String,
    template_id: Option<String>,
) -> Result<Vec<Bot>, String> {
    let template = template_id.as_deref().and_then(templates::get);
    let list = store.add_with_template(&name, &agent, template)?;
    if let (Some(tpl), Some(bot)) = (template, list.last()) {
        if let Some(schedule) = tpl.automation {
            auto_store.add_disabled(schedule.name, &bot.id, schedule.prompt, schedule.every_minutes, None)?;
        }
    }
    Ok(list)
}

#[tauri::command]
pub fn update_bot(
    store: State<Arc<BotStore>>,
    id: String,
    name: String,
    agent: String,
) -> Result<Vec<Bot>, String> {
    store.update(&id, &name, &agent)
}

#[tauri::command]
pub fn set_bot_enabled(store: State<Arc<BotStore>>, id: String, enabled: bool) -> Result<Vec<Bot>, String> {
    store.set_enabled(&id, enabled)
}

#[tauri::command]
pub fn set_bot_project(
    store: State<Arc<BotStore>>,
    id: String,
    project: String,
) -> Result<Vec<Bot>, String> {
    store.set_project(&id, &project)
}

#[tauri::command]
pub fn set_bot_look(
    store: State<Arc<BotStore>>,
    id: String,
    avatar: String,
    outfit: String,
) -> Result<Vec<Bot>, String> {
    store.set_look(&id, &avatar, &outfit)
}

#[tauri::command]
pub fn get_bot_home(store: State<Arc<BotStore>>, id: String) -> Result<BotHome, String> {
    store.read_home(&id)
}

#[tauri::command]
pub fn save_bot_file(
    store: State<Arc<BotStore>>,
    id: String,
    file: String,
    text: String,
) -> Result<(), String> {
    store.write_file(&id, &file, &text)
}

#[tauri::command]
pub fn remove_bot(store: State<Arc<BotStore>>, id: String) -> Result<Vec<Bot>, String> {
    store.remove(&id)
}

#[tauri::command]
pub fn load_bot_chats(store: State<Arc<BotStore>>, id: String) -> Result<BotChats, String> {
    store.load_chats(&id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn new_bot_chat(store: State<Arc<BotStore>>, id: String, title: String) -> Result<BotChats, String> {
    store.new_chat(&id, &title)
}

#[tauri::command(rename_all = "snake_case")]
pub fn rename_bot_chat(
    store: State<Arc<BotStore>>,
    id: String,
    chat_id: String,
    title: String,
) -> Result<BotChats, String> {
    store.rename_chat(&id, &chat_id, &title)
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_bot_chat(
    store: State<Arc<BotStore>>,
    id: String,
    chat_id: String,
) -> Result<BotChats, String> {
    store.delete_chat(&id, &chat_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn set_active_bot_chat(
    store: State<Arc<BotStore>>,
    id: String,
    chat_id: String,
) -> Result<BotChats, String> {
    store.set_active_chat(&id, &chat_id)
}

#[tauri::command]
pub fn load_bot_skills(store: State<Arc<BotStore>>, id: String) -> Result<BotSkills, String> {
    store.load_skills(&id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn set_bot_skill(
    store: State<Arc<BotStore>>,
    id: String,
    skill_id: String,
    enabled: bool,
) -> Result<BotSkills, String> {
    store.set_skill(&id, &skill_id, enabled)
}

#[tauri::command]
pub fn load_bot_memory(store: State<Arc<BotStore>>, id: String) -> Result<Vec<MemoryFact>, String> {
    store.load_memory(&id)
}

#[tauri::command]
pub fn add_bot_memory_fact(
    store: State<Arc<BotStore>>,
    id: String,
    text: String,
    date: String,
) -> Result<Vec<MemoryFact>, String> {
    store.add_memory_fact(&id, &text, &date)
}

#[tauri::command]
pub fn forget_bot_memory_fact(
    store: State<Arc<BotStore>>,
    id: String,
    text: String,
) -> Result<Vec<MemoryFact>, String> {
    store.forget_memory_fact(&id, &text)
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_bot_chat_message(
    store: State<Arc<BotStore>>,
    id: String,
    chat_id: String,
    role: String,
    text: String,
) -> Result<BotChats, String> {
    store.add_chat_message(&id, &chat_id, &role, &text)
}

#[tauri::command]
pub fn load_bot_items(store: State<Arc<BotStore>>, id: String) -> Result<Vec<BotItem>, String> {
    store.load_items(&id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_bot_item(
    store: State<Arc<BotStore>>,
    id: String,
    title: String,
    body: String,
    chat_id: Option<String>,
) -> Result<Vec<BotItem>, String> {
    store.add_item(&id, &title, &body, chat_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn set_bot_item_status(
    store: State<Arc<BotStore>>,
    id: String,
    item_id: String,
    status: String,
) -> Result<Vec<BotItem>, String> {
    store.set_item_status(&id, &item_id, &status)
}

#[tauri::command(rename_all = "snake_case")]
pub fn remove_bot_item(
    store: State<Arc<BotStore>>,
    id: String,
    item_id: String,
) -> Result<Vec<BotItem>, String> {
    store.remove_item(&id, &item_id)
}

#[tauri::command]
pub fn load_bot_item_counts(store: State<Arc<BotStore>>) -> std::collections::HashMap<String, usize> {
    store.item_counts()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bot_home_seeds_files_and_persists() {
        let dir = std::env::temp_dir().join(format!("whale-v1-bots-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.add("Helper Bot", "codex").unwrap();
        assert_eq!(bots.len(), 1);
        assert_eq!(bots[0].folder, "helper-bot");
        let home = PathBuf::from(&bots[0].home);
        for name in ["SOUL.md", "MEMORY.md", "AGENTS.md", "CLAUDE.md", "bot.json"] {
            assert!(home.join(name).exists(), "{name} missing");
        }
        assert!(home.join("memory").is_dir());
        store
            .write_file(&bots[0].id, "SOUL.md", "# Helper Bot\n\nBe brief.\n")
            .unwrap();
        assert!(store.read_home(&bots[0].id).unwrap().soul.contains("Be brief."));
        let reopened = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        assert_eq!(reopened.list()[0].name, "Helper Bot");
        assert!(reopened.read_home(&bots[0].id).unwrap().soul.contains("Be brief."));
        let left = reopened.remove(&bots[0].id).unwrap();
        assert!(left.is_empty());
        assert!(!home.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bot_chats_persist_and_keep_one_chat() {
        let dir = std::env::temp_dir().join(format!("whale-v1-chats-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.add("Helper", "claude").unwrap();
        let id = bots[0].id.clone();
        let chats = store.load_chats(&id).unwrap();
        assert_eq!(chats.chats.len(), 1);
        assert_eq!(chats.chats[0].title, "Home chat");
        let chats = store.new_chat(&id, "Fix tests").unwrap();
        assert_eq!(chats.chats.len(), 2);
        assert_eq!(chats.active_chat_id.as_deref(), Some("c2"));
        let chats = store.add_chat_message(&id, "c2", "user", "hello").unwrap();
        assert_eq!(chats.chats[1].messages[0].text, "hello");
        let reopened = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let chats = reopened.load_chats(&id).unwrap();
        assert_eq!(chats.chats.len(), 2);
        assert_eq!(chats.chats[1].title, "Fix tests");
        let chats = reopened.rename_chat(&id, "c2", "Renamed").unwrap();
        assert_eq!(chats.chats[1].title, "Renamed");
        reopened.delete_chat(&id, "c2").unwrap();
        assert!(reopened.delete_chat(&id, "c1").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn memory_facts_parse_add_and_forget() {
        let dir = std::env::temp_dir().join(format!("whale-v1-memory-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.add("Helper", "claude").unwrap();
        let id = bots[0].id.clone();
        let facts = store.add_memory_fact(&id, "likes tea", "2026-12-26").unwrap();
        assert_eq!(facts.len(), 1);
        assert_eq!(facts[0].text, "likes tea");
        assert_eq!(facts[0].date.as_deref(), Some("2026-12-26"));
        assert_eq!(store.add_memory_fact(&id, "likes tea", "2026-12-26").unwrap().len(), 1);
        let facts = store.add_memory_fact(&id, "uses rust", "2026-12-27").unwrap();
        assert_eq!(facts.len(), 2);
        assert_eq!(facts[0].text, "uses rust");
        let facts = store.forget_memory_fact(&id, "likes tea").unwrap();
        assert_eq!(facts.len(), 1);
        assert_eq!(facts[0].text, "uses rust");
        let parsed = parse_facts("# Memory\n\n- 2026-01-02 Fix bug · from: GitHub\n");
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].source.as_deref(), Some("GitHub"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bot_from_template_seeds_soul_and_memory() {
        let dir = std::env::temp_dir().join(format!("whale-v1-bots-template-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let template = templates::get("briefing").unwrap();
        let bots = store.add_with_template("Brief Bot", "claude", Some(template)).unwrap();
        let view = store.read_home(&bots[0].id).unwrap();
        assert!(view.soul.starts_with("# Brief Bot"));
        assert!(view.soul.contains("project briefing bot"));
        assert_eq!(bots[0].avatar, "📋");
        let skills = store.load_skills(&bots[0].id).unwrap();
        assert_eq!(skills.enabled, vec!["status-brief".to_string()]);
        assert!(PathBuf::from(&bots[0].home).join("skills/status-brief.md").exists());
        assert!(view.memory.contains("- Owner picks the projects this bot watches."));
        let plain = store.add("Plain", "claude").unwrap();
        let plain_view = store.read_home(&plain[1].id).unwrap();
        assert!(plain_view.soul.contains("Describe Plain here"));
        assert!(!plain_view.memory.contains("Owner picks"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bot_look_persists_and_validates() {
        let dir = std::env::temp_dir().join(format!("whale-v1-bots-look-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.add("Helper", "claude").unwrap();
        let id = bots[0].id.clone();
        assert!(store.set_look(&id, "🦉", "unknown").is_err());
        assert!(store.set_look(&id, "012345678", "tie").is_err());
        let list = store.set_look(&id, " 🦉 ", "hard-hat").unwrap();
        assert_eq!(list[0].avatar, "🦉");
        assert_eq!(list[0].outfit, "hard-hat");
        let reopened = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        assert_eq!(reopened.list()[0].avatar, "🦉");
        assert_eq!(reopened.list()[0].outfit, "hard-hat");
        let cleared = reopened.set_look(&id, "", "").unwrap();
        assert_eq!(cleared[0].avatar, "");
        assert_eq!(cleared[0].outfit, "");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bot_items_store_status_and_open_counts() {
        let dir = std::env::temp_dir().join(format!("whale-v1-items-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.add("Helper", "claude").unwrap();
        let id = bots[0].id.clone();
        assert!(store.add_item(&id, "  ", "body", None).is_err());
        assert!(store.load_items(&id).unwrap().is_empty());
        let items = store.add_item(&id, "Approve deploy", "Deploy waits for a yes.", None).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].status, "open");
        let items = store.add_item(&id, "Pick a project", "", Some("c1".into())).unwrap();
        assert_eq!(items[0].title, "Pick a project");
        assert_eq!(items[1].id, "i1");
        assert_eq!(store.item_counts().get(&id).copied(), Some(2));
        assert!(store.set_item_status(&id, "i1", "later").is_err());
        store.set_item_status(&id, "i1", "done").unwrap();
        assert_eq!(store.item_counts().get(&id).copied(), Some(1));
        let reopened = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let items = reopened.load_items(&id).unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[1].status, "done");
        reopened.set_item_status(&id, "i2", "dismissed").unwrap();
        assert!(reopened.item_counts().get(&id).is_none());
        let items = reopened.remove_item(&id, "i1").unwrap();
        assert_eq!(items.len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bot_project_binds_and_clears() {
        let dir = std::env::temp_dir().join(format!("whale-v1-project-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.add("Helper", "claude").unwrap();
        let id = bots[0].id.clone();
        let project = dir.join("repo");
        std::fs::create_dir_all(&project).unwrap();
        assert!(store.set_project(&id, &dir.join("missing").to_string_lossy()).is_err());
        let list = store.set_project(&id, &project.to_string_lossy()).unwrap();
        assert_eq!(list[0].project, project.to_string_lossy());
        let reopened = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        assert_eq!(reopened.list()[0].project, project.to_string_lossy());
        let cleared = reopened.set_project(&id, "").unwrap();
        assert_eq!(cleared[0].project, "");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bot_skills_toggle_and_write_files() {
        let dir = std::env::temp_dir().join(format!("whale-v1-skills-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.add("Helper", "claude").unwrap();
        let id = bots[0].id.clone();
        let home = PathBuf::from(&bots[0].home);
        assert!(store.load_skills(&id).unwrap().enabled.is_empty());
        assert!(store.set_skill(&id, "missing", true).is_err());
        let skills = store.set_skill(&id, "code-review", true).unwrap();
        assert_eq!(skills.enabled, vec!["code-review".to_string()]);
        assert!(skills.catalog.iter().any(|s| s.id == "code-review"));
        assert!(home.join("skills/code-review.md").exists());
        let reopened = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        assert_eq!(reopened.load_skills(&id).unwrap().enabled, vec!["code-review".to_string()]);
        let skills = reopened.set_skill(&id, "code-review", false).unwrap();
        assert!(skills.enabled.is_empty());
        assert!(!home.join("skills/code-review.md").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bot_reply_can_ask_for_items() {
        let dir = std::env::temp_dir().join(format!("whale-v1-needs-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.add("Helper", "claude").unwrap();
        let id = bots[0].id.clone();
        store.new_chat(&id, "Chat").unwrap();
        let chats = store
            .add_chat_message(
                &id,
                "c1",
                "assistant",
                "Done.\n[[needs-you: Approve deploy | Deploy waits for a yes.]]",
            )
            .unwrap();
        assert_eq!(chats.chats[0].messages[0].text, "Done.");
        let items = store.load_items(&id).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].title, "Approve deploy");
        assert_eq!(items[0].body, "Deploy waits for a yes.");
        assert_eq!(items[0].chat_id.as_deref(), Some("c1"));
        store
            .add_chat_message(&id, "c1", "user", "[[needs-you: Kept as text]]")
            .unwrap();
        assert_eq!(store.load_items(&id).unwrap().len(), 1);
        let chats = store
            .add_chat_message(&id, "c1", "assistant", "[[needs-you: Pick a project]]")
            .unwrap();
        assert_eq!(chats.chats[0].messages[2].text, "Needs you: Pick a project");
        assert_eq!(store.load_items(&id).unwrap().len(), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn legacy_bots_migrate_to_home_folders() {
        let dir = std::env::temp_dir().join(format!("whale-v1-bots-legacy-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("bots.json"),
            r#"[{"id":"b1","name":"Old","agent":"claude","folder":"C:/some/path","enabled":true,"instructions":"Be nice","memory":"likes tea"}]"#,
        )
        .unwrap();
        let store = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let bots = store.list();
        assert_eq!(bots.len(), 1);
        assert_eq!(bots[0].folder, "old");
        let view = store.read_home("b1").unwrap();
        assert!(view.soul.contains("Be nice"));
        assert!(view.memory.contains("likes tea"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
