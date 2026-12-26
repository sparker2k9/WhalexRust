use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::State;

fn now_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}

/// Saved tokens for the issue lists. Tokens stay in the app data folder.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Integrations {
    #[serde(default)]
    pub github_token: String,
    /// `owner/name`, or empty to read it from the workspace git remote.
    #[serde(default)]
    pub github_repo: String,
    #[serde(default)]
    pub linear_key: String,
}

pub struct IntegrationStore {
    path: PathBuf,
    items: Mutex<Integrations>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Issue {
    pub id: String,
    /// "github" or "linear"
    pub source: String,
    /// "#12" or "ENG-42"
    pub reference: String,
    pub title: String,
    pub url: String,
    pub state: String,
    pub labels: Vec<String>,
}

impl IntegrationStore {
    pub fn new(path: PathBuf) -> Self {
        let items: Integrations = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            path,
            items: Mutex::new(items),
        }
    }

    fn save(&self, items: &Integrations) -> Result<(), String> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("could not create app data: {e}"))?;
        }
        let text = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, text).map_err(|e| format!("could not save integrations: {e}"))
    }

    pub fn get(&self) -> Integrations {
        self.items.lock().unwrap().clone()
    }

    pub fn set(
        &self,
        github_token: &str,
        github_repo: &str,
        linear_key: &str,
    ) -> Result<Integrations, String> {
        let repo = github_repo.trim();
        if !repo.is_empty() && !is_owner_repo(repo) {
            return Err("repository must look like owner/name".to_string());
        }
        let next = Integrations {
            github_token: github_token.trim().to_string(),
            github_repo: repo.to_string(),
            linear_key: linear_key.trim().to_string(),
        };
        self.save(&next)?;
        *self.items.lock().unwrap() = next.clone();
        Ok(next)
    }
}

fn is_owner_repo(value: &str) -> bool {
    let mut parts = value.split('/');
    let owner = parts.next().unwrap_or_default();
    let name = parts.next().unwrap_or_default();
    parts.next().is_none()
        && !owner.is_empty()
        && !name.is_empty()
        && owner
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

fn http_get_status(out: &std::process::Output) -> u16 {
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse::<u16>()
        .unwrap_or(0)
}

/// Small HTTP call through the system `curl`, so the app needs no HTTP crate.
/// The token goes in a private config file, not in the process command line.
fn curl_request(url: &str, method: &str, body: Option<&str>, auth: Option<&str>) -> Result<String, String> {
    let curl = if cfg!(windows) { "curl.exe" } else { "curl" };
    let stamp = now_nanos();
    let dir = std::env::temp_dir();
    let out_path = dir.join(format!("whale-issue-{stamp}.json"));
    let cfg_path = dir.join(format!("whale-curl-{stamp}.conf"));
    let mut config_written = false;

    let mut cmd = Command::new(curl);
    cmd.args([
        "-sS",
        "--max-time",
        "25",
        "-A",
        "whale-v1",
        "-o",
        &out_path.to_string_lossy(),
        "-w",
        "%{http_code}",
    ]);
    if let Some(token) = auth {
        let text = format!("header = \"Authorization: {token}\"\n");
        std::fs::write(&cfg_path, text).map_err(|e| format!("could not write curl config: {e}"))?;
        config_written = true;
        cmd.arg("-K").arg(&cfg_path);
    }
    if method != "GET" {
        cmd.args(["-X", method]);
    }
    if let Some(payload) = body {
        cmd.args(["-H", "Content-Type: application/json", "--data-raw", payload]);
    }
    cmd.arg(url);

    let out = cmd.output();
    let result = match out {
        Ok(output) => {
            let status = http_get_status(&output);
            let body_text = std::fs::read_to_string(&out_path).unwrap_or_default();
            if (200..300).contains(&status) {
                Ok(body_text)
            } else if status == 0 {
                Err(format!(
                    "curl failed: {}",
                    String::from_utf8_lossy(&output.stderr).trim()
                ))
            } else if status == 401 || status == 403 {
                Err(format!("not allowed ({status}). Check the token."))
            } else {
                let text = body_text.trim();
                let short: String = text.chars().take(200).collect();
                Err(format!("request failed ({status}): {short}"))
            }
        }
        Err(e) => Err(format!("could not run curl: {e}")),
    };
    std::fs::remove_file(&out_path).ok();
    if config_written {
        std::fs::remove_file(&cfg_path).ok();
    }
    result
}

pub fn parse_github_slug(url: &str) -> Option<String> {
    let text = url.trim().trim_end_matches('/').trim_end_matches(".git");
    let rest = text
        .strip_prefix("git@github.com:")
        .or_else(|| text.strip_prefix("https://github.com/"))
        .or_else(|| text.strip_prefix("http://github.com/"))
        .or_else(|| text.strip_prefix("ssh://git@github.com/"))
        .or_else(|| text.strip_prefix("git://github.com/"))?;
    let mut parts = rest.split('/');
    let owner = parts.next().unwrap_or_default();
    let name = parts.next().unwrap_or_default();
    if owner.is_empty() || name.is_empty() || !is_owner_repo(&format!("{owner}/{name}")) {
        return None;
    }
    Some(format!("{owner}/{name}"))
}

pub fn map_github_issues(body: &str) -> Result<Vec<Issue>, String> {
    let value: serde_json::Value =
        serde_json::from_str(body).map_err(|e| format!("bad GitHub reply: {e}"))?;
    let list = value
        .as_array()
        .ok_or("GitHub reply is not a list")?;
    let mut out = Vec::new();
    for raw in list {
        // The issues endpoint also returns pull requests.
        if raw.get("pull_request").is_some() {
            continue;
        }
        let number = raw.get("number").and_then(|v| v.as_u64()).unwrap_or(0);
        let title = raw.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if number == 0 || title.is_empty() {
            continue;
        }
        let url = raw.get("html_url").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let state = raw.get("state").and_then(|v| v.as_str()).unwrap_or("open").to_string();
        let labels = raw
            .get("labels")
            .and_then(|v| v.as_array())
            .map(|list| {
                list.iter()
                    .filter_map(|l| l.get("name").and_then(|v| v.as_str()))
                    .map(|s| s.to_string())
                    .collect::<Vec<String>>()
            })
            .unwrap_or_default();
        out.push(Issue {
            id: format!("github-{number}"),
            source: "github".to_string(),
            reference: format!("#{number}"),
            title,
            url,
            state,
            labels,
        });
    }
    Ok(out)
}

pub fn map_linear_issues(body: &str) -> Result<Vec<Issue>, String> {
    let value: serde_json::Value =
        serde_json::from_str(body).map_err(|e| format!("bad Linear reply: {e}"))?;
    if let Some(errors) = value.get("errors") {
        return Err(format!("Linear error: {errors}"));
    }
    let nodes = value
        .get("data")
        .and_then(|d| d.get("viewer"))
        .and_then(|v| v.get("assignedIssues"))
        .and_then(|a| a.get("nodes"))
        .and_then(|n| n.as_array())
        .ok_or("Linear reply has no issues")?;
    let mut out = Vec::new();
    for node in nodes {
        let identifier = node
            .get("identifier")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let title = node.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if identifier.is_empty() || title.is_empty() {
            continue;
        }
        let state = node
            .get("state")
            .and_then(|s| s.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let state_type = node
            .get("state")
            .and_then(|s| s.get("type"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if matches!(state_type, "completed" | "canceled") {
            continue;
        }
        let labels = node
            .get("labels")
            .and_then(|l| l.get("nodes"))
            .and_then(|n| n.as_array())
            .map(|list| {
                list.iter()
                    .filter_map(|l| l.get("name").and_then(|v| v.as_str()))
                    .map(|s| s.to_string())
                    .collect::<Vec<String>>()
            })
            .unwrap_or_default();
        out.push(Issue {
            id: format!("linear-{identifier}"),
            source: "linear".to_string(),
            reference: identifier,
            title,
            url: node.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            state,
            labels,
        });
    }
    Ok(out)
}

fn repo_from_git(repo_path: &str) -> Option<String> {
    if repo_path.trim().is_empty() {
        return None;
    }
    let out = Command::new("git")
        .args(["-C", repo_path, "remote", "get-url", "origin"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    parse_github_slug(&String::from_utf8_lossy(&out.stdout))
}

#[tauri::command]
pub fn load_integrations(store: State<IntegrationStore>) -> Integrations {
    store.get()
}

#[tauri::command(rename_all = "snake_case")]
pub fn save_integrations(
    store: State<IntegrationStore>,
    github_token: String,
    github_repo: String,
    linear_key: String,
) -> Result<Integrations, String> {
    store.set(&github_token, &github_repo, &linear_key)
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_github_issues(
    store: State<IntegrationStore>,
    repo_path: String,
) -> Result<Vec<Issue>, String> {
    let saved = store.get();
    if saved.github_token.is_empty() {
        return Err("Add a GitHub token in Settings.".to_string());
    }
    let slug = if saved.github_repo.is_empty() {
        repo_from_git(&repo_path).ok_or("No GitHub remote found. Set a repository in Settings.")?
    } else {
        saved.github_repo.clone()
    };
    let url = format!("https://api.github.com/repos/{slug}/issues?state=open&per_page=50");
    let body = curl_request(
        &url,
        "GET",
        None,
        Some(&format!("token {}", saved.github_token)),
    )?;
    map_github_issues(&body)
}

#[tauri::command]
pub fn list_linear_issues(store: State<IntegrationStore>) -> Result<Vec<Issue>, String> {
    let saved = store.get();
    if saved.linear_key.is_empty() {
        return Err("Add a Linear API key in Settings.".to_string());
    }
    let query = "query { viewer { assignedIssues(first: 50) { nodes { identifier title url state { name type } labels { nodes { name } } } } } }";
    let payload = serde_json::json!({ "query": query }).to_string();
    let body = curl_request(
        "https://api.linear.app/graphql",
        "POST",
        Some(&payload),
        Some(&saved.linear_key),
    )?;
    map_linear_issues(&body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_github_remote_urls() {
        assert_eq!(
            parse_github_slug("git@github.com:acme/whale.git").unwrap(),
            "acme/whale"
        );
        assert_eq!(
            parse_github_slug("https://github.com/acme/whale.git\n").unwrap(),
            "acme/whale"
        );
        assert_eq!(
            parse_github_slug("https://github.com/acme/whale").unwrap(),
            "acme/whale"
        );
        assert!(parse_github_slug("https://gitlab.com/acme/whale.git").is_none());
        assert!(parse_github_slug("git@github.com:acme").is_none());
    }

    #[test]
    fn maps_github_issues_and_skips_pull_requests() {
        let body = r#"[
          {"number": 7, "title": "Fix login", "html_url": "https://github.com/acme/whale/issues/7",
           "state": "open", "labels": [{"name": "bug"}]},
          {"number": 8, "title": "A pull request", "html_url": "u", "state": "open",
           "pull_request": {"url": "x"}, "labels": []}
        ]"#;
        let issues = map_github_issues(body).unwrap();
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].reference, "#7");
        assert_eq!(issues[0].source, "github");
        assert_eq!(issues[0].labels, vec!["bug".to_string()]);
    }

    #[test]
    fn maps_linear_issues_and_hides_done() {
        let body = r#"{"data":{"viewer":{"assignedIssues":{"nodes":[
          {"identifier":"ENG-1","title":"Ship it","url":"https://linear.app/x","state":{"name":"In progress","type":"started"},
           "labels":{"nodes":[{"name":"app"}]}},
          {"identifier":"ENG-2","title":"Done","url":"","state":{"name":"Done","type":"completed"},"labels":{"nodes":[]}}
        ]}}}}"#;
        let issues = map_linear_issues(body).unwrap();
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].reference, "ENG-1");
        assert_eq!(issues[0].labels, vec!["app".to_string()]);
    }

    #[test]
    fn linear_errors_are_reported() {
        let body = r#"{"errors":[{"message":"bad key"}]}"#;
        assert!(map_linear_issues(body).is_err());
    }

    #[test]
    fn store_saves_and_validates_repo() {
        let dir = std::env::temp_dir().join(format!("whale-int-test-{}", now_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = IntegrationStore::new(dir.join("integrations.json"));
        assert!(store.set("t", "not a repo", "k").is_err());
        let saved = store.set("t", "acme/whale", "k").unwrap();
        assert_eq!(saved.github_repo, "acme/whale");
        let again = IntegrationStore::new(dir.join("integrations.json"));
        assert_eq!(again.get(), saved);
        std::fs::remove_dir_all(&dir).ok();
    }
}
