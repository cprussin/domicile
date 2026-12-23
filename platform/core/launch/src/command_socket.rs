//! Sends a [`crate::command`] request to the engine's command socket.
//!
//! The supervisor picks the socket path (`--domicile-command-socket`, see
//! [`crate::spawn`]) and the engine binds it. Separate from
//! [`crate::control_socket`] because a dead engine needs different errors from
//! a missing desktop, and because only this protocol crosses a release
//! boundary.

use std::io::{BufRead as _, BufReader, Write as _};
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::time::Duration;

use crate::author_lines::AuthorLines;
use crate::command::{
    browser_profiles_line, browser_windows_line, clear_browsing_data_line, clear_site_data_line,
    config_extensions_line, configure_extension_line, debug_pipe_line, delete_history_line,
    devtools_line, disable_while_typing_line, engine_flags_line, extensions_line,
    hide_trial_card_line, history_line, import_visits_line, load_shell_line, load_unpacked_line,
    media_devices_line, open_app_line, open_devtools_line, open_url_line, pin_browser_site_line,
    private_areas_line, remove_imported_visits_line, reply, reset_engine_flags_line, run_app_line,
    set_engine_flag_line, set_extension_enabled_line, set_log_levels_line, set_media_device_line,
    set_site_permission_line, set_site_privacy_line, show_trial_card_line, site_data_line,
    site_permissions_line, site_privacy_line, uninstall_extension_line, visits_line,
    BrowserWindowLayout, PrivateArea, Reply, TrialCard, TrialCardPick, NO_SHELL_WINDOW,
};
use crate::shell_path::Shell;
use domicile_control::{
    browser_profiles::BrowserProfileList,
    engine_flags::{EngineFlags, FlagChoice},
    extensions::{ExtensionSettings, InstalledExtension},
    history::{BrowsingData, HistoryItem, HistoryQuery, ImportedVisit},
    media_devices::{MediaDevices, MediaKind},
    site_data::SiteData,
    site_permissions::{SitePermission, SiteSettings},
    site_privacy::{SitePrivacy, SitePrivacyChange},
    AppReuse, TrialAsk,
};

/// Why the engine did not carry out a command.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum CommandError {
    #[error(
        "the engine of this desktop is not answering at {path}. That is a \
         desktop whose engine has died — the supervisor is about to replace \
         it, and this command arrived in the second between the two — or one \
         whose engine has not finished starting."
    )]
    NoEngine { path: String },

    #[error(
        "the engine took the command and did not answer. It is running and it \
         is not serving its command socket at {path}, so whether it carried \
         the command out is not something this can say."
    )]
    NoAnswer { path: String },

    #[error(
        "the engine at {path} answered something that is not a reply: {said}. \
         An engine from a release that predates this command answers like \
         this; platform/core/engine/engine-release.nix is which one this \
         desktop runs."
    )]
    Unreadable { path: String, said: String },

    #[error("the engine refused: {why}")]
    Refused { why: String },

    #[error(
        "the engine refused: {NO_SHELL_WINDOW}. An engine that is starting \
         has none until its first page commits."
    )]
    NoShellWindow,

    #[error("could not reach the engine at {path}: {kind:?}")]
    Failed {
        path: String,
        kind: std::io::ErrorKind,
    },
}

impl CommandError {
    /// Whether the engine may take the same command once it has started: it
    /// may not have bound its command socket yet, may have no shell window
    /// until its first page commits, or may be being replaced after a crash.
    pub fn engine_is_starting(&self) -> bool {
        matches!(self, Self::NoEngine { .. } | Self::NoShellWindow)
    }
}

/// Tells the engine at `socket` to serve `shell`. A refusal names the lines its
/// author wrote.
pub fn load_shell(socket: &Path, shell: &Shell, patience: Duration) -> Result<(), CommandError> {
    carry_out(socket, &load_shell_line(shell), Reply::Loaded, patience).map_err(|why| match why {
        CommandError::Refused { why } => CommandError::Refused {
            why: AuthorLines::default().named(&why, &shell.root),
        },
        why => why,
    })
}

/// Shows the user `card` over the shell they are trying, and waits for them to
/// pick something or for it to go, however long they take.
pub fn show_trial_card(socket: &Path, card: &TrialCard) -> Result<CardPick, CommandError> {
    let (said, _) = exchange(socket, &show_trial_card_line(card), None)?;
    match understood(socket, &said)? {
        Reply::TrialCard { picked, change } => match (picked, change) {
            (TrialCardPick::Keep, None) => Ok(CardPick::Keep),
            (TrialCardPick::Back, None) => Ok(CardPick::Back),
            (TrialCardPick::Hidden, None) => Ok(CardPick::Hidden),
            (TrialCardPick::Undo, None) => Ok(CardPick::Asks(TrialAsk::Undo)),
            (TrialCardPick::Stop, None) => Ok(CardPick::Asks(TrialAsk::Stop)),
            (TrialCardPick::Change, Some(text)) => Ok(CardPick::Asks(TrialAsk::Change { text })),
            (picked, change) => Err(unexpected(socket, &Reply::TrialCard { picked, change })),
        },
        other => Err(unexpected(socket, &other)),
    }
}

/// How the card over a tried shell ended, or what the user asked on it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CardPick {
    Keep,
    Back,
    /// The card stays up, and takes nothing until it is shown or hidden again.
    Asks(TrialAsk),
    Hidden,
}

/// Takes down any card older than `revision`.
pub fn hide_trial_card(
    socket: &Path,
    revision: u32,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &hide_trial_card_line(revision),
        Reply::Set,
        patience,
    )
}

/// Tells the engine at `socket` to open `url` in the shell, for agent session
/// `agent`'s seat if given. Returns the window it opened, which an engine that
/// predates agents' browser windows doesn't name.
pub fn open_url(
    socket: &Path,
    url: &str,
    profile: Option<&str>,
    agent: Option<u32>,
    patience: Duration,
) -> Result<Option<String>, CommandError> {
    match answered(socket, &open_url_line(url, profile, agent), patience)? {
        Reply::Opened { window } => Ok(window),
        other => Err(unexpected(socket, &other)),
    }
}

/// Asks the engine at `socket` for every browser window's focus and size.
pub fn browser_windows(
    socket: &Path,
    patience: Duration,
) -> Result<Vec<BrowserWindowLayout>, CommandError> {
    match answered(socket, &browser_windows_line(), patience)? {
        Reply::BrowserWindows { windows } => Ok(windows),
        other => Err(unexpected(socket, &other)),
    }
}

/// Asks the engine at `socket` where private pages are drawn.
pub fn private_areas(socket: &Path, patience: Duration) -> Result<Vec<PrivateArea>, CommandError> {
    match answered(socket, &private_areas_line(), patience)? {
        Reply::PrivateAreas { areas } => Ok(areas),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to run the app module `module` under `root`
/// in an app window, at `#<fragment>` when there is one.
pub fn run_app(
    socket: &Path,
    root: &Path,
    module: &Path,
    fragment: Option<&str>,
    patience: Duration,
) -> Result<(), CommandError> {
    match answered(socket, &run_app_line(root, module, fragment), patience)? {
        Reply::Opened { .. } => Ok(()),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to open `url` in an app window, as app `id`'s
/// when there is one, reusing its open window as `reuse` says, and a new one
/// in browser profile `profile` or with none its site's.
pub fn open_app(
    socket: &Path,
    url: &str,
    id: Option<&str>,
    reuse: AppReuse,
    profile: Option<&str>,
    patience: Duration,
) -> Result<(), CommandError> {
    match answered(socket, &open_app_line(url, id, reuse, profile), patience)? {
        Reply::Opened { .. } => Ok(()),
        other => Err(unexpected(socket, &other)),
    }
}

/// Asks the engine at `socket` for every permission's default and every
/// site's own setting.
pub fn site_permissions(socket: &Path, patience: Duration) -> Result<SiteSettings, CommandError> {
    match answered(socket, &site_permissions_line(), patience)? {
        Reply::SitePermissions(settings) => Ok(settings),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to store `site`'s setting.
pub fn set_site_permission(
    socket: &Path,
    site: &SitePermission,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &set_site_permission_line(site),
        Reply::Set,
        patience,
    )
}

/// Asks the engine at `socket` for every browser profile's sites with their
/// own ad blocking. The engine answers once each profile has loaded.
pub fn site_privacy(socket: &Path, patience: Duration) -> Result<Vec<SitePrivacy>, CommandError> {
    match answered(socket, &site_privacy_line(), patience)? {
        Reply::SitePrivacy { sites } => Ok(sites),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to set a site's ad blocking in a browser
/// profile, or go back to the profile's.
pub fn set_site_privacy(
    socket: &Path,
    change: &SitePrivacyChange,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(socket, &set_site_privacy_line(change), Reply::Set, patience)
}

/// Tells the engine at `socket` to load the unpacked extension in
/// `directory`, and returns its id.
pub fn load_unpacked(
    socket: &Path,
    directory: &Path,
    patience: Duration,
) -> Result<String, CommandError> {
    match answered(socket, &load_unpacked_line(directory), patience)? {
        Reply::LoadedUnpacked { id } => Ok(id),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to uninstall extension `id`.
pub fn uninstall_extension(
    socket: &Path,
    id: &str,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &uninstall_extension_line(id),
        Reply::Uninstalled,
        patience,
    )
}

/// Asks the engine at `socket` for the ids of the extensions the desk's config
/// installed.
pub fn config_extensions(socket: &Path, patience: Duration) -> Result<Vec<String>, CommandError> {
    match answered(socket, &config_extensions_line(), patience)? {
        Reply::ConfigExtensions { ids } => Ok(ids),
        other => Err(unexpected(socket, &other)),
    }
}

/// Asks the engine at `socket` for its cameras and microphones, most preferred
/// first.
pub fn media_devices(socket: &Path, patience: Duration) -> Result<MediaDevices, CommandError> {
    match answered(socket, &media_devices_line(), patience)? {
        Reply::MediaDevices(devices) => Ok(devices),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to give device `id` to sites that ask for a
/// `kind` without naming one.
pub fn set_media_device(
    socket: &Path,
    kind: MediaKind,
    id: &str,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &set_media_device_line(kind, id),
        Reply::Set,
        patience,
    )
}

/// Asks the engine at `socket` for every extension installed in its profile.
pub fn extensions(
    socket: &Path,
    patience: Duration,
) -> Result<Vec<InstalledExtension>, CommandError> {
    match answered(socket, &extensions_line(), patience)? {
        Reply::Extensions { extensions } => Ok(extensions),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to enable or disable extension `id`, in
/// browser profile `profile` or the shell's own.
pub fn set_extension_enabled(
    socket: &Path,
    id: &str,
    enabled: bool,
    profile: Option<&str>,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &set_extension_enabled_line(id, enabled, profile),
        Reply::Set,
        patience,
    )
}

/// Asks the engine at `socket` for the desk's browser profiles.
pub fn browser_profiles(
    socket: &Path,
    patience: Duration,
) -> Result<BrowserProfileList, CommandError> {
    match answered(socket, &browser_profiles_line(), patience)? {
        Reply::BrowserProfiles(list) => Ok(list),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to open `site` in browser profile `profile`
/// from now on.
pub fn pin_browser_site(
    socket: &Path,
    site: &str,
    profile: &str,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &pin_browser_site_line(site, profile),
        Reply::Set,
        patience,
    )
}

/// Tells the engine at `socket` to change each of `settings` that is set on
/// extension `id`.
pub fn configure_extension(
    socket: &Path,
    id: &str,
    settings: &ExtensionSettings,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &configure_extension_line(id, settings),
        Reply::Set,
        patience,
    )
}

/// Asks the engine at `socket` for the history rows `query` finds.
pub fn history(
    socket: &Path,
    query: &HistoryQuery,
    patience: Duration,
) -> Result<Vec<HistoryItem>, CommandError> {
    match answered(socket, &history_line(query), patience)? {
        Reply::History { items } => Ok(items),
        other => Err(unexpected(socket, &other)),
    }
}

/// Asks the engine at `socket` when `url` was visited.
pub fn visits(socket: &Path, url: &str, patience: Duration) -> Result<Vec<f64>, CommandError> {
    match answered(socket, &visits_line(url), patience)? {
        Reply::Visits { times } => Ok(times),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to delete the visits made at `visits`.
pub fn delete_history(
    socket: &Path,
    visits: &[f64],
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &delete_history_line(visits),
        Reply::Deleted,
        patience,
    )
}

/// Tells the engine at `socket` to add `visits`, and gives how many it did
/// not have.
pub fn import_visits(
    socket: &Path,
    visits: &[ImportedVisit],
    patience: Duration,
) -> Result<u32, CommandError> {
    match answered(socket, &import_visits_line(visits), patience)? {
        Reply::ImportedVisits { added } => Ok(added),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to delete every visit [`import_visits`]
/// added.
pub fn remove_imported_visits(socket: &Path, patience: Duration) -> Result<(), CommandError> {
    carry_out(
        socket,
        &remove_imported_visits_line(),
        Reply::Deleted,
        patience,
    )
}

/// Tells the engine at `socket` to clear `data`.
pub fn clear_browsing_data(
    socket: &Path,
    data: &BrowsingData,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &clear_browsing_data_line(data),
        Reply::Cleared,
        patience,
    )
}

/// Asks the engine at `socket` for every host that stores data.
pub fn site_data(socket: &Path, patience: Duration) -> Result<Vec<SiteData>, CommandError> {
    match answered(socket, &site_data_line(), patience)? {
        Reply::SiteData { sites } => Ok(sites),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to clear everything `host` stores.
pub fn clear_site_data(socket: &Path, host: &str, patience: Duration) -> Result<(), CommandError> {
    carry_out(
        socket,
        &clear_site_data_line(host),
        Reply::Cleared,
        patience,
    )
}

/// Asks the engine at `socket` for every one of Chromium's flags.
pub fn engine_flags(socket: &Path, patience: Duration) -> Result<EngineFlags, CommandError> {
    match answered(socket, &engine_flags_line(), patience)? {
        Reply::EngineFlags(flags) => Ok(flags),
        other => Err(unexpected(socket, &other)),
    }
}

/// Tells the engine at `socket` to set one of Chromium's flags.
pub fn set_engine_flag(
    socket: &Path,
    choice: &FlagChoice,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(socket, &set_engine_flag_line(choice), Reply::Set, patience)
}

/// Tells the engine at `socket` to set every flag to its default.
pub fn reset_engine_flags(socket: &Path, patience: Duration) -> Result<(), CommandError> {
    carry_out(socket, &reset_engine_flags_line(), Reply::Set, patience)
}

/// Tells the engine at `socket` to log at Chromium's minimum severity
/// `min_level` and VLOG at `vmodule` in every process.
pub fn set_log_levels(
    socket: &Path,
    min_level: i32,
    vmodule: &str,
    patience: Duration,
) -> Result<(), CommandError> {
    carry_out(
        socket,
        &set_log_levels_line(min_level, vmodule),
        Reply::Set,
        patience,
    )
}

/// Tells the engine at `socket` whether the touchpads rest while a keyboard
/// types, or with no `enabled` only asks, and returns whether they do.
pub fn disable_while_typing(
    socket: &Path,
    enabled: Option<bool>,
    patience: Duration,
) -> Result<bool, CommandError> {
    match answered(socket, &disable_while_typing_line(enabled), patience)? {
        Reply::DisableWhileTyping { enabled } => Ok(enabled),
        other => Err(unexpected(socket, &other)),
    }
}

/// Sends DevTools Protocol `method` with `params` to browser window `window`
/// of the engine at `socket`, by its id there, for agent session `agent` when
/// given, keeping the page on the origin `site` when given, and returns the
/// method's result. `only_shared` is as [`devtools_line`] has it.
#[allow(clippy::too_many_arguments)] // Each is a separate part of the command.
pub fn devtools(
    socket: &Path,
    window: &str,
    agent: Option<u32>,
    site: Option<&str>,
    only_shared: bool,
    method: &str,
    params: &serde_json::Value,
    patience: Duration,
) -> Result<serde_json::Value, CommandError> {
    match answered(
        socket,
        &devtools_line(window, agent, site, only_shared, method, params),
        patience,
    )? {
        Reply::DevTools { result } => Ok(result),
        other => Err(unexpected(socket, &other)),
    }
}

/// Opens a DevTools Protocol pipe on the engine at `socket` for agent session
/// `agent`, to the shell's page too with `shell`, and returns it: each line
/// either way is a message. The engine has `patience` to open it, and then as
/// long as it likes.
pub fn debug_pipe(
    socket: &Path,
    agent: u32,
    shell: bool,
    patience: Duration,
) -> Result<BufReader<UnixStream>, CommandError> {
    let (said, stream) = exchange(socket, &debug_pipe_line(agent, shell), Some(patience))?;
    match understood(socket, &said)? {
        Reply::DebugPipe => {
            stream
                .get_ref()
                .set_read_timeout(None)
                .and_then(|()| stream.get_ref().set_write_timeout(None))
                .map_err(|why| unreachable_engine(socket, &why))?;
            Ok(stream)
        }
        other => Err(unexpected(socket, &other)),
    }
}

/// Opens Chrome DevTools in a browser window of its own, for browser window
/// `window` of the engine at `socket`, by its id there, or for the shell's
/// page. Returns the DevTools window's id.
pub fn open_devtools(
    socket: &Path,
    window: &str,
    patience: Duration,
) -> Result<String, CommandError> {
    match answered(socket, &open_devtools_line(window), patience)? {
        Reply::Opened {
            window: Some(window),
        } => Ok(window),
        other => Err(unexpected(socket, &other)),
    }
}

/// Sends one command and succeeds only if the engine replies `done`.
///
/// A reply meant for another command (e.g. `loaded` for `open_url`) is
/// treated as unreadable.
fn carry_out(
    socket: &Path,
    line: &str,
    done: Reply,
    patience: Duration,
) -> Result<(), CommandError> {
    match answered(socket, line, patience)? {
        answered if answered == done => Ok(()),
        other => Err(unexpected(socket, &other)),
    }
}

/// Sends one command and reads the engine's reply, a refusal as an error.
fn answered(socket: &Path, line: &str, patience: Duration) -> Result<Reply, CommandError> {
    let (said, _) = exchange(socket, line, Some(patience))?;
    understood(socket, &said)
}

/// The reply the engine at `socket` `said`, a refusal as an error.
fn understood(socket: &Path, said: &str) -> Result<Reply, CommandError> {
    match reply(said.trim()) {
        Ok(Reply::Refused { why }) if why == NO_SHELL_WINDOW => Err(CommandError::NoShellWindow),
        Ok(Reply::Refused { why }) => Err(CommandError::Refused { why }),
        Ok(answered) => Ok(answered),
        Err(_) => Err(CommandError::Unreadable {
            path: socket.display().to_string(),
            said: said.trim().to_string(),
        }),
    }
}

/// A reply meant for another command.
fn unexpected(socket: &Path, reply: &Reply) -> CommandError {
    CommandError::Unreadable {
        path: socket.display().to_string(),
        said: format!("{reply:?}"),
    }
}

/// Writes one line to the engine and reads one line back, waiting for as long
/// as it takes with no `patience`. Returns that line and the connection,
/// whatever follows it unread.
fn exchange(
    socket: &Path,
    line: &str,
    patience: Option<Duration>,
) -> Result<(String, BufReader<UnixStream>), CommandError> {
    let mut stream = UnixStream::connect(socket).map_err(|why| match why.kind() {
        // A missing socket, or a stale one left by a dead engine.
        std::io::ErrorKind::NotFound | std::io::ErrorKind::ConnectionRefused => {
            CommandError::NoEngine {
                path: socket.display().to_string(),
            }
        }
        kind => CommandError::Failed {
            kind,
            path: socket.display().to_string(),
        },
    })?;
    stream
        .set_read_timeout(patience)
        .map_err(|why| unreachable_engine(socket, &why))?;
    stream
        .set_write_timeout(patience)
        .map_err(|why| unreachable_engine(socket, &why))?;
    stream
        .write_all(line.as_bytes())
        .map_err(|why| unreachable_engine(socket, &why))?;
    let mut said = String::new();
    let mut stream = BufReader::new(stream);
    stream
        .read_line(&mut said)
        .map_err(|why| unreachable_engine(socket, &why))?;
    match said.trim().is_empty() {
        // The engine closed without replying, as it does when it exits.
        true => Err(CommandError::NoAnswer {
            path: socket.display().to_string(),
        }),
        false => Ok((said, stream)),
    }
}

/// Classifies an I/O error talking to the engine.
///
/// As in [`crate::control_socket`], a timeout is `WouldBlock` or `TimedOut`
/// depending on the platform, and a hang-up is `ConnectionReset` or
/// `BrokenPipe` depending on timing. [`exchange`] handles an empty read.
fn unreachable_engine(socket: &Path, why: &std::io::Error) -> CommandError {
    match why.kind() {
        std::io::ErrorKind::WouldBlock
        | std::io::ErrorKind::TimedOut
        | std::io::ErrorKind::BrokenPipe
        | std::io::ErrorKind::ConnectionReset => CommandError::NoAnswer {
            path: socket.display().to_string(),
        },
        kind => CommandError::Failed {
            kind,
            path: socket.display().to_string(),
        },
    }
}
