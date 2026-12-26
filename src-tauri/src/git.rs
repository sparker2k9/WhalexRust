use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Worktree {
    pub path: String,
    pub branch: Option<String>,
    pub head: String,
    pub is_main: bool,
    pub is_detached: bool,
    pub is_bare: bool,
    pub prunable: bool,
    pub is_git: bool,
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub path: String,
    pub status: String,
    pub staged: bool,
    pub untracked: bool,
}

fn run_git(dir: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .map_err(|e| format!("could not start git: {e}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(if !stderr.is_empty() {
            stderr
        } else if !stdout.is_empty() {
            stdout
        } else {
            "git command failed".to_string()
        })
    }
}

pub fn normalize(path: &str) -> String {
    let raw = Path::new(path);
    let resolved = std::fs::canonicalize(raw).unwrap_or_else(|_| raw.to_path_buf());
    let cleaned = resolved.to_string_lossy().replace('\\', "/");
    let cleaned = cleaned.trim_end_matches('/').to_string();
    if cfg!(windows) {
        cleaned.to_lowercase()
    } else {
        cleaned
    }
}

pub fn main_repo_root(path: &str) -> Result<String, String> {
    let git_dir = run_git(path, &["rev-parse", "--path-format=absolute", "--git-common-dir"])?;
    let git_dir = PathBuf::from(git_dir.trim());
    if git_dir.file_name() == Some(std::ffi::OsStr::new(".git")) {
        let root = git_dir.parent().map(Path::to_path_buf).unwrap_or(git_dir);
        Ok(root.to_string_lossy().replace('\\', "/"))
    } else {
        Err(format!("not a git worktree: {path}"))
    }
}

fn parse_porcelain(text: &str, main_key: &str) -> Vec<Worktree> {
    let mut worktrees: Vec<Worktree> = Vec::new();
    for line in text.lines() {
        if let Some(path) = line.strip_prefix("worktree ") {
            worktrees.push(Worktree {
                path: path.to_string(),
                branch: None,
                head: String::new(),
                is_main: normalize(path) == main_key,
                is_detached: false,
                is_bare: false,
                prunable: false,
                is_git: true,
            });
            continue;
        }
        let Some(wt) = worktrees.last_mut() else { continue };
        if let Some(head) = line.strip_prefix("HEAD ") {
            wt.head = head.to_string();
        } else if let Some(branch) = line.strip_prefix("branch ") {
            wt.branch = Some(branch.strip_prefix("refs/heads/").unwrap_or(branch).to_string());
        } else if line == "detached" {
            wt.is_detached = true;
        } else if line == "bare" {
            wt.is_bare = true;
        } else if line.starts_with("prunable") {
            wt.prunable = true;
        }
    }
    worktrees
}

pub fn list_worktrees(repo: &str) -> Result<Vec<Worktree>, String> {
    let root = match main_repo_root(repo) {
        Ok(root) => root,
        Err(_) if std::path::Path::new(repo).is_dir() => {
            return Ok(vec![Worktree {
                path: repo.to_string(),
                branch: None,
                head: String::new(),
                is_main: true,
                is_detached: false,
                is_bare: false,
                prunable: false,
                is_git: false,
            }]);
        }
        Err(err) => return Err(err),
    };
    let text = run_git(&root, &["worktree", "list", "--porcelain"])?;
    Ok(parse_porcelain(&text, &normalize(&root)))
}

pub fn create_worktree(repo: &str, path: &str, branch: &str) -> Result<Worktree, String> {
    let root = main_repo_root(repo)?;
    let branch = branch.trim();
    if branch.is_empty() || branch.starts_with('-') {
        return Err("branch name is empty or invalid".to_string());
    }
    run_git(&root, &["check-ref-format", "--branch", branch])
        .map_err(|_| format!("invalid branch name: {branch}"))?;
    if Path::new(path).exists() {
        return Err(format!("path already exists: {path}"));
    }
    if let Some(parent) = Path::new(path).parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    if let Err(err) = run_git(&root, &["worktree", "add", "-b", branch, path]) {
        // Reuse an existing branch when the name is already taken.
        if err.contains("already exists") {
            run_git(&root, &["worktree", "add", path, branch])?;
        } else {
            return Err(err);
        }
    }
    let key = normalize(path);
    list_worktrees(&root)?
        .into_iter()
        .find(|w| normalize(&w.path) == key)
        .ok_or_else(|| "worktree was created but not listed".to_string())
}

fn status_label(code: char) -> &'static str {
    match code {
        'M' => "modified",
        'A' => "added",
        'D' => "deleted",
        'R' => "renamed",
        'C' => "copied",
        'T' => "typechange",
        _ => "changed",
    }
}

fn parse_status_z(text: &str) -> Vec<ChangedFile> {
    let mut out = Vec::new();
    let mut parts = text.split('\0');
    while let Some(entry) = parts.next() {
        if entry.len() < 4 {
            continue;
        }
        let bytes = entry.as_bytes();
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let path = entry[3..].to_string();
        if matches!(x, 'R' | 'C') || matches!(y, 'R' | 'C') {
            // Rename and copy records carry the old path as the next field.
            let _ = parts.next();
        }
        if x == '?' && y == '?' {
            out.push(ChangedFile { path, status: "untracked".to_string(), staged: false, untracked: true });
            continue;
        }
        let conflicted = matches!(x, 'U') || matches!(y, 'U') || (x == 'A' && y == 'A') || (x == 'D' && y == 'D');
        if conflicted {
            out.push(ChangedFile { path, status: "conflicted".to_string(), staged: false, untracked: false });
            continue;
        }
        if x != ' ' {
            out.push(ChangedFile {
                path: path.clone(),
                status: status_label(x).to_string(),
                staged: true,
                untracked: false,
            });
        }
        if y != ' ' {
            out.push(ChangedFile {
                path,
                status: status_label(y).to_string(),
                staged: false,
                untracked: false,
            });
        }
    }
    out
}

pub fn status(repo: &str) -> Result<Vec<ChangedFile>, String> {
    if main_repo_root(repo).is_err() {
        return Ok(Vec::new());
    }
    let text = run_git(repo, &["status", "--porcelain=v1", "-z", "--untracked-files=all"])?;
    Ok(parse_status_z(&text))
}

pub fn diff(repo: &str, path: &str, staged: bool) -> Result<String, String> {
    let mut args = vec!["diff", "--no-color"];
    if staged {
        args.push("--cached");
    }
    args.push("--");
    args.push(path);
    run_git(repo, &args)
}

pub fn stage(repo: &str, path: &str) -> Result<(), String> {
    run_git(repo, &["add", "--", path]).map(|_| ())
}

pub fn unstage(repo: &str, path: &str) -> Result<(), String> {
    run_git(repo, &["reset", "-q", "HEAD", "--", path])
        .or_else(|_| run_git(repo, &["rm", "--cached", "-q", "--", path]))
        .map(|_| ())
}

pub fn revert_file(repo: &str, path: &str) -> Result<(), String> {
    let path = path.trim();
    if path.is_empty() || path.starts_with('-') {
        return Err("path is empty or invalid".to_string());
    }
    run_git(repo, &["checkout", "--", path]).map(|_| ())
}

pub fn commit(repo: &str, message: &str) -> Result<(), String> {
    let message = message.trim();
    if message.is_empty() {
        return Err("commit message is empty".to_string());
    }
    run_git(repo, &["commit", "-m", message]).map(|_| ())
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    pub name: String,
    pub current: bool,
}

pub fn list_branches(repo: &str) -> Result<Vec<Branch>, String> {
    let current = run_git(repo, &["rev-parse", "--abbrev-ref", "HEAD"])
        .unwrap_or_default()
        .trim()
        .to_string();
    let text = run_git(repo, &["branch", "--format=%(refname:short)"])?;
    let mut out = Vec::new();
    for line in text.lines() {
        let name = line.trim();
        if name.is_empty() {
            continue;
        }
        out.push(Branch { name: name.to_string(), current: name == current });
    }
    if out.is_empty() {
        // Detached HEAD: still list the current ref.
        if !current.is_empty() && current != "HEAD" {
            out.push(Branch { name: current.clone(), current: true });
        }
    }
    Ok(out)
}

pub fn checkout_branch(repo: &str, branch: &str) -> Result<(), String> {
    let branch = branch.trim();
    if branch.is_empty() || branch.starts_with('-') {
        return Err("branch name is empty or invalid".to_string());
    }
    run_git(repo, &["checkout", branch]).map(|_| ())
}

pub fn create_branch(repo: &str, branch: &str) -> Result<(), String> {
    let branch = branch.trim();
    if branch.is_empty() || branch.starts_with('-') {
        return Err("branch name is empty or invalid".to_string());
    }
    run_git(repo, &["check-ref-format", "--branch", branch])
        .map_err(|_| format!("invalid branch name: {branch}"))?;
    run_git(repo, &["checkout", "-b", branch]).map(|_| ())
}

pub fn delete_branch(repo: &str, branch: &str) -> Result<(), String> {
    let branch = branch.trim();
    if branch.is_empty() || branch.starts_with('-') {
        return Err("branch name is empty or invalid".to_string());
    }
    let current = run_git(repo, &["rev-parse", "--abbrev-ref", "HEAD"])
        .unwrap_or_default()
        .trim()
        .to_string();
    if branch == current {
        return Err("cannot delete the current branch".to_string());
    }
    run_git(repo, &["branch", "-D", branch]).map(|_| ())
}

pub fn stash(repo: &str) -> Result<(), String> {
    run_git(repo, &["stash", "push", "-m", "Whale stash"]).map(|_| ())
}

pub fn stash_pop(repo: &str) -> Result<(), String> {
    run_git(repo, &["stash", "pop"]).map(|_| ())
}

pub fn stash_list(repo: &str) -> Result<Vec<String>, String> {
    let text = run_git(repo, &["stash", "list"])?;
    Ok(text.lines().filter(|l| !l.trim().is_empty()).map(|l| l.to_string()).collect())
}

pub fn pull(repo: &str) -> Result<String, String> {
    run_git(repo, &["pull", "--ff-only"])
}

pub fn push(repo: &str) -> Result<String, String> {
    run_git(repo, &["push"])
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub hash: String,
    pub short_hash: String,
    pub subject: String,
    pub author: String,
    pub date: String,
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlameLine {
    pub line: u32,
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub date: String,
    pub text: String,
}

pub fn blame(repo: &str, path: &str) -> Result<Vec<BlameLine>, String> {
    let path = path.trim();
    if path.is_empty() || path.starts_with('-') {
        return Err("path is empty or invalid".to_string());
    }
    let output = std::process::Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(["blame", "--line-porcelain", path])
        .output()
        .map_err(|e| format!("could not start git: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "git blame failed".to_string()
        } else {
            stderr
        });
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut out = Vec::new();
    let mut current_hash = String::new();
    let mut current_author = String::new();
    let mut current_date = String::new();
    let mut line_no: u32 = 0;
    for raw in text.lines() {
        let row = raw.trim_end_matches('\r');
        if row.starts_with('\t') {
            out.push(BlameLine {
                line: line_no,
                hash: current_hash.clone(),
                short_hash: current_hash.chars().take(7).collect(),
                author: current_author.clone(),
                date: current_date.clone(),
                text: row.trim_start_matches('\t').to_string(),
            });
        } else if let Some(rest) = row.strip_prefix("author ") {
            current_author = rest.to_string();
        } else if let Some(rest) = row.strip_prefix("author-time ") {
            // convert epoch to date string (YYYY-MM-DD)
            if let Ok(epoch) = rest.parse::<i64>() {
                // simple conversion using chrono-like manual calc is complex; store epoch as string fallback
                current_date = format_epoch(epoch);
            }
        } else {
            // header line: <hash> <orig_line> <final_line> [<num_lines>]
            let parts: Vec<&str> = row.split_whitespace().collect();
            if parts.len() >= 3 && parts[0].len() == 40 {
                current_hash = parts[0].to_string();
                if let Ok(n) = parts[2].parse::<u32>() {
                    line_no = n;
                }
            }
        }
    }
    Ok(out)
}

fn format_epoch(epoch: i64) -> String {
    // Convert Unix epoch to YYYY-MM-DD using a simple algorithm.
    let days = epoch / 86400;
    // Days since 1970-01-01
    let (y, m, d) = days_to_ymd(days);
    format!("{:04}-{:02}-{:02}", y, m, d)
}

fn days_to_ymd(days: i64) -> (i64, u32, u32) {
    // Algorithm from Howard Hinnant's date library.
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let y = if m <= 2 { y + 1 } else { y };
    (y, m, d)
}

pub fn log(repo: &str, count: usize) -> Result<Vec<Commit>, String> {
    let n = count.max(1).min(200);
    let format = "%H%x1f%h%x1f%s%x1f%an%x1f%ad";
    let text = run_git(repo, &["log", &format!("-{}", n), &format!("--format={}", format), "--date=short"])?;
    let mut out = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() < 5 {
            continue;
        }
        out.push(Commit {
            hash: parts[0].to_string(),
            short_hash: parts[1].to_string(),
            subject: parts[2].to_string(),
            author: parts[3].to_string(),
            date: parts[4].to_string(),
        });
    }
    Ok(out)
}

pub fn log_file(repo: &str, path: &str, count: usize) -> Result<Vec<Commit>, String> {
    let path = path.trim();
    if path.is_empty() || path.starts_with('-') {
        return Err("path is empty or invalid".to_string());
    }
    let n = count.max(1).min(200);
    let format = "%H%x1f%h%x1f%s%x1f%an%x1f%ad";
    let output = std::process::Command::new("git")
        .arg("-C")
        .arg(repo)
        .arg("log")
        .arg(format!("-{}", n))
        .arg(format!("--format={}", format))
        .arg("--date=short")
        .arg("--follow")
        .arg("--")
        .arg(path)
        .output()
        .map_err(|e| format!("could not start git: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "git log failed".to_string()
        } else {
            stderr
        });
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut out = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() < 5 {
            continue;
        }
        out.push(Commit {
            hash: parts[0].to_string(),
            short_hash: parts[1].to_string(),
            subject: parts[2].to_string(),
            author: parts[3].to_string(),
            date: parts[4].to_string(),
        });
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_main_linked_detached_and_prunable_worktrees() {
        let key = if cfg!(windows) { "c:/repo" } else { "/repo" };
        let text = format!(
            "worktree {}\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/main\n\n\
             worktree /repo-feat\nHEAD 2222222222222222222222222222222222222222\nbranch refs/heads/feat/x\n\n\
             worktree /repo-detached\nHEAD 3333333333333333333333333333333333333333\ndetached\nprunable gitdir file points to non-existent location\n\n\
             worktree /repo-bare\nHEAD 4444444444444444444444444444444444444444\nbare\n",
            if cfg!(windows) { "C:/repo" } else { "/repo" }
        );
        let list = parse_porcelain(&text, key);
        assert_eq!(list.len(), 4);
        assert!(list[0].is_main);
        assert_eq!(list[0].branch.as_deref(), Some("main"));
        assert_eq!(list[1].branch.as_deref(), Some("feat/x"));
        assert!(!list[1].is_main);
        assert!(list[2].is_detached && list[2].prunable && list[2].branch.is_none());
        assert!(list[3].is_bare && list[3].branch.is_none());
    }

    #[test]
    fn parses_porcelain_status_with_renames_and_conflicts() {
        let text = "M  staged.ts\0MM both.ts\0 M worktree.ts\0?? new.ts\0R  new-name.ts\0old-name.ts\0UU conflict.ts\0";
        let list = parse_status_z(text);
        let find = |path: &str, staged: bool| list.iter().find(|f| f.path == path && f.staged == staged).cloned();
        assert_eq!(find("staged.ts", true).unwrap().status, "modified");
        assert_eq!(find("both.ts", true).unwrap().status, "modified");
        assert_eq!(find("both.ts", false).unwrap().status, "modified");
        assert_eq!(find("worktree.ts", false).unwrap().status, "modified");
        let untracked = find("new.ts", false).unwrap();
        assert!(untracked.untracked && untracked.status == "untracked");
        assert_eq!(find("new-name.ts", true).unwrap().status, "renamed");
        assert!(list.iter().all(|f| f.path != "old-name.ts"));
        assert_eq!(find("conflict.ts", false).unwrap().status, "conflicted");
        assert_eq!(list.len(), 7);
    }

    #[test]
    fn creates_and_deletes_branch() {
        let base = std::env::temp_dir().join(format!("whale-v1-branch-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let repo = base.join("repo");
        std::fs::create_dir_all(&repo).unwrap();
        let git = |args: &[&str]| {
            let out = Command::new("git").arg("-C").arg(&repo).args(args).output().unwrap();
            assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
        };
        git(&["init", "-b", "main"]);
        git(&["config", "user.email", "test@example.com"]);
        git(&["config", "user.name", "Test"]);
        git(&["commit", "--allow-empty", "-m", "init"]);
        let repo_str = repo.to_string_lossy().to_string();
        create_branch(&repo_str, "feature/x").unwrap();
        let current = run_git(&repo_str, &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap();
        assert_eq!(current.trim(), "feature/x");
        checkout_branch(&repo_str, "main").unwrap();
        assert!(delete_branch(&repo_str, "missing").is_err());
        assert!(delete_branch(&repo_str, "feature/x").is_ok());
        assert!(list_branches(&repo_str).unwrap().iter().all(|b| b.name != "feature/x"));
        assert!(delete_branch(&repo_str, "main").is_err());
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn creates_and_lists_worktree_in_real_repo() {
        let base = std::env::temp_dir().join(format!("whale-v1-git-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let repo = base.join("repo");
        let wt = base.join("repo-feature");
        std::fs::create_dir_all(&repo).unwrap();
        let git = |args: &[&str]| {
            let out = Command::new("git").arg("-C").arg(&repo).args(args).output().unwrap();
            assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
        };
        git(&["init", "-b", "main"]);
        git(&["config", "user.email", "test@example.com"]);
        git(&["config", "user.name", "Test"]);
        git(&["commit", "--allow-empty", "-m", "init"]);

        let repo_str = repo.to_string_lossy().to_string();
        let wt_str = wt.to_string_lossy().to_string();
        let created = create_worktree(&repo_str, &wt_str, "feature/x").unwrap();
        assert_eq!(created.branch.as_deref(), Some("feature/x"));
        assert!(!created.is_main);

        let list = list_worktrees(&repo_str).unwrap();
        assert_eq!(list.len(), 2);
        assert!(list[0].is_main && list[0].branch.as_deref() == Some("main"));
        assert!(list.iter().any(|w| normalize(&w.path) == normalize(&wt_str) && w.branch.as_deref() == Some("feature/x")));

        // Reusing an existing branch that is not checked out attaches to it.
        git(&["branch", "reuse"]);
        let wt2 = base.join("repo-reuse");
        let wt2_str = wt2.to_string_lossy().to_string();
        let reused = create_worktree(&repo_str, &wt2_str, "reuse").unwrap();
        assert_eq!(reused.branch.as_deref(), Some("reuse"));
        assert_eq!(list_worktrees(&repo_str).unwrap().len(), 3);

        // Stage, commit, and status round-trip in the linked worktree.
        std::fs::write(wt.join("hello.txt"), "hi\n").unwrap();
        assert_eq!(status(&wt_str).unwrap(), vec![ChangedFile {
            path: "hello.txt".to_string(),
            status: "untracked".to_string(),
            staged: false,
            untracked: true,
        }]);
        stage(&wt_str, "hello.txt").unwrap();
        assert!(status(&wt_str).unwrap().iter().any(|f| f.path == "hello.txt" && f.staged && f.status == "added"));
        unstage(&wt_str, "hello.txt").unwrap();
        assert!(status(&wt_str).unwrap().iter().all(|f| !f.staged));
        stage(&wt_str, "hello.txt").unwrap();
        commit(&wt_str, "add hello").unwrap();
        assert!(status(&wt_str).unwrap().is_empty());

        let _ = std::fs::remove_dir_all(&base);
    }
}
