use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{Emitter, State};

use crate::agents;
use crate::bots::{Bot, BotStore};

const MAX_RUNS: usize = 20;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn default_every() -> u32 {
    60
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct AutomationRun {
    pub at: u64,
    pub ok: bool,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Automation {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub bot_id: String,
    #[serde(default)]
    pub prompt: String,
    #[serde(default = "default_every")]
    pub every_minutes: u32,
    #[serde(default)]
    pub chat_id: Option<String>,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub updated_at: u64,
    #[serde(default)]
    pub last_run_at: Option<u64>,
    #[serde(default)]
    pub last_ok: Option<bool>,
    #[serde(default)]
    pub runs: Vec<AutomationRun>,
}

pub struct AutomationStore {
    path: PathBuf,
    items: Mutex<Vec<Automation>>,
    running: Mutex<HashSet<String>>,
}

impl AutomationStore {
    pub fn new(path: PathBuf) -> Self {
        let items: Vec<Automation> = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            path,
            items: Mutex::new(items),
            running: Mutex::new(HashSet::new()),
        }
    }

    fn save(&self, items: &[Automation]) -> Result<(), String> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("could not create app data: {e}"))?;
        }
        let text = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, text).map_err(|e| format!("could not save automations: {e}"))
    }

    pub fn list(&self) -> Vec<Automation> {
        self.items.lock().unwrap().clone()
    }

    pub fn get(&self, id: &str) -> Option<Automation> {
        self.items.lock().unwrap().iter().find(|a| a.id == id).cloned()
    }

    fn clean_input(
        name: &str,
        bot_id: &str,
        prompt: &str,
        every_minutes: u32,
        chat_id: Option<String>,
    ) -> Result<(String, String, String, u32, Option<String>), String> {
        let name = name.trim();
        let name = if name.is_empty() {
            "Automation".to_string()
        } else {
            name.chars().take(64).collect()
        };
        let bot_id = bot_id.trim();
        if bot_id.is_empty() {
            return Err("pick a bot".to_string());
        }
        let prompt = prompt.trim();
        if prompt.is_empty() {
            return Err("prompt is required".to_string());
        }
        let every_minutes = every_minutes.clamp(1, 10080);
        let chat_id = chat_id
            .map(|c| c.trim().to_string())
            .filter(|c| !c.is_empty());
        Ok((name, bot_id.to_string(), prompt.to_string(), every_minutes, chat_id))
    }

    pub fn add(
        &self,
        name: &str,
        bot_id: &str,
        prompt: &str,
        every_minutes: u32,
        chat_id: Option<String>,
    ) -> Result<Vec<Automation>, String> {
        self.create(name, bot_id, prompt, every_minutes, chat_id, true)
    }

    pub fn add_disabled(
        &self,
        name: &str,
        bot_id: &str,
        prompt: &str,
        every_minutes: u32,
        chat_id: Option<String>,
    ) -> Result<Vec<Automation>, String> {
        self.create(name, bot_id, prompt, every_minutes, chat_id, false)
    }

    fn create(
        &self,
        name: &str,
        bot_id: &str,
        prompt: &str,
        every_minutes: u32,
        chat_id: Option<String>,
        enabled: bool,
    ) -> Result<Vec<Automation>, String> {
        let (name, bot_id, prompt, every_minutes, chat_id) =
            Self::clean_input(name, bot_id, prompt, every_minutes, chat_id)?;
        let mut items = self.items.lock().unwrap();
        let next = items
            .iter()
            .filter_map(|a| a.id.strip_prefix('a').and_then(|n| n.parse::<u64>().ok()))
            .max()
            .unwrap_or(0)
            + 1;
        let now = now_ms();
        items.push(Automation {
            id: format!("a{next}"),
            name,
            bot_id,
            prompt,
            every_minutes,
            chat_id,
            enabled,
            created_at: now,
            updated_at: now,
            last_run_at: None,
            last_ok: None,
            runs: Vec::new(),
        });
        self.save(&items)?;
        Ok(items.clone())
    }

    pub fn update(
        &self,
        id: &str,
        name: &str,
        bot_id: &str,
        prompt: &str,
        every_minutes: u32,
        chat_id: Option<String>,
    ) -> Result<Vec<Automation>, String> {
        let (name, bot_id, prompt, every_minutes, chat_id) =
            Self::clean_input(name, bot_id, prompt, every_minutes, chat_id)?;
        let mut items = self.items.lock().unwrap();
        let item = items
            .iter_mut()
            .find(|a| a.id == id)
            .ok_or_else(|| "automation not found".to_string())?;
        item.name = name;
        item.bot_id = bot_id;
        item.prompt = prompt;
        item.every_minutes = every_minutes;
        item.chat_id = chat_id;
        item.updated_at = now_ms();
        self.save(&items)?;
        Ok(items.clone())
    }

    pub fn set_enabled(&self, id: &str, enabled: bool) -> Result<Vec<Automation>, String> {
        let mut items = self.items.lock().unwrap();
        let item = items
            .iter_mut()
            .find(|a| a.id == id)
            .ok_or_else(|| "automation not found".to_string())?;
        item.enabled = enabled;
        item.updated_at = now_ms();
        self.save(&items)?;
        Ok(items.clone())
    }

    pub fn remove(&self, id: &str) -> Result<Vec<Automation>, String> {
        let mut items = self.items.lock().unwrap();
        items.retain(|a| a.id != id);
        self.save(&items)?;
        Ok(items.clone())
    }

    pub fn due(&self, now: u64) -> Vec<Automation> {
        self.items
            .lock()
            .unwrap()
            .iter()
            .filter(|a| is_due(a, now))
            .cloned()
            .collect()
    }

    fn claim(&self, id: &str) -> Option<Automation> {
        let mut running = self.running.lock().unwrap();
        if running.contains(id) {
            return None;
        }
        let item = self.get(id)?;
        running.insert(id.to_string());
        Some(item)
    }

    fn release(&self, id: &str) {
        self.running.lock().unwrap().remove(id);
    }

    pub fn record_run(&self, id: &str, run: AutomationRun) -> Result<Automation, String> {
        let mut items = self.items.lock().unwrap();
        let updated = {
            let item = items
                .iter_mut()
                .find(|a| a.id == id)
                .ok_or_else(|| "automation not found".to_string())?;
            item.last_run_at = Some(run.at);
            item.last_ok = Some(run.ok);
            item.runs.insert(0, run);
            item.runs.truncate(MAX_RUNS);
            item.updated_at = now_ms();
            item.clone()
        };
        self.save(&items)?;
        Ok(updated)
    }
}

pub fn is_due(auto: &Automation, now: u64) -> bool {
    if !auto.enabled || auto.every_minutes == 0 {
        return false;
    }
    let last = auto.last_run_at.unwrap_or(auto.created_at);
    now >= last.saturating_add(auto.every_minutes as u64 * 60_000)
}

fn execute(bot_store: &BotStore, auto: &Automation, bot: &Bot) -> Result<String, String> {
    // Missing target chat falls back to the bot's Home chat.
    let chats = bot_store.load_chats(&bot.id)?;
    let chat_id = match auto.chat_id.as_deref() {
        Some(want) if chats.chats.iter().any(|c| c.id == want) => want.to_string(),
        _ => chats
            .chats
            .first()
            .map(|c| c.id.clone())
            .ok_or_else(|| "bot has no chat".to_string())?,
    };
    let mut instruction = format!(
        "Automated task \"{}\". Do the task and reply with the result to post in the chat. Task: {}",
        auto.name, auto.prompt
    );
    if !bot.project.trim().is_empty() {
        instruction.push_str(&format!(" Project folder: {}.", bot.project));
    }
    instruction.push_str(" Use your skills in the skills folder when they fit.");
    instruction.push_str(" To ask your owner for a decision, add a line [[needs-you: short title | details]].");
    match agents::run_agent_blocking(&bot.home, &bot.agent, &instruction) {
        Ok(text) => {
            bot_store.add_chat_message(&bot.id, &chat_id, "assistant", &text)?;
            Ok(text)
        }
        Err(err) => {
            let _ = bot_store.add_chat_message(
                &bot.id,
                &chat_id,
                "system",
                &format!("Automation \"{}\" failed — {}", auto.name, err),
            );
            Err(err)
        }
    }
}

pub fn run_blocking(
    bot_store: &BotStore,
    auto_store: &AutomationStore,
    id: &str,
) -> Result<Automation, String> {
    let auto = auto_store.get(id).ok_or_else(|| "automation not found".to_string())?;
    let bot = bot_store.get(&auto.bot_id).ok_or_else(|| "bot not found".to_string())?;
    if !bot.enabled {
        return Err(format!("bot {} is paused", bot.name));
    }
    let Some(claimed) = auto_store.claim(id) else {
        return Err("automation is already running".to_string());
    };
    let started = now_ms();
    let outcome = execute(bot_store, &claimed, &bot);
    auto_store.release(id);
    let run = match outcome {
        Ok(text) => AutomationRun { at: started, ok: true, text },
        Err(text) => AutomationRun { at: started, ok: false, text },
    };
    auto_store.record_run(id, run)
}

pub fn spawn_scheduler(
    bot_store: Arc<BotStore>,
    auto_store: Arc<AutomationStore>,
    app: tauri::AppHandle,
) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(30));
        for auto in auto_store.due(now_ms()) {
            let runnable = bot_store.get(&auto.bot_id).map(|b| b.enabled).unwrap_or(false);
            if !runnable {
                continue;
            }
            let bots = bot_store.clone();
            let autos = auto_store.clone();
            let app = app.clone();
            std::thread::spawn(move || {
                if let Ok(updated) = run_blocking(&bots, &autos, &auto.id) {
                    let _ = app.emit("automations-changed", &updated);
                }
            });
        }
    });
}

#[tauri::command]
pub fn load_automations(store: State<Arc<AutomationStore>>) -> Vec<Automation> {
    store.list()
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_automation(
    store: State<Arc<AutomationStore>>,
    name: String,
    bot_id: String,
    prompt: String,
    every_minutes: u32,
    chat_id: Option<String>,
) -> Result<Vec<Automation>, String> {
    store.add(&name, &bot_id, &prompt, every_minutes, chat_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_automation(
    store: State<Arc<AutomationStore>>,
    id: String,
    name: String,
    bot_id: String,
    prompt: String,
    every_minutes: u32,
    chat_id: Option<String>,
) -> Result<Vec<Automation>, String> {
    store.update(&id, &name, &bot_id, &prompt, every_minutes, chat_id)
}

#[tauri::command]
pub fn set_automation_enabled(
    store: State<Arc<AutomationStore>>,
    id: String,
    enabled: bool,
) -> Result<Vec<Automation>, String> {
    store.set_enabled(&id, enabled)
}

#[tauri::command]
pub fn remove_automation(
    store: State<Arc<AutomationStore>>,
    id: String,
) -> Result<Vec<Automation>, String> {
    store.remove(&id)
}

#[tauri::command]
pub async fn run_automation_now(
    bot_store: State<'_, Arc<BotStore>>,
    auto_store: State<'_, Arc<AutomationStore>>,
    id: String,
) -> Result<Automation, String> {
    let bots = Arc::clone(bot_store.inner());
    let autos = Arc::clone(auto_store.inner());
    tauri::async_runtime::spawn_blocking(move || run_blocking(&bots, &autos, &id))
        .await
        .map_err(|e| format!("automation task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("whale-v1-{name}-{}", std::process::id()))
    }

    #[test]
    fn automations_persist_and_validate() {
        let dir = temp_dir("automation-test");
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("automations.json");
        let store = AutomationStore::new(path.clone());
        assert!(store.add("", "b1", "", 60, None).is_err());
        let list = store.add("Morning check", "b1", "Check the inbox", 0, Some("  ".into())).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].every_minutes, 1);
        assert_eq!(list[0].chat_id, None);
        assert!(list[0].enabled);
        let id = list[0].id.clone();
        store.update(&id, "Morning", "b2", "Say hi", 90, Some("c2".into())).unwrap();
        store.set_enabled(&id, false).unwrap();
        let reloaded = AutomationStore::new(path).list();
        assert_eq!(reloaded.len(), 1);
        assert_eq!(reloaded[0].name, "Morning");
        assert_eq!(reloaded[0].bot_id, "b2");
        assert_eq!(reloaded[0].every_minutes, 90);
        assert_eq!(reloaded[0].chat_id.as_deref(), Some("c2"));
        assert!(!reloaded[0].enabled);
        let draft = store.add_disabled("Draft", "b1", "Do later", 15, None).unwrap();
        assert!(!draft.iter().find(|a| a.name == "Draft").unwrap().enabled);
        store.remove(&id).unwrap();
        let list = AutomationStore::new(dir.join("automations.json")).list();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "Draft");
        store.remove(&list[0].id).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn automation_due_uses_interval_and_run_log_caps() {
        let dir = temp_dir("automation-due-test");
        let _ = std::fs::remove_dir_all(&dir);
        let store = AutomationStore::new(dir.join("automations.json"));
        let list = store.add("Tick", "b1", "Do it", 5, None).unwrap();
        let id = list[0].id.clone();
        let mut auto = store.get(&id).unwrap();
        let base = auto.created_at;
        assert!(!is_due(&auto, base + 4 * 60_000));
        assert!(is_due(&auto, base + 5 * 60_000));
        auto.enabled = false;
        assert!(!is_due(&auto, base + 60 * 60_000));
        for i in 0..25u64 {
            store
                .record_run(
                    &id,
                    AutomationRun { at: base + i, ok: i % 2 == 0, text: format!("run {i}") },
                )
                .unwrap();
        }
        let auto = store.get(&id).unwrap();
        assert_eq!(auto.runs.len(), MAX_RUNS);
        assert_eq!(auto.runs[0].text, "run 24");
        assert_eq!(auto.last_run_at, Some(base + 24));
        assert_eq!(auto.last_ok, Some(true));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn automation_run_refuses_paused_bot() {
        let dir = temp_dir("automation-run-test");
        let _ = std::fs::remove_dir_all(&dir);
        let bots = BotStore::new(dir.join("bots.json"), dir.join("bots"));
        let list = bots.add("Helper", "claude").unwrap();
        let bot_id = list[0].id.clone();
        bots.set_enabled(&bot_id, false).unwrap();
        let autos = AutomationStore::new(dir.join("automations.json"));
        let list = autos.add("Task", &bot_id, "Do it", 5, None).unwrap();
        let err = run_blocking(&bots, &autos, &list[0].id).unwrap_err();
        assert!(err.contains("paused"));
        assert!(autos.get(&list[0].id).unwrap().last_run_at.is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
