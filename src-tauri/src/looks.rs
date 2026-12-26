use serde::Serialize;

#[derive(Serialize)]
pub struct OutfitInfo {
    pub id: &'static str,
    pub label: &'static str,
    pub badge: &'static str,
}

#[derive(Serialize)]
pub struct BotLooks {
    pub avatars: Vec<&'static str>,
    pub outfits: Vec<OutfitInfo>,
}

const OUTFITS: &[(&str, &str, &str)] = &[
    ("tie", "Tie", "👔"),
    ("detective", "Detective", "🕵️"),
    ("hard-hat", "Hard hat", "👷"),
    ("reviewer", "Reviewer", "👓"),
    ("night-shift", "Night shift", "🌙"),
    ("artist", "Artist", "🎨"),
    ("scientist", "Scientist", "🔬"),
    ("party", "Party", "🎉"),
    ("security", "Security", "🛡️"),
];

const AVATARS: &[&str] = &[
    "🤖", "🦉", "🐳", "🦊", "🐙", "🐝", "🦄", "🐼", "🦁", "🐸", "👾", "🧠",
];

pub fn list() -> BotLooks {
    BotLooks {
        avatars: AVATARS.to_vec(),
        outfits: OUTFITS
            .iter()
            .map(|(id, label, badge)| OutfitInfo { id, label, badge })
            .collect(),
    }
}

pub fn is_known_outfit(id: &str) -> bool {
    id.is_empty() || OUTFITS.iter().any(|(o, _, _)| *o == id)
}

#[tauri::command]
pub fn load_bot_looks() -> BotLooks {
    list()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn looks_catalog_is_unique() {
        let looks = list();
        assert!(!looks.avatars.is_empty());
        assert!(looks.outfits.len() >= 9);
        for (i, o) in looks.outfits.iter().enumerate() {
            assert!(!o.id.is_empty() && !o.label.is_empty() && !o.badge.is_empty());
            assert!(looks.outfits.iter().skip(i + 1).all(|other| other.id != o.id));
            assert!(is_known_outfit(o.id));
        }
        assert!(is_known_outfit(""));
        assert!(!is_known_outfit("unknown"));
    }
}
