use std::path::PathBuf;
use std::sync::Mutex;

use crate::git;

pub struct RepoStore {
    path: PathBuf,
    repos: Mutex<Vec<String>>,
}

impl RepoStore {
    pub fn new(path: PathBuf) -> Self {
        let repos = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self { path, repos: Mutex::new(repos) }
    }

    pub fn list(&self) -> Vec<String> {
        self.repos.lock().unwrap().clone()
    }

    fn save(&self, repos: &[String]) -> Result<(), String> {
        let text = serde_json::to_string_pretty(repos).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, text).map_err(|e| format!("could not save repositories: {e}"))
    }

    pub fn add(&self, path: &str) -> Result<Vec<String>, String> {
        let root = match git::main_repo_root(path) {
            Ok(root) => root,
            Err(_) if std::path::Path::new(path).is_dir() => path.to_string(),
            Err(err) => return Err(err),
        };
        let key = git::normalize(&root);
        let mut repos = self.repos.lock().unwrap();
        if !repos.iter().any(|r| git::normalize(r) == key) {
            repos.push(root);
        }
        self.save(&repos)?;
        Ok(repos.clone())
    }

    pub fn remove(&self, path: &str) -> Result<Vec<String>, String> {
        let key = git::normalize(path);
        let mut repos = self.repos.lock().unwrap();
        repos.retain(|r| git::normalize(r) != key);
        self.save(&repos)?;
        Ok(repos.clone())
    }
}
