use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

fn command_for(agent: &str, prompt: &str) -> Option<Command> {
    match agent {
        "claude" => {
            let mut cmd = Command::new("claude");
            cmd.arg("-p").arg("--output-format").arg("json").arg(prompt);
            Some(cmd)
        }
        "codex" => {
            let mut cmd = Command::new("codex");
            cmd.arg("exec").arg("--json").arg("--skip-git-repo-check").arg(prompt);
            Some(cmd)
        }
        _ => None,
    }
}

#[cfg(windows)]
fn shell_command_for(agent: &str, prompt: &str) -> Option<Command> {
    let mut cmd = Command::new("cmd");
    cmd.arg("/C");
    match agent {
        "claude" => {
            cmd.arg("claude").arg("-p").arg("--output-format").arg("json").arg(prompt);
            Some(cmd)
        }
        "codex" => {
            cmd.arg("codex").arg("exec").arg("--json").arg("--skip-git-repo-check").arg(prompt);
            Some(cmd)
        }
        _ => None,
    }
}

fn configure(cmd: &mut Command, dir: &Path) {
    cmd.current_dir(dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
}

fn spawn_agent(agent: &str, prompt: &str, dir: &Path) -> Result<Child, String> {
    let mut cmd = command_for(agent, prompt).ok_or_else(|| format!("unsupported agent: {agent}"))?;
    configure(&mut cmd, dir);
    match cmd.spawn() {
        Ok(child) => Ok(child),
        Err(first) => {
            #[cfg(windows)]
            if let Some(mut sh) = shell_command_for(agent, prompt) {
                configure(&mut sh, dir);
                return sh
                    .spawn()
                    .map_err(|e| format!("could not start {agent}: {first}; {e}"));
            }
            Err(format!("could not start {agent}: {first}"))
        }
    }
}

fn parse_reply(agent: &str, stdout: &str) -> String {
    let trimmed = stdout.trim();
    if agent == "claude" {
        if let Ok(value) = serde_json::from_str::<serde_json::Value>(trimmed) {
            if let Some(text) = value.get("result").and_then(|v| v.as_str()) {
                let text = text.trim();
                if !text.is_empty() {
                    return text.to_string();
                }
            }
        }
        return trimmed.to_string();
    }
    if agent == "codex" {
        let mut last: Option<String> = None;
        for line in trimmed.lines() {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(line) {
                if value.get("type").and_then(|v| v.as_str()) == Some("item.completed") {
                    if let Some(item) = value.get("item") {
                        if item.get("type").and_then(|v| v.as_str()) == Some("agent_message") {
                            if let Some(text) = item.get("text").and_then(|v| v.as_str()) {
                                last = Some(text.trim().to_string());
                            }
                        }
                    }
                }
            }
        }
        if let Some(text) = last {
            if !text.is_empty() {
                return text;
            }
        }
        return trimmed.to_string();
    }
    trimmed.to_string()
}

fn read_pipe(mut pipe: impl std::io::Read) -> String {
    let mut buf = Vec::new();
    let _ = pipe.read_to_end(&mut buf);
    String::from_utf8_lossy(&buf).to_string()
}

pub(crate) fn run_agent_blocking(cwd: &str, agent: &str, prompt: &str) -> Result<String, String> {
    let agent = agent.trim().to_lowercase();
    let prompt: String = prompt.chars().take(8000).collect();
    if prompt.trim().is_empty() {
        return Err("prompt is empty".to_string());
    }
    let dir = Path::new(cwd);
    if !dir.is_dir() {
        return Err(format!("folder does not exist: {cwd}"));
    }
    let mut child = spawn_agent(&agent, &prompt, dir)?;
    let stdout = child.stdout.take().ok_or_else(|| "no stdout".to_string())?;
    let stderr = child.stderr.take().ok_or_else(|| "no stderr".to_string())?;
    let out_reader = std::thread::spawn(move || read_pipe(stdout));
    let err_reader = std::thread::spawn(move || read_pipe(stderr));

    let started = Instant::now();
    let timeout = Duration::from_secs(180);
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if started.elapsed() > timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("agent timed out".to_string());
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(e) => return Err(format!("could not wait for agent: {e}")),
        }
    };
    let out = out_reader.join().unwrap_or_default();
    let err = err_reader.join().unwrap_or_default();
    if !status.success() {
        let msg = if err.trim().is_empty() {
            out.trim().to_string()
        } else {
            err.trim().to_string()
        };
        return Err(if msg.is_empty() { format!("{agent} failed") } else { msg });
    }
    let reply = parse_reply(&agent, &out);
    if reply.is_empty() {
        return Err(format!("{agent} returned no text"));
    }
    Ok(reply)
}

#[tauri::command]
pub async fn run_agent_prompt(cwd: String, agent: String, prompt: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || run_agent_blocking(&cwd, &agent, &prompt))
        .await
        .map_err(|e| format!("agent task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::parse_reply;

    #[test]
    fn parses_claude_json_and_codex_jsonl_replies() {
        let claude = r#"{"type":"result","result":"hello from claude"}"#;
        assert_eq!(parse_reply("claude", claude), "hello from claude");
        let codex = "{\"type\":\"item.completed\",\"item\":{\"type\":\"agent_message\",\"text\":\"hello from codex\"}}\n";
        assert_eq!(parse_reply("codex", codex), "hello from codex");
        assert_eq!(parse_reply("claude", "plain text"), "plain text");
    }
}
