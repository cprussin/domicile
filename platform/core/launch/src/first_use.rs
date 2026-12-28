//! Which shells the user is asked about before they run.
//!
//! - One that comes with Domicile is never asked about.
//! - Nor is one that is part of the user's own setup: their config module, a
//!   file their config names, or the module their session hands `domicile` in
//!   `DOMICILE_PAGE`. Whoever writes these already runs programs as the user. A
//!   package their config names is someone else's.
//! - Nor is the one in use, loaded again: a rebuild is the shell they run.
//! - Any other runs only once they agree, and may do only what its package
//!   lists. An update they agreed to an earlier version of is asked about only
//!   for what it newly lists. See `docs/SHELL-PERMISSIONS.md`.

use std::ffi::OsString;

use domicile_host::shell_answers::ShellAnswers;
use domicile_host::shell_questions::unasked;

use crate::shell_path::Shell;

/// How a shell comes to run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Admission {
    /// It runs as it is.
    Runs(Shell),
    /// The user is asked first.
    Asks(Shell),
}

/// How `shell` comes to run, by the `answers` the user gave before. `in_use` is
/// the shell on the desktop, if any.
///
/// One with no list of permissions has an empty one from here on: no list would
/// allow it everything, unasked.
pub fn admission(mut shell: Shell, in_use: Option<&Shell>, answers: &ShellAnswers) -> Admission {
    // The user's own stays theirs when `domicile load-shell` loads it again.
    shell.package.bundled |= in_use
        .is_some_and(|in_use| in_use.package.bundled && in_use.package.spec == shell.package.spec);
    if shell.package.bundled {
        return Admission::Runs(shell);
    }
    shell.package.permissions.get_or_insert_default();
    if answers.is_agreed(&shell.package) && unasked(&shell.package, answers).is_empty() {
        Admission::Runs(shell)
    } else {
        Admission::Asks(shell)
    }
}

/// Whether the shell `typed` on the command line, if any, is the one the config
/// names. The Home Manager module's wrapper types the config's own.
pub fn is_the_configs(typed: Option<&str>, configured: Option<&str>) -> bool {
    match (typed, configured) {
        (None, configured) => configured.is_some(),
        (Some(typed), configured) => Some(typed) == configured,
    }
}

/// Whether the shell builder is asked, with `arguments`, for a package from npm
/// or GitHub. Other flags may come before the one that names it.
pub fn asks_for_a_package(arguments: &[OsString]) -> bool {
    arguments.iter().any(|argument| argument == "--package")
}

/// `shell`, which is part of the user's own setup, trusted as Domicile's are.
pub fn the_users_own(mut shell: Shell) -> Shell {
    shell.package.bundled = true;
    shell
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use domicile_host::shell_answers::Answer;
    use domicile_protocol::{Permission, ShellPackage};

    use super::*;
    use crate::shell_path::ShellFiles;

    fn harbor(permissions: Option<Vec<Permission>>) -> Shell {
        Shell {
            root: PathBuf::from("/packages/harbor/dist"),
            module: PathBuf::from("shell.js"),
            files: ShellFiles::Directory,
            origins: Vec::new(),
            package: ShellPackage {
                permissions,
                ..ShellPackage::unlisted("github:harbor/shell")
            },
        }
    }

    fn agreed_to(spec: &str) -> ShellAnswers {
        let mut answers = ShellAnswers::default();
        // Nowhere to save them, which it says.
        let no = [("screen".to_string(), Answer::Refused)];
        let _ = answers.agree(spec, None, no.into());
        answers
    }

    #[test]
    fn a_shell_is_asked_about_until_the_user_agrees_to_it() {
        let shell = harbor(Some(vec![Permission::Screen]));
        assert_eq!(
            admission(shell.clone(), None, &ShellAnswers::default()),
            Admission::Asks(shell.clone())
        );
        assert_eq!(
            admission(shell.clone(), None, &agreed_to("github:other/shell")),
            Admission::Asks(shell.clone())
        );
        assert_eq!(
            admission(shell.clone(), None, &agreed_to("github:harbor/shell")),
            Admission::Runs(shell)
        );
    }

    #[test]
    fn a_shell_that_lists_nothing_is_allowed_nothing() {
        for (answers, held) in [
            (
                ShellAnswers::default(),
                Admission::Asks(harbor(Some(vec![]))),
            ),
            (
                agreed_to("github:harbor/shell"),
                Admission::Runs(harbor(Some(vec![]))),
            ),
        ] {
            assert_eq!(admission(harbor(None), None, &answers), held);
        }
    }

    #[test]
    fn the_config_names_a_shell_nobody_typed_and_one_typed_the_same() {
        let configured = Some("/home/ada/shell.js");
        assert!(is_the_configs(None, configured));
        assert!(is_the_configs(configured, configured));
        assert!(!is_the_configs(Some("/tmp/other.js"), configured));
        assert!(!is_the_configs(Some("/tmp/other.js"), None));
        assert!(!is_the_configs(None, None));
    }

    #[test]
    fn a_package_is_one_whatever_comes_before_its_name() {
        let asked = |arguments: &[&str]| {
            let arguments: Vec<OsString> = arguments.iter().map(Into::into).collect();
            asks_for_a_package(&arguments)
        };
        assert!(asked(&["--package", "github:harbor/shell"]));
        assert!(asked(&[
            "--pins",
            "/home/ada/.local/state/domicile/pins",
            "--min-release-age",
            "7",
            "--package",
            "github:harbor/shell",
        ]));
        assert!(!asked(&["--entry", "/home/ada/shell.tsx"]));
        assert!(!asked(&[]));
    }

    #[test]
    fn the_users_own_shell_runs_unasked_with_everything_it_does_not_list() {
        let own = the_users_own(harbor(None));
        assert_eq!(own.package.permissions, None);
        assert_eq!(
            admission(own.clone(), None, &ShellAnswers::default()),
            Admission::Runs(own)
        );
    }

    #[test]
    fn a_shell_the_user_agreed_to_is_asked_about_again_for_what_it_newly_lists() {
        let answers = agreed_to("github:harbor/shell");
        let more = harbor(Some(vec![Permission::Sound, Permission::Files]));
        assert_eq!(
            admission(more.clone(), None, &answers),
            Admission::Asks(more)
        );
    }

    #[test]
    fn the_users_own_shell_stays_theirs_when_it_is_loaded_again() {
        let in_use = the_users_own(harbor(None));
        assert_eq!(
            admission(harbor(None), Some(&in_use), &ShellAnswers::default()),
            Admission::Runs(in_use.clone())
        );
        let mut other = harbor(None);
        other.package.spec = "github:other/shell".into();
        assert!(matches!(
            admission(other, Some(&in_use), &ShellAnswers::default()),
            Admission::Asks(_)
        ));
    }
}
