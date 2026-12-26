use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct SkillInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub line: &'static str,
}

pub struct SkillDoc {
    pub info: SkillInfo,
    pub body: &'static str,
}

const SKILLS: &[(&str, &str, &str, &str)] = &[
    (
        "status-brief",
        "Status brief",
        "Write a short brief: changed, blocked, needs a decision.",
        "Structure every brief under three headings:\n\n1. Changed: what moved since the last brief, with links.\n2. Blocked: what cannot move, why, and who can unblock it.\n3. Needs a decision: the smallest set of open choices, each with a recommendation.\n\nKeep it under 15 lines. Name owners and dates. Do not add sections the owner did not ask for.",
    ),
    (
        "issue-triage",
        "Issue triage",
        "Sort issues by age, owner, and duplicates.",
        "When you triage issues:\n\n- List issues with no owner first.\n- Group likely duplicates and name the older issue as the primary.\n- Flag issues with no update for 60 days.\n- Never close or move an issue without the owner's yes.\n\nReturn a short list, one line per issue: id, title, why it is flagged.",
    ),
    (
        "code-review",
        "Code review",
        "Review a change for bugs, risk, and missing tests.",
        "Review a change in this order:\n\n1. Correctness: does it do what it says? Find the failure cases.\n2. Risk: data loss, auth, migrations, concurrency, platform paths.\n3. Tests: which behavior has no check?\n\nQuote the line and say what can go wrong. Do not list style nits. Say clearly when the change looks safe.",
    ),
    (
        "release-readiness",
        "Release readiness",
        "Check a release before it ships.",
        "Before a release, check:\n\n- The version and changelog match the change set.\n- Tests and CI pass on the release branch.\n- Migrations and rollback steps are known.\n- Someone owns the deploy and the first hour after it.\n\nReport as a checklist with pass, fail, or unknown. Unknown is not pass.",
    ),
    (
        "spec-format",
        "Spec format",
        "Draft a one-page spec: problem, decision, scope, open questions.",
        "Draft a spec with these headings:\n\n- Problem: who is hurt, and by what.\n- Decision: the smallest change that fixes it.\n- Scope: what is in and what is out.\n- Open questions: what still needs an answer, with a default.\n\nKeep it under one page. State assumptions instead of hiding them.",
    ),
];

pub fn list() -> Vec<SkillInfo> {
    SKILLS
        .iter()
        .map(|(id, name, line, _)| SkillInfo { id, name, line })
        .collect()
}

pub fn get(id: &str) -> Option<SkillDoc> {
    SKILLS
        .iter()
        .find(|(skill_id, _, _, _)| *skill_id == id)
        .map(|(id, name, line, body)| SkillDoc {
            info: SkillInfo { id, name, line },
            body,
        })
}

pub fn doc_text(skill: &SkillDoc) -> String {
    format!("# {}\n\n{}\n\n{}\n", skill.info.name, skill.info.line, skill.body)
}

#[tauri::command]
pub fn load_bot_skill_catalog() -> Vec<SkillInfo> {
    list()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skill_catalog_is_unique_and_written() {
        let catalog = list();
        assert!(!catalog.is_empty());
        for (i, skill) in catalog.iter().enumerate() {
            assert!(!skill.id.is_empty() && !skill.name.is_empty() && !skill.line.is_empty());
            assert!(catalog.iter().skip(i + 1).all(|other| other.id != skill.id));
            let doc = get(skill.id).unwrap();
            assert!(!doc.body.trim().is_empty());
            let text = doc_text(&doc);
            assert!(text.starts_with(&format!("# {}", skill.name)));
            assert!(text.contains(skill.line));
        }
        assert!(get("missing").is_none());
    }
}
