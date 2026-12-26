use std::path::Path;

use serde::Serialize;

const MAX_TASKS: usize = 100;

#[derive(Serialize)]
pub struct Task {
    pub name: String,
    pub command: String,
}

fn manager_for(root: &Path) -> &'static str {
    if root.join("pnpm-lock.yaml").exists() {
        "pnpm"
    } else if root.join("bun.lockb").exists() || root.join("bun.lock").exists() {
        "bun"
    } else if root.join("yarn.lock").exists() {
        "yarn"
    } else {
        "npm"
    }
}

#[tauri::command]
pub fn load_tasks(root: String) -> Result<Vec<Task>, String> {
    let dir = Path::new(&root);
    if !dir.is_dir() {
        return Err(format!("folder does not exist: {root}"));
    }
    let text = match std::fs::read_to_string(dir.join("package.json")) {
        Ok(text) => text,
        Err(_) => return Ok(Vec::new()),
    };
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("could not read package.json: {e}"))?;
    let Some(scripts) = value.get("scripts").and_then(|s| s.as_object()) else {
        return Ok(Vec::new());
    };
    let manager = manager_for(dir);
    let mut tasks: Vec<Task> = scripts
        .iter()
        .filter(|(name, script)| !name.trim().is_empty() && script.is_string())
        .map(|(name, _)| Task {
            name: name.clone(),
            command: format!("{manager} run {name}"),
        })
        .collect();
    tasks.sort_by(|a, b| a.name.cmp(&b.name));
    tasks.truncate(MAX_TASKS);
    Ok(tasks)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tasks_come_from_package_scripts() {
        let dir = std::env::temp_dir().join(format!("whale-v1-tasks-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        assert!(load_tasks(dir.to_string_lossy().to_string()).unwrap().is_empty());
        std::fs::write(
            dir.join("package.json"),
            r#"{"scripts":{"dev":"vite","build":"vite build","notAScript":5}}"#,
        )
        .unwrap();
        std::fs::write(dir.join("pnpm-lock.yaml"), "").unwrap();
        let tasks = load_tasks(dir.to_string_lossy().to_string()).unwrap();
        assert_eq!(tasks.len(), 2);
        assert_eq!(tasks[0].name, "build");
        assert_eq!(tasks[0].command, "pnpm run build");
        assert_eq!(tasks[1].name, "dev");
        assert!(load_tasks(dir.join("missing").to_string_lossy().to_string()).is_err());
        std::fs::write(dir.join("package.json"), "{").unwrap();
        assert!(load_tasks(dir.to_string_lossy().to_string()).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
