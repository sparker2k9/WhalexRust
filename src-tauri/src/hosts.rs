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

fn default_port() -> u16 {
    22
}

/// A remote machine that the app reaches with the system `ssh` client.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Host {
    pub id: String,
    pub name: String,
    pub address: String,
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default)]
    pub user: String,
    #[serde(default)]
    pub identity: String,
    #[serde(default)]
    pub created_at: u64,
}

pub struct HostStore {
    path: PathBuf,
    items: Mutex<Vec<Host>>,
}

fn clean_text(value: &str, what: &str) -> Result<String, String> {
    let text = value.trim();
    if text.chars().any(|c| c.is_whitespace() || c == '"' || c == '\'') {
        return Err(format!("{what} must not contain spaces or quotes"));
    }
    Ok(text.to_string())
}

fn clean_identity(value: &str) -> Result<String, String> {
    let text = value.trim();
    if text.contains('"') || text.contains('\n') {
        return Err("identity file path must not contain quotes or line breaks".to_string());
    }
    Ok(text.to_string())
}

impl HostStore {
    pub fn new(path: PathBuf) -> Self {
        let items: Vec<Host> = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            path,
            items: Mutex::new(items),
        }
    }

    fn save(&self, items: &[Host]) -> Result<(), String> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("could not create app data: {e}"))?;
        }
        let text = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, text).map_err(|e| format!("could not save hosts: {e}"))
    }

    pub fn list(&self) -> Vec<Host> {
        self.items.lock().unwrap().clone()
    }

    pub fn get(&self, id: &str) -> Option<Host> {
        self.items.lock().unwrap().iter().find(|h| h.id == id).cloned()
    }

    fn clean(
        name: &str,
        address: &str,
        port: u16,
        user: &str,
        identity: &str,
    ) -> Result<(String, String, u16, String, String), String> {
        let address = clean_text(address, "address")?;
        if address.is_empty() {
            return Err("address is required".to_string());
        }
        let user = clean_text(user, "user")?;
        let identity = clean_identity(identity)?;
        let name = name.trim();
        let name = if name.is_empty() {
            address.clone()
        } else {
            name.chars().take(64).collect()
        };
        let port = if port == 0 { default_port() } else { port };
        Ok((name, address, port, user, identity))
    }

    pub fn add(
        &self,
        name: &str,
        address: &str,
        port: u16,
        user: &str,
        identity: &str,
    ) -> Result<Vec<Host>, String> {
        let (name, address, port, user, identity) = Self::clean(name, address, port, user, identity)?;
        let mut items = self.items.lock().unwrap();
        let next = items
            .iter()
            .filter_map(|h| h.id.strip_prefix('h').and_then(|n| n.parse::<u64>().ok()))
            .max()
            .unwrap_or(0)
            + 1;
        items.push(Host {
            id: format!("h{next}"),
            name,
            address,
            port,
            user,
            identity,
            created_at: now_ms(),
        });
        self.save(&items)?;
        Ok(items.clone())
    }

    pub fn update(
        &self,
        id: &str,
        name: &str,
        address: &str,
        port: u16,
        user: &str,
        identity: &str,
    ) -> Result<Vec<Host>, String> {
        let (name, address, port, user, identity) = Self::clean(name, address, port, user, identity)?;
        let mut items = self.items.lock().unwrap();
        let host = items
            .iter_mut()
            .find(|h| h.id == id)
            .ok_or("host not found")?;
        host.name = name;
        host.address = address;
        host.port = port;
        host.user = user;
        host.identity = identity;
        self.save(&items)?;
        Ok(items.clone())
    }

    pub fn remove(&self, id: &str) -> Result<Vec<Host>, String> {
        let mut items = self.items.lock().unwrap();
        items.retain(|h| h.id != id);
        self.save(&items)?;
        Ok(items.clone())
    }
}

pub fn ssh_command(host: &Host) -> String {
    let mut cmd = String::from("ssh");
    if host.port != default_port() {
        cmd.push_str(&format!(" -p {}", host.port));
    }
    if !host.identity.is_empty() {
        cmd.push_str(&format!(" -i \"{}\"", host.identity));
    }
    let target = if host.user.is_empty() {
        host.address.clone()
    } else {
        format!("{}@{}", host.user, host.address)
    };
    cmd.push(' ');
    cmd.push_str(&target);
    cmd
}

#[tauri::command]
pub fn load_hosts(store: State<HostStore>) -> Vec<Host> {
    store.list()
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_host(
    store: State<HostStore>,
    name: String,
    address: String,
    port: u16,
    user: String,
    identity: String,
) -> Result<Vec<Host>, String> {
    store.add(&name, &address, port, &user, &identity)
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_host(
    store: State<HostStore>,
    id: String,
    name: String,
    address: String,
    port: u16,
    user: String,
    identity: String,
) -> Result<Vec<Host>, String> {
    store.update(&id, &name, &address, port, &user, &identity)
}

#[tauri::command]
pub fn remove_host(store: State<HostStore>, id: String) -> Result<Vec<Host>, String> {
    store.remove(&id)
}

#[tauri::command]
pub fn host_ssh_command(store: State<HostStore>, id: String) -> Result<String, String> {
    let host = store.get(&id).ok_or("host not found")?;
    Ok(ssh_command(&host))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Host {
        Host {
            id: "h1".to_string(),
            name: "Build box".to_string(),
            address: "build.example.com".to_string(),
            port: 22,
            user: "dev".to_string(),
            identity: String::new(),
            created_at: 0,
        }
    }

    #[test]
    fn ssh_command_uses_default_port_and_user() {
        assert_eq!(ssh_command(&sample()), "ssh dev@build.example.com");
    }

    #[test]
    fn ssh_command_adds_port_and_identity() {
        let mut host = sample();
        host.port = 2222;
        host.identity = "C:/keys/id_ed25519".to_string();
        assert_eq!(
            ssh_command(&host),
            "ssh -p 2222 -i \"C:/keys/id_ed25519\" dev@build.example.com"
        );
    }

    #[test]
    fn ssh_command_without_user() {
        let mut host = sample();
        host.user = String::new();
        assert_eq!(ssh_command(&host), "ssh build.example.com");
    }

    #[test]
    fn store_add_update_remove_round_trip() {
        let dir = std::env::temp_dir().join(format!("whale-hosts-test-{}", now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = HostStore::new(dir.join("hosts.json"));
        let items = store.add("Box", "192.168.1.9", 22, "dev", "").unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].id, "h1");
        let items = store.update("h1", "Box 2", "192.168.1.10", 2200, "root", "").unwrap();
        assert_eq!(items[0].name, "Box 2");
        assert_eq!(items[0].port, 2200);
        let again = HostStore::new(dir.join("hosts.json"));
        assert_eq!(again.list(), items);
        assert!(again.remove("h1").unwrap().is_empty());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn store_rejects_bad_address() {
        let dir = std::env::temp_dir().join(format!("whale-hosts-bad-{}", now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = HostStore::new(dir.join("hosts.json"));
        assert!(store.add("", "a b", 22, "", "").is_err());
        assert!(store.add("", "", 22, "", "").is_err());
        assert!(store.add("", "ok.host", 22, "bad user", "").is_err());
        assert!(store.add("", "ok.host", 22, "", "bad\"path").is_err());
        std::fs::remove_dir_all(&dir).ok();
    }
}
