use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;

use base64::Engine;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

struct PtySession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
pub struct PtyManager {
    sessions: Mutex<HashMap<String, PtySession>>,
}

#[derive(Clone, Serialize)]
struct OutputPayload {
    id: String,
    data: String,
}

fn default_shell() -> String {
    if let Ok(shell) = std::env::var("WHALE_SHELL") {
        if !shell.trim().is_empty() {
            return shell;
        }
    }
    if cfg!(windows) {
        let pwsh = std::process::Command::new("where").arg("pwsh.exe").output();
        if pwsh.map(|o| o.status.success()).unwrap_or(false) {
            return "pwsh.exe".to_string();
        }
        "powershell.exe".to_string()
    } else {
        std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".to_string())
    }
}

fn pty_size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        rows: rows.max(1),
        cols: cols.max(1),
        pixel_width: 0,
        pixel_height: 0,
    }
}

#[tauri::command]
pub fn terminal_open(
    app: AppHandle,
    manager: State<PtyManager>,
    id: String,
    cwd: String,
    cols: u16,
    rows: u16,
    startup: Option<String>,
) -> Result<(), String> {
    if manager.sessions.lock().unwrap().contains_key(&id) {
        return Err(format!("terminal {id} is already open"));
    }
    let pair = native_pty_system()
        .openpty(pty_size(cols, rows))
        .map_err(|e| format!("could not open terminal: {e}"))?;

    let shell = default_shell();
    let mut cmd = CommandBuilder::new(&shell);
    if let Some(startup) = startup.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if cfg!(windows) {
            if shell.to_lowercase().contains("cmd") {
                cmd.args(["/K", startup]);
            } else {
                cmd.args(["-NoLogo", "-NoExit", "-Command", startup]);
            }
        } else {
            cmd.args(["-c", &format!("{startup}; exec {shell}")]);
        }
    }
    let cwd = if cwd.trim().is_empty() {
        std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string())
    } else {
        cwd
    };
    cmd.cwd(&cwd);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");

    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("could not start shell: {e}"))?;
    drop(pair.slave);

    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("could not read terminal: {e}"))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|e| format!("could not write terminal: {e}"))?;

    manager.sessions.lock().unwrap().insert(
        id.clone(),
        PtySession { master: pair.master, writer, child },
    );

    let app_handle = app.clone();
    let session_id = id.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let data = base64::engine::general_purpose::STANDARD.encode(&buf[..n]);
                    let _ = app_handle.emit(
                        "terminal://output",
                        OutputPayload { id: session_id.clone(), data },
                    );
                }
            }
        }
        let _ = app_handle.emit("terminal://exit", session_id);
    });

    Ok(())
}

#[tauri::command]
pub fn terminal_write(manager: State<PtyManager>, id: String, data: String) -> Result<(), String> {
    let mut sessions = manager.sessions.lock().unwrap();
    let session = sessions.get_mut(&id).ok_or_else(|| format!("terminal {id} is not open"))?;
    session.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    session.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn terminal_resize(manager: State<PtyManager>, id: String, cols: u16, rows: u16) -> Result<(), String> {
    let sessions = manager.sessions.lock().unwrap();
    let session = sessions.get(&id).ok_or_else(|| format!("terminal {id} is not open"))?;
    session.master.resize(pty_size(cols, rows)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn terminal_close(manager: State<PtyManager>, id: String) -> Result<(), String> {
    let session = manager.sessions.lock().unwrap().remove(&id);
    if let Some(mut session) = session {
        let _ = session.child.kill();
        let _ = session.child.wait();
    }
    Ok(())
}
