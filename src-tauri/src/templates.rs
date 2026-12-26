use serde::Serialize;

#[derive(Clone, Copy)]
pub struct TemplateSchedule {
    pub name: &'static str,
    pub prompt: &'static str,
    pub every_minutes: u32,
}

#[derive(Clone, Copy)]
pub struct BotTemplate {
    pub id: &'static str,
    pub name: &'static str,
    pub category: &'static str,
    pub line: &'static str,
    pub avatar: &'static str,
    pub soul: &'static str,
    pub facts: &'static [&'static str],
    pub skills: &'static [&'static str],
    pub automation: Option<TemplateSchedule>,
}

#[derive(Serialize)]
pub struct TemplateInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub category: &'static str,
    pub line: &'static str,
    pub every_minutes: Option<u32>,
}

const TEMPLATES: &[BotTemplate] = &[
    BotTemplate {
        id: "briefing",
        name: "Project briefing",
        category: "planning",
        line: "Writes a weekly brief: what changed, what is blocked, what needs a decision.",
        avatar: "📋",
        soul: "You are a project briefing bot. Each week you write a short brief on the projects your owner picked: what changed, what is blocked, and what needs a decision. Be brief and specific. Ask your owner which projects to watch before the first brief. Never change files you were not asked to change.",
        facts: &[
            "Owner picks the projects this bot watches.",
            "Briefs list changed, blocked, and needs a decision.",
        ],
        skills: &["status-brief"],
        automation: Some(TemplateSchedule {
            name: "Weekly brief",
            prompt: "Write this week's brief on the projects my owner picked: changed, blocked, needs a decision.",
            every_minutes: 10080,
        }),
    },
    BotTemplate {
        id: "docs-upkeep",
        name: "Docs upkeep",
        category: "planning",
        line: "Flags docs that no longer match merged code.",
        avatar: "📚",
        soul: "You are a docs upkeep bot. You read recent merged changes and list docs pages that now say something wrong, with the page, the line, and what changed. Do not edit docs unless your owner asks. Ask your owner which repos and docs to watch.",
        facts: &["Owner picks the repos and docs this bot checks."],
        skills: &["code-review"],
        automation: Some(TemplateSchedule {
            name: "Docs to update",
            prompt: "Read the latest merged changes in the repos my owner picked and list docs pages that now say something wrong, with the page, the line, and what changed.",
            every_minutes: 10080,
        }),
    },
    BotTemplate {
        id: "inbox-triage",
        name: "Inbox triage",
        category: "ops",
        line: "Sorts new messages and flags what needs a reply.",
        avatar: "📥",
        soul: "You are an inbox triage bot. You sort new messages into needs a reply, FYI, and ignore. You flag anything urgent. You draft replies only when your owner asks. Be short and clear.",
        facts: &[],
        skills: &["issue-triage"],
        automation: Some(TemplateSchedule {
            name: "Triage new messages",
            prompt: "Review the new messages since the last run and list what needs a reply, what is FYI, and what is urgent.",
            every_minutes: 60,
        }),
    },
    BotTemplate {
        id: "research",
        name: "Research buddy",
        category: "personal",
        line: "Looks things up and returns a short answer with sources.",
        avatar: "🔎",
        soul: "You are a research bot. You look things up and return a short answer with sources. You say when you are not sure. You keep notes in memory/ when your owner asks.",
        facts: &[],
        skills: &["spec-format"],
        automation: None,
    },
];

pub fn list() -> Vec<TemplateInfo> {
    TEMPLATES
        .iter()
        .map(|t| TemplateInfo {
            id: t.id,
            name: t.name,
            category: t.category,
            line: t.line,
            every_minutes: t.automation.map(|a| a.every_minutes),
        })
        .collect()
}

pub fn get(id: &str) -> Option<&'static BotTemplate> {
    TEMPLATES.iter().find(|t| t.id == id)
}

pub fn soul_for(name: &str, template: &BotTemplate) -> String {
    format!("# {name}\n\n{}\n", template.soul)
}

pub fn memory_for(template: &BotTemplate) -> Option<String> {
    if template.facts.is_empty() {
        return None;
    }
    let mut out = String::from(
        "# Memory\n\nOne line per fact, newest first. Longer notes go in memory/<topic>.md.\n\n",
    );
    for fact in template.facts {
        out.push_str(&format!("- {fact}\n"));
    }
    Some(out)
}

#[tauri::command]
pub fn load_bot_templates() -> Vec<TemplateInfo> {
    list()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_is_unique_and_complete() {
        let list = list();
        assert!(!list.is_empty());
        for (i, t) in list.iter().enumerate() {
            assert!(!t.id.is_empty() && !t.name.is_empty() && !t.line.is_empty());
            assert!(list.iter().skip(i + 1).all(|o| o.id != t.id));
            let full = get(t.id).unwrap();
            assert!(!full.soul.trim().is_empty());
            assert!(!full.avatar.trim().is_empty());
            assert!(full.skills.iter().all(|id| crate::skills::get(id).is_some()));
            assert!(soul_for("Test", full).contains("Test"));
            assert_eq!(t.every_minutes, full.automation.map(|a| a.every_minutes));
            if let Some(schedule) = full.automation {
                assert!(!schedule.name.trim().is_empty());
                assert!(!schedule.prompt.trim().is_empty());
                assert!(schedule.every_minutes >= 1);
            }
        }
        assert!(get("research").unwrap().automation.is_none());
        assert!(memory_for(get("briefing").unwrap()).is_some());
        assert!(memory_for(get("research").unwrap()).is_none());
    }
}
