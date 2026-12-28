//! What `domicile update-shell` prints: a shell's update for the user to look
//! over, and the updates there are.
//!
//! The shell builder finds and makes an update, and escapes the names and
//! versions in it, which a package chooses.

use std::path::PathBuf;

use domicile_protocol::ShellPublisher;
use serde::Deserialize;

use crate::paint::{Paint, Style};

/// An update to a shell, which waits for the user's answer.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Update {
    /// The file that has every change, as a unified diff.
    pub changes: PathBuf,
    pub files: FileCounts,
    pub from: String,
    pub name: String,
    pub packages: Vec<PackageChange>,
    /// When the version was published, as `December 12, 10 days ago`. Only a
    /// registry says.
    pub published: Option<String>,
    /// `None` for a shell from an address, such as GitHub.
    pub publisher: Option<PublisherChange>,
    /// The shell as the user names it.
    pub spec: String,
    pub to: String,
    /// Changed files that nobody can read, as `<package>/<file>`.
    pub unreadable: Vec<String>,
    pub waiting: Option<Waiting>,
}

/// How who published an update compares with the version there is. Each project
/// is an address, as `https://github.com/owner/project`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "change", rename_all = "lowercase")]
pub enum PublisherChange {
    /// `to` published it. Who published the last one isn't known.
    Found { to: String },
    /// Nobody can tell who published it, though `from` did the last one.
    Lost { from: String },
    /// `to` published it, and another project, `from`, the last one.
    Other { from: String, to: String },
    /// `to` published both.
    Same { to: String },
    /// Nobody can tell who published either.
    Unknown,
}

/// What changed in the shell's own files, and in its packages'.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct FileCounts {
    pub packages: Count,
    pub shell: Count,
}

/// Files changed, and the lines added and removed in them.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
pub struct Count {
    pub added: u64,
    pub changed: u64,
    pub removed: u64,
}

/// A package at other versions than before. None at all means it is absent.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct PackageChange {
    pub from: Vec<String>,
    pub name: String,
    pub to: Vec<String>,
}

/// The latest version, which `min_release_age` holds back, and its age, as
/// `a day old`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Waiting {
    pub age: String,
    pub version: String,
}

/// A shell that has nothing to update to.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Current {
    pub spec: String,
    pub version: String,
    pub waiting: Option<Waiting>,
}

/// A shell that ran for the first time.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Installed {
    pub name: String,
    /// The day the version was published, as `December 2`.
    pub published: Option<String>,
    /// `None` for a shell from an address, such as GitHub.
    pub publisher: Option<ShellPublisher>,
    pub version: String,
}

/// A shell's version, and the one it can update to or why that is unknown.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Listed {
    pub from: String,
    pub spec: String,
    pub to: Option<String>,
    pub why: Option<String>,
}

/// How the user answers an update.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Answer {
    Switch,
    Keep,
    /// Show the changes, then ask again.
    Show,
}

/// How many files nobody can read are named, before the rest are counted.
const UNREADABLE_NAMED: usize = 5;

/// The scope of the shells that ship with Domicile.
const OURS: &str = "@domicile-desktop/";

/// Refuses a shell that is no package, saying how it updates.
pub fn updatable(shell: &str) -> Result<(), String> {
    if shell.starts_with(OURS) {
        Err(format!(
            "{shell} comes with Domicile, and updates with Domicile."
        ))
    } else if shell.starts_with(['.', '/', '~']) {
        Err(format!(
            "{shell} is a file, which runs as it is on disk. update-shell takes \
             a shell from npm or GitHub."
        ))
    } else {
        Ok(())
    }
}

/// `update` with what it changes. `wait` is the user's `min_release_age`.
pub fn review(paint: Paint, update: &Update, wait: Option<u32>) -> String {
    let head = std::iter::once(format!(
        "{}  {} → {}",
        paint.style(Style::Bold, &update.spec),
        update.from,
        paint.style(Style::Bold, &update.to)
    ))
    .chain(
        update
            .published
            .as_ref()
            .map(|day| paint.style(Style::Dim, &format!("Published {day}"))),
    )
    .chain(publisher_line(paint, update))
    .chain(held_back(paint, update.waiting.as_ref(), wait));
    let packages = update
        .packages
        .iter()
        .map(|package| package_line(paint, package));
    let files = count_lines(paint, update).into_iter().chain(
        unreadable_lines(update)
            .into_iter()
            .map(|line| format!("  {}", paint.style(Style::Warn, &line))),
    );
    [
        head.collect(),
        doubt(paint, update),
        section(paint, "Packages inside", packages.collect()),
        section(paint, "Files", files.collect()),
    ]
    .into_iter()
    .filter(|lines: &Vec<String>| !lines.is_empty())
    .map(|lines| format!("{}\n", lines.join("\n")))
    .collect::<Vec<_>>()
    .join("\n")
}

/// `shell`, which has nothing to update to.
pub fn current(paint: Paint, shell: &Current, wait: Option<u32>) -> String {
    let said = std::iter::once(format!(
        "{}  {} is up to date.",
        paint.style(Style::Bold, &shell.spec),
        shell.version
    ))
    .chain(held_back(paint, shell.waiting.as_ref(), wait));
    said.map(|line| format!("{line}\n")).collect()
}

/// Asks whether to switch to `update`.
pub fn question(paint: Paint, update: &Update) -> String {
    let Update { from, name, to, .. } = update;
    match is_doubtful(update) {
        true => format!(
            "To switch anyway, type {name}. {} ",
            paint.style(
                Style::Dim,
                &format!("[Enter keeps {from}, d shows the changes]")
            )
        ),
        false => format!(
            "Switch to {to}? {} ",
            paint.style(Style::Dim, "[y/N, d shows the changes]")
        ),
    }
}

/// What the user typed to [`question`]. The end of the input is empty.
pub fn answer(update: &Update, typed: &str) -> Answer {
    let typed = typed.trim();
    let agrees = match is_doubtful(update) {
        // A habit of answering `y` isn't enough.
        true => typed == update.name,
        false => matches!(typed.to_lowercase().as_str(), "y" | "yes"),
    };
    match (agrees, typed) {
        (true, _) => Answer::Switch,
        (false, "d" | "D") => Answer::Show,
        (false, _) => Answer::Keep,
    }
}

/// The user switched, which the running desktop has not.
pub fn switched(paint: Paint, update: &Update) -> String {
    format!(
        "{} {} starts the next time you log in.\nTo use it now: {}\n",
        update.name,
        update.to,
        paint.style(
            Style::Command,
            &format!("domicile load-shell {}", update.spec)
        )
    )
}

/// A shell's first run, after which its version stays.
pub fn installed(paint: Paint, shell: &Installed) -> String {
    let published = shell
        .published
        .as_ref()
        .map(|day| format!(", published {day}"))
        .unwrap_or_default();
    let publisher = match &shell.publisher {
        Some(ShellPublisher {
            repository: Some(repository),
        }) => format!("It came from {}.\n", place(repository)),
        Some(ShellPublisher { repository: None }) => format!(
            "{}\n",
            paint.style(
                Style::Warn,
                "Nobody can tell who published it. Use it only if you trust where you heard of it."
            )
        ),
        None => String::new(),
    };
    format!(
        "Installed {} {version}{published}.\n{publisher}Domicile will keep using {version} until you run {}.\n",
        shell.name,
        paint.style(Style::Command, "domicile update-shell"),
        version = shell.version,
    )
}

/// Every shell with the version it can update to.
pub fn listing(paint: Paint, shells: &[Listed]) -> String {
    let width = shells
        .iter()
        .map(|shell| shell.spec.chars().count())
        .max()
        .unwrap_or_default();
    let rows: String = shells
        .iter()
        .map(|shell| {
            let padding = " ".repeat(width - shell.spec.chars().count());
            format!(
                "{}{padding}  {}\n",
                paint.style(Style::Bold, &shell.spec),
                standing(paint, shell)
            )
        })
        .collect();
    // One that ran at the newer version already has a row of its own.
    let ran = |shell: &Listed| {
        newer_by_version(shell).is_some_and(|newer| shells.iter().any(|other| other.spec == newer))
    };
    let first = shells
        .iter()
        .find(|shell| shell.to.is_some() && !ran(shell));
    match (shells, first) {
        ([], _) => "No shell to update. Shells from npm and GitHub are listed here once \
                    you've used them.\n"
            .to_string(),
        (_, None) => rows,
        (_, Some(shell)) => {
            let (why, command) = how_to_update(shell);
            format!("{rows}\n{why}: {}\n", paint.style(Style::Command, &command))
        }
    }
}

/// What to run for `shell`'s update, and why.
fn how_to_update(shell: &Listed) -> (&'static str, String) {
    match newer_by_version(shell) {
        Some(newer) => ("To try it", format!("domicile try-shell {newer}")),
        None => (
            "To see what changed",
            format!("domicile update-shell {}", shell.spec),
        ),
    }
}

/// What a shell that runs by its version, as from the gallery, is called at
/// the version it can update to. It stays at its own until the user names
/// another.
fn newer_by_version(shell: &Listed) -> Option<String> {
    let name = shell
        .spec
        .strip_suffix(&shell.from)
        .and_then(|named| named.strip_suffix('@'))?;
    Some(format!("{name}@{}", shell.to.as_ref()?))
}

/// A listed shell's version, and what there is to update to.
fn standing(paint: Paint, Listed { from, to, why, .. }: &Listed) -> String {
    match (to, why) {
        (Some(to), _) => format!("{from} → {}", paint.style(Style::Bold, to)),
        (None, None) => format!("{from}   {}", paint.style(Style::Dim, "Up to date")),
        (None, Some(why)) => {
            // Bun ends with what went wrong.
            let last = why.lines().rfind(|line| !line.trim().is_empty());
            let said = format!("Couldn't check: {}", last.unwrap_or_default().trim());
            format!("{from}   {}", paint.style(Style::Warn, &said))
        }
    }
}

/// Whether someone other than the shell's author may have published `update`,
/// so the user types its name to take it.
fn is_doubtful(update: &Update) -> bool {
    match update.publisher {
        Some(PublisherChange::Lost { .. } | PublisherChange::Other { .. }) => true,
        Some(
            PublisherChange::Found { .. } | PublisherChange::Same { .. } | PublisherChange::Unknown,
        )
        | None => false,
    }
}

/// Who published `update`, unless that is in [`doubt`].
fn publisher_line(paint: Paint, update: &Update) -> Option<String> {
    let Update { from, to, .. } = update;
    match update.publisher.as_ref()? {
        PublisherChange::Found { to: project } => Some(paint.style(
            Style::Dim,
            &format!(
                "By {}. Domicile doesn't know who published {from}.",
                place(project)
            ),
        )),
        PublisherChange::Same { to: project } => {
            Some(paint.style(Style::Dim, &format!("By {}, like {from}", place(project))))
        }
        PublisherChange::Unknown => Some(paint.style(
            Style::Warn,
            &format!("Nobody can tell who published {to}, or {from}."),
        )),
        PublisherChange::Lost { .. } | PublisherChange::Other { .. } => None,
    }
}

/// Why `update` may not be from the shell's author, if it may not.
fn doubt(paint: Paint, update: &Update) -> Vec<String> {
    let Update { from, to, .. } = update;
    match &update.publisher {
        Some(PublisherChange::Lost { from: project }) => vec![
            paint.style(Style::Warn, &format!("Nobody can tell who published {to}.")),
            format!("  {from} came from {}.", place(project)),
            "  The author may have published this one by hand, or someone may have".to_string(),
            "  taken over their account. Ask the author before you switch.".to_string(),
        ],
        Some(PublisherChange::Other {
            from: last,
            to: project,
        }) => {
            let width = from.chars().count().max(to.chars().count());
            vec![
                paint.style(Style::Warn, &format!("A different project published {to}.")),
                format!("  {from:<width$}  {}", place(last)),
                format!(
                    "  {to:<width$}  {}",
                    paint.style(Style::Warn, place(project))
                ),
                "  Someone may have taken over the author's account. Ask the author".to_string(),
                "  before you switch.".to_string(),
            ]
        }
        Some(
            PublisherChange::Found { .. } | PublisherChange::Same { .. } | PublisherChange::Unknown,
        )
        | None => vec![],
    }
}

/// A project's address as people read it.
fn place(repository: &str) -> &str {
    repository.strip_prefix("https://").unwrap_or(repository)
}

/// The version that waits, and why.
fn held_back(paint: Paint, waiting: Option<&Waiting>, wait: Option<u32>) -> Option<String> {
    let Waiting { age, version } = waiting?;
    let days = match wait? {
        1 => "1 day".to_string(),
        days => format!("{days} days"),
    };
    Some(paint.style(
        Style::Dim,
        &format!("{version} is {age}. Your min_release_age is {days}."),
    ))
}

/// `lines` under `title`, or nothing without any.
fn section(paint: Paint, title: &str, lines: Vec<String>) -> Vec<String> {
    if lines.is_empty() {
        lines
    } else {
        std::iter::once(paint.style(Style::Heading, title))
            .chain(lines)
            .collect()
    }
}

fn package_line(paint: Paint, PackageChange { from, name, to }: &PackageChange) -> String {
    let (from, to) = (from.join(", "), to.join(", "));
    let (mark, versions) = match (from.is_empty(), to.is_empty()) {
        (true, _) => (paint.style(Style::Good, "+"), to),
        (_, true) => (paint.style(Style::Bad, "-"), from),
        (false, false) => (paint.style(Style::Warn, "~"), format!("{from} → {to}")),
    };
    format!("  {mark} {name} {versions}")
}

/// What changed in the shell's files and in its packages', in columns.
fn count_lines(paint: Paint, Update { files, name, .. }: &Update) -> Vec<String> {
    let rows: Vec<(&str, &Count)> = [
        (name.as_str(), &files.shell),
        ("Its packages", &files.packages),
    ]
    .into_iter()
    .filter(|(_, count)| count.changed > 0)
    .collect();
    let widest = |of: &dyn Fn(&(&str, &Count)) -> usize| rows.iter().map(of).max().unwrap_or(0);
    let labels = widest(&|(label, _)| label.chars().count());
    let counts = widest(&|(_, count)| grouped(count.changed).len());
    rows.iter()
        .map(|(label, count)| {
            format!(
                "  {label:<labels$}  {:>counts$} changed, {} {}",
                grouped(count.changed),
                paint.style(Style::Good, &format!("+{}", grouped(count.added))),
                paint.style(Style::Bad, &format!("−{}", grouped(count.removed)))
            )
        })
        .collect()
}

fn unreadable_lines(
    Update {
        name, unreadable, ..
    }: &Update,
) -> Vec<String> {
    let named = unreadable.iter().take(UNREADABLE_NAMED).map(|file| {
        let own = file
            .strip_prefix(name.as_str())
            .and_then(|rest| rest.strip_prefix('/'));
        let why = match file.rsplit_once('.') {
            Some((_, "js" | "mjs" | "cjs" | "css")) => "is minified",
            _ => "isn't text",
        };
        format!(
            "{} {why}, so its changes can't be read.",
            own.unwrap_or(file)
        )
    });
    let more = match unreadable.len().saturating_sub(UNREADABLE_NAMED) {
        0 => None,
        1 => Some("1 more file can't be read either.".to_string()),
        more => Some(format!("{more} more files can't be read either.")),
    };
    named.chain(more).collect()
}

/// `number` with a comma every three digits, as `2,208`.
fn grouped(number: u64) -> String {
    let digits = number.to_string();
    digits
        .char_indices()
        .map(|(at, digit)| match (digits.len() - at) % 3 {
            0 if at > 0 => format!(",{digit}"),
            _ => digit.to_string(),
        })
        .collect()
}
