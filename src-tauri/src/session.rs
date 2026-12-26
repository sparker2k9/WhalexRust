use std::path::PathBuf;
use std::sync::Mutex;

use serde_json::Value;
use tauri::State;

pub struct SessionStore {
    path: PathBuf,
    lock: Mutex<()>,
}

impl SessionStore {
    pub fn new(path: PathBuf) -> Self {
        Self { path, lock: Mutex::new(()) }
    }

    pub fn load(&self) -> Option<Value> {
        let _guard = self.lock.lock().unwrap();
        let text = std::fs::read_to_string(&self.path).ok()?;
        serde_json::from_str(&text).ok()
    }

    pub fn save(&self, data: &Value) -> Result<(), String> {
        let _guard = self.lock.lock().unwrap();
        let text = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, text).map_err(|e| format!("could not save session: {e}"))
    }
}

#[tauri::command]
pub fn load_session(store: State<SessionStore>) -> Option<Value> {
    store.load()
}

#[tauri::command]
pub fn save_session(store: State<SessionStore>, data: Value) -> Result<(), String> {
    store.save(&data)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_survives_save_and_load() {
        let path = std::env::temp_dir().join(format!("whale-v1-session-test-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let store = SessionStore::new(path.clone());
        assert!(store.load().is_none());
        let data = serde_json::json!({ "version": 1, "workspace": null });
        store.save(&data).unwrap();
        assert_eq!(store.load(), Some(data));
        let _ = std::fs::remove_file(&path);
    }
}
