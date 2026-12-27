//! The host Domicile's apps spawn: `domicile-app-host`.
//!
//! An app spawns this host and the two exchange messages over the host's
//! stdin and stdout, each a 4-byte length and UTF-8 JSON. For Settings, the
//! host asks the running desktop which files to edit
//! ([`Request::SettingsFiles`]) rather than taking a path from the page,
//! refuses a config whose `shell_options` the shell's declaration refuses, and
//! forwards site permissions, site data, extensions, media devices and
//! addresses to open to the engine through the desktop, and lists, stops and
//! forgets agents through the compositor, and
//! reads and signs out agents on the web from the files `domicile mcp`
//! keeps. For History, it forwards history
//! searches, deletions and clearing browsing data, and imports other
//! browsers' history. See `docs/SETTINGS.md` and
//! `docs/HISTORY.md`.
//!
//! Each request is an [`AppRequest`] beside an `id`, which its [`AppReply`]
//! carries; an [`AppEvent`] comes unasked, with none. `wire/app-host.schema.json`
//! is their schema, which the apps' client is generated from
//! (`platform/app-runtimes/client/src/wire-schemas.ts` and `wire-types.ts`).

pub mod assistant;
pub mod folder_chooser;
mod history_import;
mod shell_options;

use std::io::Write as _;
use std::os::unix::fs::OpenOptionsExt as _;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use assistant::{AssistantAccount, AssistantProvider};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use domicile_config::Config;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub use crate::history_import::ImportPlaces;
use crate::history_import::{
    import_history, import_sources, remove_imported_history, ImportSource,
};
use crate::shell_options::problems;
use domicile_config::{is_module, SystemKeyboard, MODULE_EXTENSIONS};
use domicile_control::engine_flags::{EngineFlags, FlagChoice};
use domicile_control::{
    browser_profiles::BrowserProfileList,
    desk_keys::DeskKeys,
    extensions::{ExtensionSettings, InstalledExtension},
    history::{BrowsingData, HistoryItem, HistoryQuery},
    media_devices::{MediaDevices, MediaKind},
    site_data::SiteData,
    site_permissions::{SitePermission, SiteSettings},
    site_privacy::{SitePrivacy, SitePrivacyChange},
    {ExportTo, Request, Response, SettingsFiles, ShellTrial},
};
use domicile_host::made_desktops;
use domicile_mcp::web::WebStatus;
use domicile_mcp::SignedIn;
use domicile_protocol::{
    ConfigKey, ConfigOverride, HostMessage, KnownAgents, KnownShell, LogLevel, LogLevels,
    MonitorInfo, ShellPermissionChange,
};
use domicile_xdg::icon_theme::{installed, Named};

/// Domicile's own shell, as `domicile` runs it.
const MANGANESE: &str = "@domicile-desktop/manganese";
/// Keeps an API key, or forgets the one there is.
pub type SetAssistantKey<'a> = dyn Fn(AssistantProvider, Option<&str>) -> Result<(), String> + 'a;

/// What the host reaches outside itself, injected for tests.
pub struct Host<'a> {
    /// Asks the running desktop over its control socket.
    pub ask: &'a dyn Fn(&Request) -> Result<Response, String>,
    pub read: &'a dyn Fn(&Path) -> std::io::Result<String>,
    /// Reads a file that is not text, such as an extension's icon.
    pub read_bytes: &'a dyn Fn(&Path) -> std::io::Result<Vec<u8>>,
    /// The user's home directory, which a leading `~` names.
    pub home: Option<&'a Path>,
    /// Shows the desktop's folder picker: the folder, or `None` if canceled.
    /// [`crate::folder_chooser::choose_folder`] outside tests.
    pub choose_folder: &'a dyn Fn() -> Result<Option<PathBuf>, String>,
    /// Whether this user may write the file, following links, or create it
    /// when it is missing.
    pub writable: &'a dyn Fn(&Path) -> bool,
    /// Replaces the file's contents, so a link stays a link: [`replace`]
    /// outside tests.
    pub write: &'a dyn Fn(&Path, &str) -> std::io::Result<()>,
    /// Where `domicile mcp --relay` says how it is doing
    /// ([`domicile_mcp::web::status_file`]), if anywhere.
    pub web_status: Option<&'a Path>,
    /// Where `domicile mcp` keeps signed-in agents
    /// ([`domicile_mcp::SIGNED_IN_FILE`]), if anywhere.
    pub signed_in: Option<&'a Path>,
    /// Milliseconds since the epoch.
    pub clock: &'a dyn Fn() -> u64,
    /// Where Save logs writes ([`downloads`]), if anywhere.
    pub downloads: Option<&'a Path>,
    /// Where icon themes are installed, highest priority first.
    pub icon_dirs: &'a [PathBuf],
    /// The keyboard the computer was set up with
    /// ([`domicile_host::system_keyboard`]), if any.
    pub system_keyboard: &'a dyn Fn() -> Option<SystemKeyboard>,
    /// Where cursor themes are.
    pub cursor_dirs: &'a [PathBuf],
    /// The file that says setup opens at the next login
    /// ([`domicile_xdg::base_dirs::setup_pending`]), if anywhere.
    pub setup_pending: Option<&'a Path>,
    /// Who is signed in to the assistant, or `None` where it is not installed.
    /// [`assistant::account`] outside tests.
    pub assistant_account: &'a dyn Fn() -> Result<Option<AssistantAccount>, String>,
    /// [`assistant::sign_out`] outside tests.
    pub sign_out_assistant: &'a dyn Fn() -> Result<(), String>,
    /// [`assistant::keys`] outside tests.
    pub assistant_keys: &'a dyn Fn() -> Result<Vec<AssistantProvider>, String>,
    /// [`assistant::set_key`] outside tests.
    pub set_assistant_key: &'a SetAssistantKey<'a>,
    /// Opens a folder as `domicile open` does.
    pub open: &'a dyn Fn(&Path) -> Result<(), String>,
    /// Builds a package, named with its version, or a desktop's entry, and has
    /// the desktop try it, as `domicile try-shell` does.
    pub try_shell: &'a dyn Fn(&str) -> Result<(), String>,
    /// Where the desktops the assistant wrote are, if there is a home.
    pub desktops: Option<&'a Path>,
    /// Where History's import looks and writes, if there is a home.
    pub imports: Option<&'a ImportPlaces>,
    pub now: &'a dyn Fn() -> SystemTime,
    /// Tells the app of an event while a request is answered.
    pub tell: &'a dyn Fn(&AppEvent) -> Result<(), String>,
}

/// The reply to a detailed-logging request: on while everything logs at
/// debug or more.
fn detailed(levels: &LogLevels) -> AppReply {
    AppReply::DetailedLogging {
        on: levels.all.is_some_and(|level| level >= LogLevel::Debug),
    }
}

/// The Downloads folder: `XDG_DOWNLOAD_DIR`, else the one `user-dirs.dirs`
/// names (`user_dirs`, its text), else `~/Downloads`. `None` without a home.
pub fn downloads(
    env: &dyn Fn(&str) -> Option<String>,
    user_dirs: Option<&str>,
    home: Option<&Path>,
) -> Option<PathBuf> {
    let home = home?;
    let named = env("XDG_DOWNLOAD_DIR")
        .filter(|dir| !dir.is_empty())
        .or_else(|| {
            user_dirs?.lines().find_map(|line| {
                let value = line.trim().strip_prefix("XDG_DOWNLOAD_DIR=")?;
                Some(value.trim_matches('"').to_string())
            })
        });
    Some(match named {
        Some(dir) => match dir.strip_prefix("$HOME") {
            Some(rest) => home.join(rest.trim_start_matches('/')),
            None => PathBuf::from(dir),
        },
        None => home.join("Downloads"),
    })
}

/// Answers one message from the app. The reply carries the request's `id`.
pub fn answer(message: &Value, host: &Host) -> Value {
    let id = message.get("id").cloned().unwrap_or(Value::Null);
    let replied = serde_json::from_value::<AppRequest>(message.clone())
        .map_err(|why| format!("{message} is not a request this host knows: {why}"))
        .and_then(|request| carry_out(request, host));
    let reply = replied.unwrap_or_else(|why| AppReply::Refused { why });
    let mut message = serde_json::to_value(reply).expect("a reply is JSON");
    message["id"] = id;
    message
}

/// Whether `message` asks for what may take minutes, which the host answers
/// beside the requests after it: the folder picker, open until the user
/// chooses, a log export, an import of a history, its removal, clearing
/// browsing data, a switch of shells, which may build one and ask the user
/// about it, and a change to what the keyring keeps, which may ask the user to
/// unlock it.
pub fn takes_long(message: &Value) -> bool {
    matches!(
        serde_json::from_value(message.clone()),
        Ok(AppRequest::ChooseFolder
            | AppRequest::ExportLogs { .. }
            | AppRequest::ImportHistory { .. }
            | AppRequest::RemoveImportedHistory
            | AppRequest::ClearBrowsingData(_)
            | AppRequest::TryShell { .. }
            | AppRequest::LeaveShell
            | AppRequest::TryMadeDesktop { .. }
            | AppRequest::UseManganese
            | AppRequest::SignOutAssistant
            | AppRequest::SetAssistantKey { .. })
    )
}

/// `event` as the message that tells the app.
pub fn event_message(event: &AppEvent) -> Value {
    serde_json::to_value(event).expect("an event is JSON")
}

/// An installed icon or cursor theme.
#[derive(Serialize, JsonSchema)]
struct InstalledTheme {
    /// What the config sets it by.
    name: String,
    /// What it calls itself.
    title: String,
}

impl From<Named> for InstalledTheme {
    fn from(Named { name, title }: Named) -> Self {
        Self { name, title }
    }
}

/// A request from the app. Its `id`, which the reply carries, is the
/// message's, beside it.
#[derive(Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case")]
enum AppRequest {
    Read,
    /// Setup was finished or skipped, so no login opens it again.
    FinishSetup,
    /// Fill the screen with the focused window, on a shell with a command for
    /// it.
    FillScreen,
    /// Whether the running shell has a tour to take.
    TourOffered,
    StartTour,
    Write {
        file: Target,
        text: String,
    },
    SitePermissions,
    SetSitePermission {
        site: SitePermission,
    },
    SitePrivacy,
    SetSitePrivacy {
        change: SitePrivacyChange,
    },
    ConfigOverrides,
    SetConfigOverride {
        path: Vec<ConfigKey>,
        value: String,
    },
    ResetConfigOverrides {
        paths: Vec<Vec<ConfigKey>>,
    },
    LoadUnpacked {
        directory: PathBuf,
    },
    // `extension`, since the message's own `id` is the request's.
    UninstallExtension {
        extension: String,
    },
    ConfigExtensions,
    ChooseFolder,
    MediaDevices,
    Themes,
    // `device`, since the message's own `id` is the request's.
    SetMediaDevice {
        kind: MediaKind,
        device: String,
    },
    Extensions,
    // `extension`, since the message's own `id` is the request's.
    SetExtensionEnabled {
        extension: String,
        enabled: bool,
        #[serde(default)]
        profile: Option<String>,
    },
    BrowserProfiles,
    PinBrowserSite {
        site: String,
        profile: String,
    },
    // `extension`, since the message's own `id` is the request's.
    ConfigureExtension {
        extension: String,
        settings: ExtensionSettings,
    },
    OpenUrl {
        url: String,
    },
    History(HistoryQuery),
    Visits {
        url: String,
    },
    DeleteHistory {
        visits: Vec<f64>,
    },
    ImportSources,
    ImportHistory {
        source: String,
    },
    RemoveImportedHistory,
    ClearBrowsingData(BrowsingData),
    SiteData,
    ClearSiteData {
        host: String,
    },
    EngineFlags,
    SetEngineFlag(FlagChoice),
    ResetEngineFlags,
    RestartEngine,
    Monitors,
    DeskKeys,
    /// Every shell running or agreed to, with what each may use.
    Shells,
    SetShellPermission {
        change: ShellPermissionChange,
    },
    Agents,
    StopAgent {
        session: u32,
    },
    ForgetAgent {
        agent: String,
    },
    WebAgents,
    DetailedLogging,
    SetDetailedLogging {
        on: bool,
    },
    ExportLogs {
        redact: bool,
    },
    OpenDownloads,
    SignOutWebAgent {
        client: String,
    },
    RetryWebAgents,
    Assistant,
    SignOutAssistant,
    /// Whether the desktop's shell is the configured one, on trial or kept.
    ShellTrial,
    /// Try an npm package's shell. Only an exact version, so what runs is the
    /// one the user read about.
    TryShell {
        package: String,
        version: String,
    },
    LeaveShell,
    /// The desktops the assistant wrote.
    MadeDesktops,
    TryMadeDesktop {
        name: String,
    },
    /// Opens the folder a desktop's files are in.
    OpenMadeDesktop {
        name: String,
    },
    /// Run Domicile's own shell from now on, in place of any other.
    UseManganese,
    SetAssistantKey {
        provider: AssistantProvider,
        /// None forgets it.
        key: Option<String>,
    },
}

/// Which file a write replaces.
#[derive(Deserialize, JsonSchema, Clone, Copy)]
#[serde(rename_all = "snake_case")]
enum Target {
    Config,
    Shell,
}

/// The host's answer to one request, beside the request's `id`.
#[derive(Serialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case")]
enum AppReply {
    /// The files Settings edits, each none where the desktop has none.
    Files {
        config: Option<HostFile>,
        /// The JSON a module config evaluated to, or none if it has not.
        evaluated: Option<String>,
        shell: Option<HostFile>,
        /// The shell's declared options, or none if it declares none.
        options: Option<String>,
        /// The keyboard the desktop types on where the config sets no layout,
        /// or none if the computer has none set.
        system_keyboard: Option<SystemKeyboard>,
    },
    Written,
    TourOffered {
        offered: bool,
    },
    SitePermissions(SiteSettings),
    /// A site's setting, a preferred device, an extension's switch or
    /// settings, or a pinned site is stored.
    Stored,
    SitePrivacy {
        sites: Vec<SitePrivacy>,
    },
    // `extension`, since the message's own `id` is the request's.
    LoadedUnpacked {
        extension: String,
    },
    Uninstalled,
    /// The folder the user chose, or none if they canceled.
    Folder {
        path: Option<PathBuf>,
    },
    ConfigExtensions {
        ids: Vec<String>,
    },
    MediaDevices(MediaDevices),
    /// The installed icon and cursor themes, by title.
    Themes {
        icons: Vec<InstalledTheme>,
        cursors: Vec<InstalledTheme>,
    },
    Extensions {
        extensions: Vec<ShownExtension>,
    },
    BrowserProfiles(BrowserProfileList),
    Opened,
    History {
        items: Vec<HistoryItem>,
    },
    Visits {
        times: Vec<f64>,
    },
    Deleted,
    /// The other browsers' profiles whose history can be imported.
    ImportSources {
        sources: Vec<ImportSource>,
        /// Whether the history may hold visits an import added, which
        /// `remove_imported_history` deletes.
        imported: bool,
    },
    /// How many visits an import added.
    ImportedHistory {
        added: u32,
    },
    Cleared,
    SiteData {
        sites: Vec<SiteData>,
    },
    EngineFlags(EngineFlags),
    /// The desktop's temporary changes to the config, after the request.
    ConfigOverrides {
        overrides: Vec<ConfigOverride>,
    },
    Monitors {
        monitors: Vec<MonitorInfo>,
    },
    /// Every shortcut the shell and apps hold; extensions' are the engine's
    /// to list.
    DeskKeys(DeskKeys),
    Shells {
        shells: Vec<KnownShell>,
    },
    Agents {
        agents: KnownAgents,
    },
    Done,
    WebAgents {
        /// None until `domicile mcp --relay` runs.
        status: Option<WebStatus>,
        signed_in: Vec<SignedIn>,
    },
    Assistant {
        /// None where the assistant is not installed.
        account: Option<AssistantAccount>,
        /// Whose API keys it has.
        keys: Vec<AssistantProvider>,
    },
    /// Whether everything logs at debug or more.
    DetailedLogging {
        on: bool,
    },
    ExportedLogs {
        path: PathBuf,
        /// What could not be hidden, and why, if anything.
        unhidden: Option<String>,
    },
    /// The desktop's shell, after the request.
    ShellTrial(ShellTrial),
    MadeDesktops {
        desktops: Vec<MadeDesktop>,
    },
    /// The host could not do the request, and why.
    Refused {
        why: String,
    },
}

/// A message the host sends unasked, without an `id`.
#[derive(Serialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AppEvent {
    /// A settings file changed on disk, or the desktop's temporary changes
    /// to the config did.
    Changed,
    /// How many of its visits the running import has copied.
    ImportProgress { done: u32, total: u32 },
}

/// A file Settings edits.
#[derive(Serialize, JsonSchema)]
struct HostFile {
    path: PathBuf,
    text: String,
    /// Whether this user may write it.
    writable: bool,
}

/// A desktop the assistant wrote.
#[derive(Serialize, JsonSchema)]
struct MadeDesktop {
    name: String,
    /// A picture of it as a `data:` URL, or none before it was first shown.
    picture: Option<String>,
}

/// An installed extension with its icon, which a page's sandbox cannot read
/// from its file.
#[derive(Serialize, JsonSchema)]
struct ShownExtension {
    #[serde(flatten)]
    extension: InstalledExtension,
    /// The icon as a `data:` URL, or none when it has none this host reads.
    icon: Option<String>,
}

/// The JSON Schema of the app host's messages: each [`AppRequest`] as this
/// host reads it, and each [`AppReply`] and [`AppEvent`] as it writes them.
/// `wire/app-host.schema.json` holds it, and the apps' side of the protocol
/// is generated from that.
pub fn app_host_schema() -> schemars::Schema {
    domicile_control::wire_schema::both_ways(
        "AppHostMessage",
        "A message between an app and `domicile-app-host`: a request, the host's reply to it, or an event.",
        |writing| vec![writing.subschema_for::<AppReply>(), writing.subschema_for::<AppEvent>()],
        |reading| vec![reading.subschema_for::<AppRequest>()],
    )
}

fn carry_out(request: AppRequest, host: &Host) -> Result<AppReply, String> {
    match request {
        AppRequest::Read => {
            let files = settings_files(host)?;
            Ok(AppReply::Files {
                config: files
                    .config
                    .as_deref()
                    .map(|path| config_file(path, host))
                    .transpose()?,
                evaluated: files
                    .evaluated
                    .as_deref()
                    .map(|path| read_if_there(path, host))
                    .transpose()?
                    .flatten(),
                shell: files
                    .shell
                    .as_deref()
                    .map(|path| file(path, host))
                    .transpose()?
                    .filter(|shell| shell.text.len() <= WRITTEN_BY_HAND),
                options: files
                    .options
                    .as_deref()
                    .map(|path| read_if_there(path, host))
                    .transpose()?
                    .flatten(),
                system_keyboard: (host.system_keyboard)(),
            })
        }
        AppRequest::Write { file, text } => {
            let files = settings_files(host)?;
            let path = match file {
                Target::Config => files.config,
                Target::Shell => files.shell,
            }
            .ok_or_else(|| match file {
                Target::Config => "this desktop runs without a config file".to_string(),
                Target::Shell => "this desktop's shell is a package, not a file".to_string(),
            })?;
            write(&path, file, &text, files.options.as_deref(), host).map(|()| AppReply::Written)
        }
        AppRequest::ConfigOverrides => overrides(host, &Request::ConfigOverrides),
        AppRequest::SetConfigOverride { path, value } => {
            overrides(host, &Request::SetConfigOverride { path, value })
        }
        AppRequest::ResetConfigOverrides { paths } => {
            overrides(host, &Request::ResetConfigOverrides { paths })
        }
        AppRequest::SitePermissions => match (host.ask)(&Request::SitePermissions)? {
            Response::SitePermissions(settings) => Ok(AppReply::SitePermissions(settings)),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::SetSitePermission { site } => {
            match (host.ask)(&Request::SetSitePermission { site })? {
                Response::Stored => Ok(AppReply::Stored),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::SitePrivacy => match (host.ask)(&Request::SitePrivacy)? {
            Response::SitePrivacy { sites } => Ok(AppReply::SitePrivacy { sites }),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::SetSitePrivacy { change } => {
            match (host.ask)(&Request::SetSitePrivacy { change })? {
                Response::Stored => Ok(AppReply::Stored),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::LoadUnpacked { directory } => {
            let directory = absolute(&directory, host.home)?;
            match (host.ask)(&Request::LoadUnpacked { directory })? {
                Response::LoadedUnpacked { id } => Ok(AppReply::LoadedUnpacked { extension: id }),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::UninstallExtension { extension } => {
            match (host.ask)(&Request::UninstallExtension { id: extension })? {
                Response::Uninstalled => Ok(AppReply::Uninstalled),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::ChooseFolder => (host.choose_folder)().map(|path| AppReply::Folder { path }),
        AppRequest::ConfigExtensions => match (host.ask)(&Request::ConfigExtensions)? {
            Response::ConfigExtensions { ids } => Ok(AppReply::ConfigExtensions { ids }),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::MediaDevices => match (host.ask)(&Request::MediaDevices)? {
            Response::MediaDevices(devices) => Ok(AppReply::MediaDevices(devices)),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::Themes => {
            let named = |themes: Vec<Named>| themes.into_iter().map(InstalledTheme::from).collect();
            Ok(AppReply::Themes {
                icons: named(installed(host.icon_dirs).icons),
                cursors: named(installed(host.cursor_dirs).cursors),
            })
        }
        AppRequest::SetMediaDevice { kind, device } => {
            match (host.ask)(&Request::SetMediaDevice { kind, id: device })? {
                Response::Stored => Ok(AppReply::Stored),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::Extensions => match (host.ask)(&Request::Extensions)? {
            Response::Extensions { extensions } => {
                let extensions = extensions
                    .into_iter()
                    .map(|extension| with_icon(extension, host))
                    .collect();
                Ok(AppReply::Extensions { extensions })
            }
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::SetExtensionEnabled {
            extension,
            enabled,
            profile,
        } => match (host.ask)(&Request::SetExtensionEnabled {
            id: extension,
            enabled,
            profile,
        })? {
            Response::Stored => Ok(AppReply::Stored),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::BrowserProfiles => match (host.ask)(&Request::BrowserProfiles)? {
            Response::BrowserProfiles(list) => Ok(AppReply::BrowserProfiles(list)),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::PinBrowserSite { site, profile } => {
            match (host.ask)(&Request::PinBrowserSite { site, profile })? {
                Response::Stored => Ok(AppReply::Stored),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::ConfigureExtension {
            extension,
            settings,
        } => match (host.ask)(&Request::ConfigureExtension {
            id: extension,
            settings,
        })? {
            Response::Stored => Ok(AppReply::Stored),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::OpenUrl { url } => {
            match (host.ask)(&Request::OpenUrl {
                url,
                profile: None,
                agent: None,
            })? {
                Response::Opened => Ok(AppReply::Opened),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::History(query) => match (host.ask)(&Request::History(query))? {
            Response::History { items } => Ok(AppReply::History { items }),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::Visits { url } => match (host.ask)(&Request::Visits { url })? {
            Response::Visits { times } => Ok(AppReply::Visits { times }),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::DeleteHistory { visits } => {
            match (host.ask)(&Request::DeleteHistory { visits })? {
                Response::Deleted => Ok(AppReply::Deleted),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::ImportSources => import_sources(host)
            .map(|(sources, imported)| AppReply::ImportSources { sources, imported }),
        AppRequest::ImportHistory { source } => {
            import_history(&source, host).map(|added| AppReply::ImportedHistory { added })
        }
        AppRequest::RemoveImportedHistory => {
            remove_imported_history(host).map(|()| AppReply::Deleted)
        }
        AppRequest::ClearBrowsingData(data) => {
            match (host.ask)(&Request::ClearBrowsingData(data))? {
                Response::Cleared => Ok(AppReply::Cleared),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::SiteData => match (host.ask)(&Request::SiteData)? {
            Response::SiteData { sites } => Ok(AppReply::SiteData { sites }),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::ClearSiteData { host: site } => {
            match (host.ask)(&Request::ClearSiteData { host: site })? {
                Response::Cleared => Ok(AppReply::Cleared),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::EngineFlags => match (host.ask)(&Request::EngineFlags)? {
            Response::EngineFlags(flags) => Ok(AppReply::EngineFlags(flags)),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::SetEngineFlag(choice) => match (host.ask)(&Request::SetEngineFlag(choice))? {
            Response::Stored => Ok(AppReply::Stored),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::ResetEngineFlags => match (host.ask)(&Request::ResetEngineFlags)? {
            Response::Stored => Ok(AppReply::Stored),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::RestartEngine => match (host.ask)(&Request::RestartEngine)? {
            Response::Done => Ok(AppReply::Done),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::Monitors => match (host.ask)(&Request::Monitors)? {
            Response::Monitors { monitors } => Ok(AppReply::Monitors { monitors }),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::DeskKeys => match (host.ask)(&Request::DeskKeys)? {
            Response::DeskKeys(keys) => Ok(AppReply::DeskKeys(keys)),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::Shells => match (host.ask)(&Request::Shells)? {
            Response::Shells { shells } => Ok(AppReply::Shells { shells }),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::SetShellPermission { change } => {
            match (host.ask)(&Request::SetShellPermission { change })? {
                Response::Stored => Ok(AppReply::Stored),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::Agents => match (host.ask)(&Request::Agents)? {
            Response::Agents { agents } => Ok(AppReply::Agents { agents }),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::StopAgent { session } => match (host.ask)(&Request::StopAgent { session })? {
            Response::Done => Ok(AppReply::Done),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::ForgetAgent { agent } => forget(host, agent),
        AppRequest::WebAgents => Ok(AppReply::WebAgents {
            status: host.web_status.and_then(domicile_mcp::web::WebStatus::load),
            signed_in: host
                .signed_in
                .map(|path| domicile_mcp::signed_in(path, (host.clock)()))
                .unwrap_or_default(),
        }),
        AppRequest::DetailedLogging => match (host.ask)(&Request::LogLevels)? {
            Response::LogLevels { levels } => Ok(detailed(&levels)),
            other => Err(refusal_or_surprise(other)),
        },
        AppRequest::SetDetailedLogging { on } => {
            let request = match on {
                true => Request::SetLogLevel {
                    level: LogLevel::Debug,
                    subsystems: Vec::new(),
                },
                false => Request::ResetLogLevels,
            };
            match (host.ask)(&request)? {
                Response::LogLevels { levels } => Ok(detailed(&levels)),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::ExportLogs { redact } => {
            let folder = host
                .downloads
                .ok_or("HOME is not set, so there is no Downloads folder to save to")?;
            std::fs::create_dir_all(folder)
                .map_err(|why| format!("cannot make {}: {why}", folder.display()))?;
            let to = ExportTo::Folder(folder.to_path_buf());
            match (host.ask)(&Request::ExportLogs { to, redact })? {
                Response::ExportedLogs { file, unhidden } => Ok(AppReply::ExportedLogs {
                    path: file,
                    unhidden,
                }),
                other => Err(refusal_or_surprise(other)),
            }
        }
        AppRequest::FinishSetup => {
            let pending = host
                .setup_pending
                .ok_or("there is no state directory to remember setup in")?;
            match std::fs::remove_file(pending) {
                Ok(()) => Ok(AppReply::Done),
                // Run again from Settings, where nothing was pending.
                Err(why) if why.kind() == std::io::ErrorKind::NotFound => Ok(AppReply::Done),
                Err(why) => Err(format!("cannot remove {}: {why}", pending.display())),
            }
        }
        AppRequest::FillScreen => {
            if shell_runs(host, "fullscreen toggle")? {
                sent_to_the_shell(host, &["fullscreen", "toggle"])
            } else {
                Ok(AppReply::Done)
            }
        }
        AppRequest::TourOffered => Ok(AppReply::TourOffered {
            offered: shell_runs(host, TOUR)?,
        }),
        AppRequest::StartTour => sent_to_the_shell(host, &[TOUR]),
        AppRequest::OpenDownloads => {
            let folder = host
                .downloads
                .ok_or("HOME is not set, so there is no Downloads folder to open")?;
            (host.open)(folder)?;
            Ok(AppReply::Opened)
        }
        AppRequest::SignOutWebAgent { client } => {
            let path = host
                .signed_in
                .ok_or("there is no state directory to sign agents out of")?;
            let name = domicile_mcp::sign_out(path, &client)
                .map_err(|why| format!("could not sign {client} out: {why}"))?;
            match name {
                Some(name) => forget(host, name)
                    .map_err(|why| format!("signed it out, but could not forget it: {why}")),
                None => Ok(AppReply::Done),
            }
        }
        AppRequest::Assistant => {
            let account = (host.assistant_account)()?;
            let keys = match account {
                Some(_) => (host.assistant_keys)()?,
                None => Vec::new(),
            };
            Ok(AppReply::Assistant { account, keys })
        }
        AppRequest::SetAssistantKey { provider, key } => {
            (host.set_assistant_key)(provider, key.as_deref())?;
            Ok(AppReply::Done)
        }
        AppRequest::SignOutAssistant => {
            (host.sign_out_assistant)()?;
            Ok(AppReply::Done)
        }
        AppRequest::RetryWebAgents => {
            let path = host
                .web_status
                .ok_or("XDG_RUNTIME_DIR is not set, so there is no desk to ask")?;
            domicile_mcp::web::retry_now(path)
                .map_err(|why| format!("could not ask the desk to try again: {why}"))?;
            Ok(AppReply::Done)
        }
        AppRequest::ShellTrial => trial(host, &Request::ShellTrial),
        AppRequest::TryShell { package, version } => {
            (host.try_shell)(&released(&package, &version)?)?;
            trial(host, &Request::ShellTrial)
        }
        AppRequest::LeaveShell => trial(host, &Request::LeaveShell),
        AppRequest::MadeDesktops => {
            let desktops = made_desktops(host)?
                .into_iter()
                .map(|(name, project)| MadeDesktop {
                    name,
                    picture: icon_data_url(&project.join(made_desktops::PICTURE), host),
                })
                .collect();
            Ok(AppReply::MadeDesktops { desktops })
        }
        AppRequest::TryMadeDesktop { name } => {
            let entry = made_desktop(host, &name)?.join(made_desktops::ENTRY);
            let entry = entry.to_str().ok_or("its path is not text")?;
            (host.try_shell)(entry)?;
            trial(host, &Request::ShellTrial)
        }
        AppRequest::OpenMadeDesktop { name } => {
            (host.open)(&made_desktop(host, &name)?)?;
            Ok(AppReply::Opened)
        }
        AppRequest::UseManganese => {
            (host.try_shell)(MANGANESE)?;
            trial(host, &Request::KeepShell)
        }
    }
}

/// Has the desk ask before it lets `agent` in again.
fn forget(host: &Host, agent: String) -> Result<AppReply, String> {
    match (host.ask)(&Request::ForgetAgent { agent })? {
        Response::Done => Ok(AppReply::Done),
        other => Err(refusal_or_surprise(other)),
    }
}

/// `directory` with a leading `~` or `~/` expanded, refused unless absolute:
/// the engine does not share the app's idea of a working directory.
fn absolute(directory: &Path, home: Option<&Path>) -> Result<PathBuf, String> {
    let expanded = match (directory.strip_prefix("~"), home) {
        (Ok(rest), Some(home)) => home.join(rest),
        (Ok(_), None) => return Err("HOME is not set, so ~ names no folder".to_string()),
        (Err(_), _) => directory.to_path_buf(),
    };
    match expanded.is_absolute() {
        true => Ok(expanded),
        false => Err(format!(
            "{} is not a folder this host can find: write an absolute path, or one under ~",
            directory.display()
        )),
    }
}

/// The temporary changes to the config after `request`.
fn overrides(host: &Host, request: &Request) -> Result<AppReply, String> {
    match (host.ask)(request)? {
        Response::ConfigOverrides { overrides } => Ok(AppReply::ConfigOverrides { overrides }),
        other => Err(refusal_or_surprise(other)),
    }
}

/// The desktops the assistant wrote, and their projects.
fn made_desktops(host: &Host) -> Result<Vec<(String, PathBuf)>, String> {
    let Some(directory) = host.desktops else {
        return Ok(Vec::new());
    };
    let names = made_desktops::names(directory)
        .map_err(|why| format!("cannot read {}: {why}", directory.display()))?;
    Ok(names
        .into_iter()
        .map(|name| (name.clone(), directory.join(name)))
        .collect())
}

/// The project of the desktop `name`. Only one in the list, so an app can't
/// name a file elsewhere.
fn made_desktop(host: &Host, name: &str) -> Result<PathBuf, String> {
    made_desktops(host)?
        .into_iter()
        .find_map(|(listed, project)| (listed == name).then_some(project))
        .ok_or_else(|| format!("there is no desktop named {name}"))
}

/// The desktop's shell after `request`.
fn trial(host: &Host, request: &Request) -> Result<AppReply, String> {
    match (host.ask)(request)? {
        Response::ShellTrial(trial) => Ok(AppReply::ShellTrial(trial)),
        other => Err(refusal_or_surprise(other)),
    }
}

/// `package` at `version` as `domicile try-shell` takes it, refused unless it
/// can only name a release on npm: not a file, an option or a moving tag.
fn released(package: &str, version: &str) -> Result<String, String> {
    let word = |text: &str| {
        text.starts_with(|first: char| first.is_ascii_alphanumeric())
            && text
                .chars()
                .all(|one| one.is_ascii_alphanumeric() || "-._~".contains(one))
    };
    let named = match package.strip_prefix('@') {
        Some(scoped) => scoped
            .split_once('/')
            .is_some_and(|(scope, name)| word(scope) && word(name)),
        None => word(package),
    };
    let exact = version.starts_with(|first: char| first.is_ascii_digit())
        && version
            .chars()
            .all(|one| one.is_ascii_alphanumeric() || "-.+".contains(one));
    match named && exact {
        true => Ok(format!("{package}@{version}")),
        false => Err(format!(
            "{package}@{version} is not a package and the exact version of it to try"
        )),
    }
}

/// Which files the desktop edits, asked fresh each time so a page can never
/// name one.
fn settings_files(host: &Host) -> Result<SettingsFiles, String> {
    match (host.ask)(&Request::SettingsFiles)? {
        Response::SettingsFiles { files } => Ok(files),
        other => Err(refusal_or_surprise(other)),
    }
}

/// A file's path, text and whether it can be written.
fn file(path: &Path, host: &Host) -> Result<HostFile, String> {
    Ok(HostFile {
        path: path.to_path_buf(),
        text: read(path, host)?,
        writable: (host.writable)(path),
    })
}

/// The most bytes in a shell someone writes by hand. A larger one is a build's
/// output, such as manganese's 7 MB bundle: nothing to edit, and Settings would
/// read all of it on every change.
const WRITTEN_BY_HAND: usize = 1024 * 1024;

/// What a config starts as, for a desktop with none: the defaults.
const NEW_CONFIG: &str = "{}\n";

/// The config at `path`, or [`NEW_CONFIG`] for a JSON one not created yet. The
/// first write creates it.
fn config_file(path: &Path, host: &Host) -> Result<HostFile, String> {
    if is_module(path) {
        file(path, host)
    } else {
        Ok(HostFile {
            path: path.to_path_buf(),
            text: read_if_there(path, host)?.unwrap_or_else(|| NEW_CONFIG.to_string()),
            writable: (host.writable)(path),
        })
    }
}

/// `extension` as the Settings app takes it: its icon as a `data:` URL in
/// place of the icon's path, since the app cannot read files. Null when it has
/// no icon, or the icon cannot be read, so the app draws its own placeholder.
fn with_icon(mut extension: InstalledExtension, host: &Host) -> ShownExtension {
    let icon = extension
        .icon_path
        .take()
        .and_then(|path| icon_data_url(Path::new(&path), host));
    ShownExtension { extension, icon }
}

/// The image at `path` as a `data:` URL, or `None` for a file that cannot be
/// read or is not an image a manifest may name.
fn icon_data_url(path: &Path, host: &Host) -> Option<String> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    let mime = match extension.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "svg" => "image/svg+xml",
        _ => return None,
    };
    let bytes = (host.read_bytes)(path).ok()?;
    Some(format!("data:{mime};base64,{}", STANDARD.encode(&bytes)))
}

fn read(path: &Path, host: &Host) -> Result<String, String> {
    (host.read)(path).map_err(|why| format!("cannot read {}: {why}", path.display()))
}

/// [`read`], or `None` when there is no file.
fn read_if_there(path: &Path, host: &Host) -> Result<Option<String>, String> {
    match (host.read)(path) {
        Ok(text) => Ok(Some(text)),
        Err(why) if why.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(why) => Err(format!("cannot read {}: {why}", path.display())),
    }
}

/// Writes `text` to `path`, refusing a read-only file, a JSON config the
/// compositor would refuse, and one whose `shell_options` the declaration at
/// `options` refuses.
fn write(
    path: &Path,
    target: Target,
    text: &str,
    options: Option<&Path>,
    host: &Host,
) -> Result<(), String> {
    if !(host.writable)(path) {
        return Err(format!("{} is read-only", path.display()));
    }
    if matches!(target, Target::Config) && is_module(path) && is_json_object(text) {
        // A page that read a JSON config, which a module has since replaced.
        return Err(format!(
            "{} is code, so this setting can't be saved in it",
            path.display()
        ));
    }
    if matches!(target, Target::Config) && !is_module(path) {
        let config = Config::parse(text)
            .map_err(|why| format!("the compositor would refuse this: {why}"))?;
        if let Some(declared) = options
            .map(|options| read_if_there(options, host))
            .transpose()?
        {
            check_shell_options(&config, path, declared.as_deref(), host)?;
        }
    }
    (host.write)(path, text).map_err(|why| format!("cannot write {}: {why}", path.display()))
}

/// Whether `text` is a JSON config, not a config module.
fn is_json_object(text: &str) -> bool {
    serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(text).is_ok()
}

/// Refuses `config` when it gives the shell's options values the declaration
/// `declared` refuses, except ones the file at `path` already gave: a shell
/// that drops an option leaves it in the file, and refusing every write for it
/// would leave the form unable to change anything.
fn check_shell_options(
    config: &Config,
    path: &Path,
    declared: Option<&str>,
    host: &Host,
) -> Result<(), String> {
    let Some(declared) = declared else {
        return Ok(());
    };
    // A file that does not read or parse gave no options.
    let before = match (host.read)(path)
        .ok()
        .and_then(|text| Config::parse(&text).ok())
    {
        Some(before) => problems(declared, &before.shell_options)?,
        None => Vec::new(),
    };
    let added: Vec<String> = problems(declared, &config.shell_options)?
        .into_iter()
        .filter(|problem| !before.contains(problem))
        .collect();
    match added.is_empty() {
        true => Ok(()),
        false => Err(format!(
            "the shell would drop these options: {}",
            added.join("; ")
        )),
    }
}

/// The desktop's own refusal, or a note that it answered another question.
fn refusal_or_surprise(response: Response) -> String {
    match response {
        Response::Refused { why } => why,
        other => format!("the desktop answered {other:?}, which was not asked"),
    }
}

/// The shell command that shows a new person around, on a shell that has one.
const TOUR: &str = "tour";

/// Whether the running shell has the command `words`.
fn shell_runs(host: &Host, words: &str) -> Result<bool, String> {
    match (host.ask)(&Request::ShellCommands)? {
        Response::ShellCommands { commands } => Ok(commands.iter().any(|command| {
            command
                .usage
                .strip_prefix(words)
                .is_some_and(|rest| rest.is_empty() || rest.starts_with(' '))
        })),
        other => Err(refusal_or_surprise(other)),
    }
}

/// Has the shell run the command `words`, and waits until it has.
fn sent_to_the_shell(host: &Host, words: &[&str]) -> Result<AppReply, String> {
    let command = words.iter().map(ToString::to_string).collect();
    match (host.ask)(&Request::SendShell {
        command,
        agent: None,
    })? {
        Response::Sent { .. } => Ok(AppReply::Done),
        other => Err(refusal_or_surprise(other)),
    }
}

/// The paths an edit to `files` may change: each file, each it leads to while
/// it is a link, and each config that would take the config's place.
pub fn edited(files: &SettingsFiles) -> Vec<PathBuf> {
    let configs = files.config.iter().flat_map(|config| {
        let others = MODULE_EXTENSIONS
            .into_iter()
            .chain(["json"])
            .map(|extension| config.with_extension(extension))
            .filter(move |other| other != config);
        std::iter::once(config.clone()).chain(others)
    });
    configs
        .chain(files.shell.clone())
        .flat_map(|path| domicile_config::linked_files(&path))
        .collect()
}

/// The directories to watch for edits to `paths`: each one's own.
pub fn watched(paths: &[PathBuf]) -> Vec<PathBuf> {
    let mut directories: Vec<PathBuf> = paths
        .iter()
        .filter_map(|path| path.parent().map(Path::to_path_buf))
        .collect();
    directories.sort();
    directories.dedup();
    directories
}

/// Replaces the text of the file at `path`, keeping its mode and any link to
/// it, or creates it. A failure, such as a full disk, leaves the old text.
///
/// A file no other can be renamed over, such as a mount or one in a
/// directory this user can't write, is written in place.
pub fn replace(path: &Path, text: &str) -> std::io::Result<()> {
    use std::io::ErrorKind::{NotFound, PermissionDenied, ReadOnlyFilesystem, ResourceBusy};
    let file = match path.canonicalize() {
        // Where it would be, at the end of any links.
        Err(why) if why.kind() == NotFound => domicile_config::linked_files(path)
            .pop()
            .expect("a path is one of its own linked files"),
        found => found?,
    };
    let partial = file.with_file_name(format!(".domicile-{}.partial", std::process::id()));
    let replaced = write_as(&file, &partial, text).and_then(|()| std::fs::rename(&partial, &file));
    let Err(why) = replaced else {
        return Ok(());
    };
    // It may never have been made, and `why` is the failure to report.
    let _ = std::fs::remove_file(&partial);
    match why.kind() {
        PermissionDenied | ReadOnlyFilesystem | ResourceBusy => std::fs::write(&file, text),
        _ => Err(why),
    }
}

/// Writes `text` to disk at `partial`, with the mode of `file`, or readable by
/// this user alone if there is none.
fn write_as(file: &Path, partial: &Path, text: &str) -> std::io::Result<()> {
    let kept = match std::fs::metadata(file) {
        Ok(metadata) => Some(metadata.permissions()),
        Err(why) if why.kind() == std::io::ErrorKind::NotFound => None,
        Err(why) => return Err(why),
    };
    let mut written = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        // Readable by no one else until it has the file's own mode.
        .mode(0o600)
        .open(partial)?;
    written.write_all(text.as_bytes())?;
    if let Some(permissions) = kept {
        written.set_permissions(permissions)?;
    }
    written.sync_all()
}

/// Which of the desktop's messages mean the app should read its files again.
#[derive(Default)]
pub struct Rereads {
    /// Whether the temporary changes as they stood were heard, which the app
    /// asks for itself.
    overrides_heard: bool,
    /// Whether the displays as they stood were heard.
    displays_heard: bool,
    /// Whether how often the config was taken up was heard, as it stood.
    taken_up_heard: bool,
    locked: bool,
}

impl Rereads {
    /// Whether `message`, from a topic the host follows, means so: the
    /// temporary changes or the displays changed, the desktop has taken a
    /// changed config up, or the desk unlocked. What the app asks while the
    /// desk is locked is dropped (`docs/LOCK.md`).
    pub fn on(&mut self, message: &HostMessage) -> bool {
        match message {
            HostMessage::ConfigOverrides { .. } => {
                std::mem::replace(&mut self.overrides_heard, true)
            }
            HostMessage::DisplayList { .. } => std::mem::replace(&mut self.displays_heard, true),
            HostMessage::ConfigTakenUp { .. } => std::mem::replace(&mut self.taken_up_heard, true),
            HostMessage::Status(status) => {
                std::mem::replace(&mut self.locked, status.locked) && !status.locked
            }
            other => unreachable!("no topic the host follows answers {other:?}"),
        }
    }
}
