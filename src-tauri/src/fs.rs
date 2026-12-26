use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::process::Command;

const MAX_FILE_BYTES: usize = 2 * 1024 * 1024;

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileText {
    pub content: String,
    pub truncated: bool,
}

#[tauri::command]
pub fn list_dir(path: String) -> Result<Vec<DirEntry>, String> {
    let entries = std::fs::read_dir(&path).map_err(|e| format!("{path}: {e}"))?;
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".git" {
            continue;
        }
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        out.push(DirEntry {
            name,
            path: entry.path().to_string_lossy().replace('\\', "/"),
            is_dir,
        });
    }
    out.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(out)
}

#[tauri::command]
pub fn read_file(path: String) -> Result<FileText, String> {
    if Path::new(&path).is_dir() {
        return Err("cannot open a directory".to_string());
    }
    let bytes = std::fs::read(&path).map_err(|e| format!("{path}: {e}"))?;
    let truncated = bytes.len() > MAX_FILE_BYTES;
    let slice = if truncated { &bytes[..MAX_FILE_BYTES] } else { &bytes[..] };
    if slice.iter().take(8000).any(|b| *b == 0) {
        return Err("binary file cannot be opened in the editor".to_string());
    }
    Ok(FileText {
        content: String::from_utf8_lossy(slice).into_owned(),
        truncated,
    })
}

#[tauri::command]
pub fn write_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content).map_err(|e| format!("{path}: {e}"))
}

fn inside_root(root: &str, rel: &str) -> Result<PathBuf, String> {
    let rel = rel.trim();
    if rel.is_empty() {
        return Err("name is empty".to_string());
    }
    if Path::new(rel).is_absolute() {
        return Err("path must be relative".to_string());
    }
    let mut out = PathBuf::from(root);
    for part in Path::new(rel).components() {
        match part {
            Component::Normal(name) => out.push(name),
            Component::CurDir => {}
            _ => return Err("path must stay inside the worktree".to_string()),
        }
    }
    Ok(out)
}

fn display(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

#[tauri::command]
pub fn create_entry(root: String, rel: String, dir: bool) -> Result<String, String> {
    let path = inside_root(&root, &rel)?;
    if path.exists() {
        return Err(format!("{rel} already exists"));
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("{rel}: {e}"))?;
    }
    if dir {
        std::fs::create_dir(&path).map_err(|e| format!("{rel}: {e}"))?;
    } else {
        std::fs::write(&path, "").map_err(|e| format!("{rel}: {e}"))?;
    }
    Ok(display(&path))
}

#[tauri::command]
pub fn rename_entry(root: String, from: String, to: String) -> Result<String, String> {
    let src = inside_root(&root, &from)?;
    let dst = inside_root(&root, &to)?;
    if !src.exists() {
        return Err(format!("{from} does not exist"));
    }
    if dst.exists() {
        return Err(format!("{to} already exists"));
    }
    if let Some(parent) = dst.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("{to}: {e}"))?;
    }
    std::fs::rename(&src, &dst).map_err(|e| format!("{from}: {e}"))?;
    Ok(display(&dst))
}

#[tauri::command]
pub fn delete_entry(root: String, rel: String) -> Result<(), String> {
    let path = inside_root(&root, &rel)?;
    if !path.exists() {
        return Err(format!("{rel} does not exist"));
    }
    if path.is_dir() {
        std::fs::remove_dir_all(&path).map_err(|e| format!("{rel}: {e}"))?;
    } else {
        std::fs::remove_file(&path).map_err(|e| format!("{rel}: {e}"))?;
    }
    Ok(())
}

fn split_nul(text: &str) -> Vec<String> {
    text.split('\0')
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect()
}

fn walk_files(root: &std::path::Path) -> Vec<String> {
    let mut out = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    let skip = [".git", "node_modules", "target", "dist", ".next", "build", ".cache"];
    while let Some(dir) = stack.pop() {
        if out.len() >= 5000 {
            break;
        }
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let path = entry.path();
            let Ok(file_type) = entry.file_type() else { continue };
            if file_type.is_dir() {
                if skip.contains(&name.as_str()) {
                    continue;
                }
                stack.push(path);
            } else if file_type.is_file() {
                if let Ok(rel) = path.strip_prefix(root) {
                    out.push(rel.to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
    out.sort();
    out.dedup();
    out
}

#[tauri::command]
pub fn open_in_default_app(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path])
            .spawn()
            .map_err(|e| format!("{path}: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("{path}: {e}"))?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("{path}: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn search_files(root: String) -> Result<Vec<String>, String> {
    if !std::path::Path::new(&root).is_dir() {
        return Err(format!("{root}: not a directory"));
    }
    let output = Command::new("git")
        .arg("-C")
        .arg(&root)
        .args(["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
        .output()
        .map_err(|e| format!("could not start git: {e}"))?;
    if !output.status.success() {
        // Not a git repository (or git failed): walk the folder directly.
        return Ok(walk_files(std::path::Path::new(&root)));
    }
    let deleted: HashSet<String> = Command::new("git")
        .arg("-C")
        .arg(&root)
        .args(["ls-files", "-z", "--deleted"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| split_nul(&String::from_utf8_lossy(&o.stdout)).into_iter().collect())
        .unwrap_or_default();
    let mut files: Vec<String> = split_nul(&String::from_utf8_lossy(&output.stdout))
        .into_iter()
        .filter(|path| !deleted.contains(path))
        .collect();
    files.sort();
    files.dedup();
    Ok(files)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entry_paths_stay_inside_root_and_entries_round_trip() {
        let base = std::env::temp_dir().join(format!("whale-v1-entry-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        let root = base.to_string_lossy().to_string();

        assert!(inside_root(&root, "../escape.txt").is_err());
        assert!(inside_root(&root, "a/../../escape.txt").is_err());
        assert!(inside_root(&root, "/abs.txt").is_err());
        assert!(inside_root(&root, "").is_err());
        assert!(inside_root(&root, "a/b.txt").is_ok());

        create_entry(root.clone(), "src/new.txt".to_string(), false).unwrap();
        assert!(base.join("src/new.txt").is_file());
        assert!(create_entry(root.clone(), "src/new.txt".to_string(), false).is_err());

        create_entry(root.clone(), "docs".to_string(), true).unwrap();
        assert!(base.join("docs").is_dir());

        rename_entry(root.clone(), "src/new.txt".to_string(), "src/moved.txt".to_string()).unwrap();
        assert!(!base.join("src/new.txt").exists());
        assert!(base.join("src/moved.txt").is_file());

        delete_entry(root.clone(), "docs".to_string()).unwrap();
        delete_entry(root.clone(), "src".to_string()).unwrap();
        assert!(!base.join("docs").exists());
        assert!(!base.join("src").exists());
        assert!(delete_entry(root, "src".to_string()).is_err());

        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn search_files_lists_tracked_and_untracked_but_not_ignored_or_deleted() {
        let base = std::env::temp_dir().join(format!("whale-v1-fs-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("src")).unwrap();
        let git = |args: &[&str]| {
            let out = Command::new("git").arg("-C").arg(&base).args(args).output().unwrap();
            assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
        };
        git(&["init", "-b", "main"]);
        git(&["config", "user.email", "test@example.com"]);
        git(&["config", "user.name", "Test"]);
        std::fs::write(base.join("tracked.txt"), "a").unwrap();
        std::fs::write(base.join("gone.txt"), "a").unwrap();
        std::fs::write(base.join(".gitignore"), "ignored.txt\n").unwrap();
        git(&["add", "."]);
        git(&["commit", "-m", "init"]);
        std::fs::write(base.join("src/new.ts"), "x").unwrap();
        std::fs::write(base.join("ignored.txt"), "x").unwrap();
        std::fs::remove_file(base.join("gone.txt")).unwrap();

        let files = search_files(base.to_string_lossy().to_string()).unwrap();
        assert_eq!(files, vec![".gitignore", "src/new.ts", "tracked.txt"]);

        let _ = std::fs::remove_dir_all(&base);
    }
}
