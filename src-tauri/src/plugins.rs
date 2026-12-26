use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Plugin {
    #[serde(default)]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    /// "url" opens a browser pane, "command" opens a terminal tab.
    pub kind: String,
    pub target: String,
    #[serde(default)]
    pub keywords: String,
    #[serde(default)]
    pub created_at: u64,
}

/// A plugin is valid when it has a name, a known kind, and a target.
pub fn validate(plugin: &Plugin) -> Result<(), String> {
    if plugin.name.trim().is_empty() {
        return Err("Plugin name is empty.".to_string());
    }
    if plugin.kind != "url" && plugin.kind != "command" {
        return Err("Plugin kind must be \"url\" or \"command\".".to_string());
    }
    let target = plugin.target.trim();
    if target.is_empty() {
        return Err("Plugin target is empty.".to_string());
    }
    if plugin.kind == "url" && !target.starts_with("http://") && !target.starts_with("https://") {
        return Err("A url plugin needs a target that starts with http:// or https://.".to_string());
    }
    Ok(())
}

/// Turn a name into a short id: lower case letters, digits and dashes.
pub fn slug(name: &str) -> String {
    let mut out = String::new();
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "plugin".to_string()
    } else {
        trimmed
    }
}

pub fn unique_id(name: &str, taken: &[Plugin], skip: Option<&str>) -> String {
    let base = slug(name);
    let used = |id: &str| taken.iter().any(|p| p.id == id && Some(p.id.as_str()) != skip);
    if !used(&base) {
        return base;
    }
    for n in 2..1000 {
        let candidate = format!("{base}-{n}");
        if !used(&candidate) {
            return candidate;
        }
    }
    format!("{base}-{}", taken.len() + 1)
}

pub struct PluginStore {
    path: PathBuf,
    items: Mutex<Vec<Plugin>>,
}

impl PluginStore {
    pub fn new(path: PathBuf) -> Self {
        let items: Vec<Plugin> = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            path,
            items: Mutex::new(items),
        }
    }

    pub fn list(&self) -> Vec<Plugin> {
        self.items.lock().unwrap().clone()
    }

    fn flush(&self, items: &[Plugin]) -> Result<(), String> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let body = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, body).map_err(|e| e.to_string())
    }

    pub fn save(&self, mut plugin: Plugin) -> Result<Vec<Plugin>, String> {
        validate(&plugin)?;
        plugin.name = plugin.name.trim().to_string();
        plugin.target = plugin.target.trim().to_string();
        plugin.description = plugin.description.trim().to_string();
        plugin.keywords = plugin.keywords.trim().to_string();
        let mut items = self.items.lock().unwrap();
        if plugin.id.trim().is_empty() {
            plugin.id = unique_id(&plugin.name, &items, None);
            plugin.created_at = now_ms();
            items.push(plugin);
        } else {
            let id = plugin.id.clone();
            let Some(slot) = items.iter_mut().find(|p| p.id == id) else {
                return Err("That plugin does not exist.".to_string());
            };
            plugin.created_at = slot.created_at;
            *slot = plugin;
        }
        self.flush(&items)?;
        Ok(items.clone())
    }

    pub fn remove(&self, id: &str) -> Result<Vec<Plugin>, String> {
        let mut items = self.items.lock().unwrap();
        let before = items.len();
        items.retain(|p| p.id != id);
        if items.len() == before {
            return Err("That plugin does not exist.".to_string());
        }
        self.flush(&items)?;
        Ok(items.clone())
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn list_plugins(store: State<std::sync::Arc<PluginStore>>) -> Result<Vec<Plugin>, String> {
    Ok(store.list())
}

#[tauri::command]
pub fn save_plugin(
    store: State<std::sync::Arc<PluginStore>>,
    plugin: Plugin,
) -> Result<Vec<Plugin>, String> {
    store.save(plugin)
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_plugin(
    store: State<std::sync::Arc<PluginStore>>,
    id: String,
) -> Result<Vec<Plugin>, String> {
    store.remove(&id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store(name: &str) -> (PluginStore, PathBuf) {
        let dir = std::env::temp_dir().join(format!("whale-plugins-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("plugins.json");
        (PluginStore::new(path.clone()), dir)
    }

    fn sample(name: &str, kind: &str, target: &str) -> Plugin {
        Plugin {
            name: name.to_string(),
            kind: kind.to_string(),
            target: target.to_string(),
            ..Default::default()
        }
    }

    #[test]
    fn adds_a_plugin_with_a_slug_id() {
        let (store, dir) = temp_store("add");
        let items = store.save(sample("Open Docs", "url", "https://example.com")).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].id, "open-docs");
        assert!(items[0].created_at > 0);
        let reloaded = PluginStore::new(dir.join("plugins.json")).list();
        assert_eq!(reloaded, items);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn duplicate_names_get_unique_ids() {
        let (store, dir) = temp_store("dupe");
        store.save(sample("Build", "command", "pnpm build")).unwrap();
        let items = store.save(sample("Build", "command", "pnpm build:fast")).unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[1].id, "build-2");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn updates_in_place_by_id() {
        let (store, dir) = temp_store("update");
        store.save(sample("Build", "command", "pnpm build")).unwrap();
        let mut edit = sample("Build fast", "command", "pnpm build:fast");
        edit.id = "build".to_string();
        let items = store.save(edit).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].name, "Build fast");
        assert_eq!(items[0].target, "pnpm build:fast");
        assert_eq!(items[0].id, "build");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn removes_and_rejects_unknown_ids() {
        let (store, dir) = temp_store("remove");
        store.save(sample("Build", "command", "pnpm build")).unwrap();
        assert!(store.remove("build").unwrap().is_empty());
        assert!(store.remove("build").is_err());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn checks_kind_and_target() {
        assert!(validate(&sample("X", "shell", "ls")).is_err());
        assert!(validate(&sample("X", "url", "example.com")).is_err());
        assert!(validate(&sample("X", "url", "https://example.com")).is_ok());
        assert!(validate(&sample("  ", "command", "ls")).is_err());
        assert!(validate(&sample("X", "command", "  ")).is_err());
    }

    #[test]
    fn slug_keeps_ascii() {
        assert_eq!(slug("Open  Docs!"), "open-docs");
        assert_eq!(slug("!!!"), "plugin");
    }
}
