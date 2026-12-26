use std::path::Path;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::bots::{BotChats, BotStore};
use crate::groups::{GroupMessage, GroupStore};

const MAX_HITS: usize = 200;
const BEFORE: usize = 40;
const AFTER: usize = 120;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ChatHit {
    /// "bot" or "group"
    pub kind: String,
    pub owner_id: String,
    pub owner_name: String,
    /// Bot chat id, or group thread id. Empty means the room's main list.
    pub chat_id: String,
    pub chat_title: String,
    pub role: String,
    pub snippet: String,
    pub at: u64,
}

/// A short piece of `text` around the first match of `query`, with `...` marks.
pub fn snippet(text: &str, query: &str) -> Option<String> {
    let lower = text.to_lowercase();
    let needle = query.to_lowercase();
    let idx = lower.find(&needle)?;
    // Char boundaries: map byte index to char index safely.
    let start = text[..idx].char_indices().rev().nth(BEFORE).map(|(i, _)| i).unwrap_or(0);
    let after_start = idx + needle.len().min(text.len() - idx);
    let end = text[after_start..]
        .char_indices()
        .nth(AFTER)
        .map(|(i, _)| after_start + i)
        .unwrap_or(text.len());
    let mut out = String::new();
    if start > 0 {
        out.push('…');
    }
    out.push_str(text[start..end].trim());
    if end < text.len() {
        out.push('…');
    }
    Some(out.replace('\n', " "))
}

fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> Option<T> {
    let text = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn search_bots(bots: &[crate::bots::Bot], query: &str, out: &mut Vec<ChatHit>) {
    for bot in bots {
        if bot.home.is_empty() {
            continue;
        }
        let path = Path::new(&bot.home).join("chats.json");
        let Some(chats) = read_json::<BotChats>(&path) else {
            continue;
        };
        for chat in chats.chats {
            for message in chat.messages {
                if out.len() >= MAX_HITS {
                    return;
                }
                if let Some(snippet) = snippet(&message.text, query) {
                    out.push(ChatHit {
                        kind: "bot".to_string(),
                        owner_id: bot.id.clone(),
                        owner_name: bot.name.clone(),
                        chat_id: chat.id.clone(),
                        chat_title: chat.title.clone(),
                        role: message.role.clone(),
                        snippet,
                        at: message.at,
                    });
                }
            }
        }
    }
}

pub fn search_groups(groups: &[crate::groups::Group], query: &str, out: &mut Vec<ChatHit>) {
    for group in groups {
        if group.folder.is_empty() {
            continue;
        }
        let path = Path::new(&group.folder).join("room.json");
        let Some(messages) = read_json::<Vec<GroupMessage>>(&path) else {
            continue;
        };
        for message in messages {
            if out.len() >= MAX_HITS {
                return;
            }
            if let Some(snippet) = snippet(&message.text, query) {
                out.push(ChatHit {
                    kind: "group".to_string(),
                    owner_id: group.id.clone(),
                    owner_name: group.name.clone(),
                    chat_id: message.thread_id.clone().unwrap_or_default(),
                    chat_title: String::new(),
                    role: message.author.clone(),
                    snippet,
                    at: message.at,
                });
            }
        }
    }
}

#[tauri::command(rename_all = "snake_case")]
pub fn search_chats(
    bots: State<Arc<BotStore>>,
    groups: State<GroupStore>,
    query: String,
) -> Result<Vec<ChatHit>, String> {
    let query = query.trim();
    if query.chars().count() < 2 {
        return Err("Type at least 2 characters.".to_string());
    }
    let mut out = Vec::new();
    search_bots(&bots.list(), query, &mut out);
    search_groups(&groups.list(), query, &mut out);
    out.sort_by(|a, b| b.at.cmp(&a.at));
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bots::{Bot, ChatMessage};

    fn write(path: &Path, text: &str) {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(path, text).unwrap();
    }

    #[test]
    fn snippet_is_case_insensitive_and_adds_marks() {
        let text = format!("{}NEEDLE{}", "a".repeat(100), "b".repeat(300));
        let out = snippet(&text, "needle").unwrap();
        assert!(out.starts_with('…'));
        assert!(out.ends_with('…'));
        assert!(out.contains("NEEDLE"));
        assert!(out.len() < text.len());
        assert!(snippet("nothing here", "needle").is_none());
    }

    #[test]
    fn snippet_keeps_short_text_whole() {
        assert_eq!(snippet("the login page", "login").unwrap(), "the login page");
    }

    #[test]
    fn finds_bot_chat_messages() {
        let dir = std::env::temp_dir().join(format!("whale-sessions-{}", std::process::id()));
        let home = dir.join("bots").join("alpha");
        write(
            &home.join("chats.json"),
            r#"{"active_chat_id":"c1","chats":[{"id":"c1","title":"Home chat","messages":[
              {"id":"m1","role":"user","text":"please fix the login flow","at":5},
              {"id":"m2","role":"assistant","text":"done, login fixed","at":9}]}]}"#,
        );
        let bots = vec![Bot {
            id: "b1".to_string(),
            name: "Alpha".to_string(),
            folder: "alpha".to_string(),
            agent: "claude".to_string(),
            enabled: true,
            avatar: String::new(),
            outfit: String::new(),
            project: String::new(),
            home: home.to_string_lossy().to_string(),
            created_at: 0,
            updated_at: 0,
        }];
        let mut out = Vec::new();
        search_bots(&bots, "login", &mut out);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0].owner_name, "Alpha");
        assert_eq!(out[0].chat_title, "Home chat");
        assert_eq!(out[1].role, "assistant");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn ignores_bots_without_chats_file() {
        let bots = vec![Bot {
            id: "b1".to_string(),
            name: "Alpha".to_string(),
            folder: "alpha".to_string(),
            agent: "claude".to_string(),
            enabled: true,
            avatar: String::new(),
            outfit: String::new(),
            project: String::new(),
            home: std::env::temp_dir().join("whale-missing-home").to_string_lossy().to_string(),
            created_at: 0,
            updated_at: 0,
        }];
        let mut out = Vec::new();
        search_bots(&bots, "login", &mut out);
        assert!(out.is_empty());
        let _ = ChatMessage {
            id: String::new(),
            role: String::new(),
            text: String::new(),
            at: 0,
        };
    }
}
