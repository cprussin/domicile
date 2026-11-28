//! The XDG base directories' homes: where a user's config, data and state
//! go.
//!
//! Per the spec, a relative or empty variable is ignored, since it would
//! resolve against whatever directory a process started in. So is a
//! relative `HOME`.

use std::path::PathBuf;

/// One of the base directories a user writes to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BaseDir {
    /// `XDG_CONFIG_HOME`, else `~/.config`.
    Config,
    /// `XDG_DATA_HOME`, else `~/.local/share`.
    Data,
    /// `XDG_STATE_HOME`, else `~/.local/state`.
    State,
}

impl BaseDir {
    /// The variable that sets it.
    pub fn variable(self) -> &'static str {
        match self {
            BaseDir::Config => "XDG_CONFIG_HOME",
            BaseDir::Data => "XDG_DATA_HOME",
            BaseDir::State => "XDG_STATE_HOME",
        }
    }

    /// Where it is under `HOME` when its variable is unset.
    pub fn under_home(self) -> &'static str {
        match self {
            BaseDir::Config => ".config",
            BaseDir::Data => ".local/share",
            BaseDir::State => ".local/state",
        }
    }
}

/// The home of `dir`, from the environment `env` gives.
///
/// `None` when neither its variable nor `HOME` is an absolute path. Nothing
/// invents a place to keep a user's files.
pub fn home(dir: BaseDir, env: &dyn Fn(&str) -> Option<String>) -> Option<PathBuf> {
    let absolute = |value: String| {
        let path = PathBuf::from(value);
        path.is_absolute().then_some(path)
    };
    env(dir.variable()).and_then(absolute).or_else(|| {
        env("HOME")
            .and_then(absolute)
            .map(|home| home.join(dir.under_home()))
    })
}

/// Domicile's own directory under the state home: where it keeps what is
/// worth keeping but is not configuration, such as the engine's profile and
/// agents' sign-ins. It may not exist yet.
pub fn domicile_state(env: &dyn Fn(&str) -> Option<String>) -> Option<PathBuf> {
    home(BaseDir::State, env).map(|state| state.join("domicile"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |name| {
            pairs
                .iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| value.to_string())
        }
    }

    #[test]
    fn the_variable_wins_over_home() {
        let env = env(&[("XDG_STATE_HOME", "/state"), ("HOME", "/home/u")]);
        assert_eq!(home(BaseDir::State, &env), Some(PathBuf::from("/state")));
    }

    #[test]
    fn each_falls_back_under_home() {
        let env = env(&[("HOME", "/home/u")]);
        assert_eq!(
            home(BaseDir::Config, &env),
            Some(PathBuf::from("/home/u/.config"))
        );
        assert_eq!(
            home(BaseDir::Data, &env),
            Some(PathBuf::from("/home/u/.local/share"))
        );
        assert_eq!(
            home(BaseDir::State, &env),
            Some(PathBuf::from("/home/u/.local/state"))
        );
    }

    #[test]
    fn a_relative_or_empty_variable_is_ignored() {
        for set in ["state", ""] {
            let pairs = [("XDG_STATE_HOME", set), ("HOME", "/home/u")];
            let env = env(&pairs);
            assert_eq!(
                home(BaseDir::State, &env),
                Some(PathBuf::from("/home/u/.local/state"))
            );
        }
    }

    #[test]
    fn a_relative_home_is_no_home() {
        let env = env(&[("HOME", "home/u")]);
        assert_eq!(home(BaseDir::Config, &env), None);
    }

    #[test]
    fn domicile_keeps_its_state_in_its_own_directory() {
        let env = env(&[("HOME", "/home/u")]);
        assert_eq!(
            domicile_state(&env),
            Some(PathBuf::from("/home/u/.local/state/domicile"))
        );
    }
}
