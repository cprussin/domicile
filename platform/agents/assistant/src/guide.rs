//! What the model reads to write a desktop: how to go about it, a small one
//! that works, and Domicile's own documents, a section at a time.

/// The small desktop, by file.
pub const EXAMPLE: [(&str, &str); 2] = [
    ("src/index.tsx", include_str!("../guide/index.tsx")),
    ("src/style.css", include_str!("../guide/style.css")),
];

/// The documents, by the name the model asks for, and what each is about.
const DOCUMENTS: [(&str, &str, &str); 7] = [
    (
        "shell",
        "windows, their size, place and focus, keyboard shortcuts",
        include_str!("../../../../docs/WRITING-A-SHELL.md"),
    ),
    (
        "browser",
        "website windows: address, history, closing, dialogs, downloads",
        include_str!("../../../../docs/SHELL-BROWSER-WINDOWS.md"),
    ),
    (
        "system",
        "installed apps, sound, battery, network, media",
        include_str!("../../../../docs/SHELL-SYSTEM-ACCESS.md"),
    ),
    (
        "events",
        "monitors, light and dark, the tray, notifications",
        include_str!("../../../../docs/SHELL-DESKTOP-EVENTS.md"),
    ),
    (
        "lock",
        "being idle, and drawing a lock screen",
        include_str!("../../../../docs/SHELL-IDLE-AND-LOCK.md"),
    ),
    (
        "effects",
        "shaders and bending windows",
        include_str!("../../../../docs/SHELL-SHADER-EFFECTS.md"),
    ),
    (
        "permissions",
        "what each permission lets a desktop do",
        include_str!("../../../../docs/SHELL-PERMISSIONS.md"),
    ),
];

/// How to make a desktop.
pub fn guide() -> String {
    let files: String = EXAMPLE
        .iter()
        .map(|(path, text)| format!("\n`{path}`:\n\n```\n{text}```\n"))
        .collect();
    format!("{}{files}", include_str!("../guide/GUIDE.md"))
}

/// The documents' names, and what each is about.
pub fn documents() -> String {
    DOCUMENTS
        .iter()
        .map(|(name, about, _)| format!("`{name}`: {about}"))
        .collect::<Vec<_>>()
        .join("; ")
}

/// `section` of the document `name`, or its start and the sections it has.
pub fn document(name: &str, section: Option<&str>) -> Result<String, String> {
    let (_, _, text) = DOCUMENTS
        .iter()
        .find(|(document, _, _)| *document == name)
        .ok_or_else(|| format!("There is no document “{name}”. There is {}.", documents()))?;
    let (start, sections) = split(&in_react(text));
    match section {
        Some(section) => sections
            .iter()
            .find(|(title, _)| title.eq_ignore_ascii_case(section))
            .map(|(_, text)| text.clone())
            .ok_or_else(|| {
                format!(
                    "“{name}” has no section “{section}”. It has {}.",
                    titles(&sections)
                )
            }),
        None => Ok(format!("{start}\nIts sections: {}.", titles(&sections))),
    }
}

fn titles(sections: &[(String, String)]) -> String {
    sections
        .iter()
        .map(|(title, _)| format!("“{title}”"))
        .collect::<Vec<_>>()
        .join(", ")
}

/// `text` with its examples in React alone, of those shown in more languages.
fn in_react(text: &str) -> String {
    let mut kept = true;
    text.lines()
        .filter(|line| {
            let line = line.trim();
            if let Some(tab) = line.strip_prefix("<!-- tab: ") {
                kept = tab.starts_with("React");
                false
            } else if line == "<!-- /tabs -->" {
                kept = true;
                false
            } else {
                kept
            }
        })
        .map(|line| format!("{line}\n"))
        .collect()
}

/// What comes before the first section of `text`, and each section with its
/// title.
fn split(text: &str) -> (String, Vec<(String, String)>) {
    let mut start = String::new();
    let mut sections: Vec<(String, String)> = Vec::new();
    let mut in_code = false;
    for line in text.lines() {
        in_code ^= line.trim_start().starts_with("```");
        if let Some(title) = line.strip_prefix("## ").filter(|_| !in_code) {
            sections.push((title.to_string(), String::new()));
        }
        let to = sections.last_mut().map_or(&mut start, |(_, text)| text);
        to.push_str(line);
        to.push('\n');
    }
    (start, sections)
}
