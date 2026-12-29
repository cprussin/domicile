//! The command line of `domicile-confine`.

use std::ffi::OsString;

use crate::{Allowed, Sockets};

pub const USAGE: &str = "usage: domicile-confine [--read <path>]... [--write <path>]... \
     [--internet | --listen] [--installs] -- <program> [<argument>]...";

/// What to run, and what it may reach.
#[derive(Debug, PartialEq, Eq)]
pub struct Asked {
    pub allowed: Allowed,
    pub program: OsString,
    pub arguments: Vec<OsString>,
}

/// Parses `arguments`, without this program's own name.
pub fn parsed(arguments: impl IntoIterator<Item = OsString>) -> Result<Asked, String> {
    let mut arguments = arguments.into_iter();
    let mut allowed = Allowed::default();
    loop {
        let Some(argument) = arguments.next() else {
            return Err(USAGE.to_string());
        };
        match argument.to_str() {
            Some("--read") => allowed.read.push(arguments.next().ok_or(USAGE)?.into()),
            Some("--write") => allowed.write.push(arguments.next().ok_or(USAGE)?.into()),
            Some("--internet") if allowed.sockets == Sockets::None => {
                allowed.sockets = Sockets::Internet;
            }
            Some("--listen") if allowed.sockets == Sockets::None => {
                allowed.sockets = Sockets::Listening;
            }
            Some("--installs") => allowed.installs = true,
            Some("--") => {
                return Ok(Asked {
                    allowed,
                    program: arguments.next().ok_or(USAGE)?,
                    arguments: arguments.collect(),
                });
            }
            _ => return Err(format!("no option {}\n{USAGE}", argument.display())),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asked(line: &str) -> Result<Asked, String> {
        parsed(line.split_whitespace().map(OsString::from))
    }

    #[test]
    fn options_say_what_is_allowed_up_to_the_program() {
        assert_eq!(
            asked("--read /a --write /b --read /c --internet --installs -- run --read"),
            Ok(Asked {
                allowed: Allowed {
                    read: vec!["/a".into(), "/c".into()],
                    write: vec!["/b".into()],
                    sockets: Sockets::Internet,
                    installs: true,
                },
                program: "run".into(),
                arguments: vec!["--read".into()],
            })
        );
    }

    #[test]
    fn a_line_that_does_not_parse_runs_nothing() {
        for line in [
            "",
            "--read",
            "--read /a",
            "--",
            "--raed /a -- run",
            "run",
            "--internet --listen -- run",
        ] {
            assert!(asked(line).is_err(), "{line:?} parsed");
        }
    }
}
