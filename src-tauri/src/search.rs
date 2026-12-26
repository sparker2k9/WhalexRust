use std::path::Path;
use std::process::Command;

const MAX_HITS: usize = 300;

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub path: String,
    pub line: u32,
    pub column: u32,
    pub text: String,
}

fn parse_grep_output(stdout: &str, limit: usize) -> Vec<SearchHit> {
    let mut hits = Vec::new();
    for raw in stdout.lines() {
        if hits.len() >= limit {
            break;
        }
        let row = raw.trim_end_matches('\r');
        let mut parts = row.splitn(4, ':');
        let (Some(path), Some(line), Some(column), Some(text)) =
            (parts.next(), parts.next(), parts.next(), parts.next())
        else {
            continue;
        };
        let (Ok(line), Ok(column)) = (line.parse::<u32>(), column.parse::<u32>()) else {
            continue;
        };
        if path.is_empty() {
            continue;
        }
        hits.push(SearchHit {
            path: path.to_string(),
            line,
            column,
            text: text.to_string(),
        });
    }
    hits
}

fn walk_files(root: &Path) -> Vec<std::path::PathBuf> {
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
                out.push(path);
            }
        }
    }
    out
}

fn search_plain(root: &Path, query: &str, case_sensitive: bool, whole_word: bool) -> Vec<SearchHit> {
    let mut hits = Vec::new();
    let needle = if case_sensitive {
        query.to_string()
    } else {
        query.to_lowercase()
    };
    for file in walk_files(root) {
        if hits.len() >= MAX_HITS {
            break;
        }
        let Ok(bytes) = std::fs::read(&file) else { continue };
        if bytes.len() > 2 * 1024 * 1024 {
            continue;
        }
        if bytes.iter().take(8000).any(|b| *b == 0) {
            continue;
        }
        let Ok(text) = String::from_utf8(bytes) else { continue };
        let rel = file
            .strip_prefix(root)
            .unwrap_or(&file)
            .to_string_lossy()
            .replace('\\', "/");
        for (i, line) in text.lines().enumerate() {
            if hits.len() >= MAX_HITS {
                break;
            }
            let haystack = if case_sensitive {
                line.to_string()
            } else {
                line.to_lowercase()
            };
            if let Some(col) = haystack.find(&needle) {
                if whole_word {
                    let before_ok = col == 0 || !is_word_char(haystack.as_bytes().get(col - 1).copied().unwrap_or(0));
                    let after_idx = col + needle.len();
                    let after_ok = after_idx >= haystack.len()
                        || !is_word_char(haystack.as_bytes().get(after_idx).copied().unwrap_or(0));
                    if !(before_ok && after_ok) {
                        continue;
                    }
                }
                hits.push(SearchHit {
                    path: rel.clone(),
                    line: (i + 1) as u32,
                    column: (col + 1) as u32,
                    text: line.to_string(),
                });
            }
        }
    }
    hits
}

fn is_word_char(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

#[tauri::command]
pub fn search_content(root: String, query: String, case_sensitive: bool, whole_word: bool) -> Result<Vec<SearchHit>, String> {
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let root_path = Path::new(&root);
    let is_git = Command::new("git")
        .arg("-C")
        .arg(&root)
        .args(["rev-parse", "--is-inside-work-tree"])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);
    if !is_git {
        return Ok(search_plain(root_path, &query, case_sensitive, whole_word));
    }
    let mut command = Command::new("git");
    command.arg("-C").arg(&root).args([
        "grep",
        "-n",
        "-I",
        "-F",
        "--column",
        "--no-color",
        "--untracked",
        "--exclude-standard",
    ]);
    if !case_sensitive {
        command.arg("-i");
    }
    if whole_word {
        command.arg("-w");
    }
    command.arg("-e").arg(&query);
    let output = command.output().map_err(|e| format!("could not start git: {e}"))?;
    if !output.status.success() && output.status.code() != Some(1) {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "git grep failed".to_string()
        } else {
            stderr
        });
    }
    Ok(parse_grep_output(&String::from_utf8_lossy(&output.stdout), MAX_HITS))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn search_content_finds_tracked_and_untracked_files_with_positions() {
        let base = std::env::temp_dir().join(format!("whale-v1-search-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("src")).unwrap();
        let git = |args: &[&str]| {
            let out = Command::new("git").arg("-C").arg(&base).args(args).output().unwrap();
            assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
        };
        git(&["init", "-b", "main"]);
        git(&["config", "user.email", "test@example.com"]);
        git(&["config", "user.name", "Test"]);
        std::fs::write(base.join("src/app.ts"), "const needle = 1;\nconsole.log('needle');\n").unwrap();
        git(&["add", "."]);
        git(&["commit", "-m", "init"]);
        std::fs::write(base.join("notes.txt"), "Needle untracked\n").unwrap();
        let root = base.to_string_lossy().to_string();

        let hits = search_content(root.clone(), "needle".to_string(), false, false).unwrap();
        assert_eq!(
            hits,
            vec![
                SearchHit {
                    path: "notes.txt".into(),
                    line: 1,
                    column: 1,
                    text: "Needle untracked".into()
                },
                SearchHit {
                    path: "src/app.ts".into(),
                    line: 1,
                    column: 7,
                    text: "const needle = 1;".into()
                },
                SearchHit {
                    path: "src/app.ts".into(),
                    line: 2,
                    column: 14,
                    text: "console.log('needle');".into()
                },
            ]
        );
        let exact = search_content(root.clone(), "Needle".to_string(), true, false).unwrap();
        assert_eq!(exact.len(), 1);
        assert_eq!(exact[0].path, "notes.txt");
        assert!(search_content(root, "missing-token".to_string(), false, false).unwrap().is_empty());

        let _ = std::fs::remove_dir_all(&base);
    }
}
