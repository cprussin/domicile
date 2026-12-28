//! What each shell may do: which permission a message needs, and whether its
//! package lists it.
//!
//! [`needs`] names every message, with no wildcard, so a new one does not
//! build until someone decides. See `docs/SHELL-PERMISSIONS.md`.

use std::borrow::Cow;
use std::path::Path;

use domicile_protocol::{
    ChromeMessage, ConfigKey, HostMessage, ListedSite, Permission, PortalKind, PortalWallpaper,
    ShellPackage, SystemErrorKind, SystemRequest, WatchTopic,
};

use crate::shell_questions::ShellPermissions;
use crate::system::refused;
use crate::system_parts::{is_in_sys, parts_of};

/// The shell on a connection, and what it may do. One the browser named no
/// package for may do everything.
#[derive(Clone, Default)]
pub struct Shell {
    package: Option<ShellPackage>,
    permissions: ShellPermissions,
}

/// A message a shell may not send.
#[derive(Clone, Debug, PartialEq)]
pub struct Refusal {
    /// Which permission it lacks, for the log.
    pub why: String,
    /// What the page is told, when it waits for an answer.
    pub answer: Option<HostMessage>,
}

impl Shell {
    /// The shell `hello` named, which may use what `permissions` says, as it
    /// says it when asked.
    pub fn named(package: Option<ShellPackage>, permissions: ShellPermissions) -> Self {
        Self {
            package,
            permissions,
        }
    }

    /// The package the browser named.
    pub fn package(&self) -> Option<&ShellPackage> {
        self.package.as_ref()
    }

    /// Everything the shell may use now, for the browser and the page.
    pub fn allowed(&self) -> Option<Vec<Permission>> {
        self.permissions.allowed(self.package.as_ref()?)
    }

    /// What it may use on one site each, beyond [`allowed`](Self::allowed).
    pub fn allowed_on_sites(&self) -> Vec<ListedSite> {
        self.package
            .as_ref()
            .map(|shell| self.permissions.allowed_on_sites(shell))
            .unwrap_or_default()
    }

    /// Why `message` may not be acted on, or `None` when it may.
    pub fn refusal(&self, message: &ChromeMessage) -> Option<Refusal> {
        let grant = Grant::to_do(message);
        match (&self.package, &grant.needs) {
            (Some(shell), Needs::AnyOf(any)) if !self.has(&grant) => {
                let why = lacks(shell, any);
                let missing = grant
                    .reads
                    .as_deref()
                    .is_some_and(|path| self.permissions.is_missing(shell, Path::new(path)));
                Some(Refusal {
                    answer: match (message, missing) {
                        (ChromeMessage::SystemRequest { id, request }, true) => {
                            refused(*id, request, SystemErrorKind::NotFound, "nothing is there")
                        }
                        _ => answer(message, &why),
                    },
                    why,
                })
            }
            _ => None,
        }
    }

    /// Whether the user lets the shell do what takes `grant`.
    pub fn has(&self, grant: &Grant) -> bool {
        match (&self.package, &grant.needs) {
            (Some(shell), Needs::AnyOf(any)) => {
                any.iter().any(|&one| self.allows(one))
                    || grant
                        .reads
                        .as_deref()
                        .is_some_and(|path| self.permissions.gave(shell, Path::new(path)))
            }
            _ => true,
        }
    }

    /// What the shell is told of `message`: all of it, less, or nothing.
    pub fn told<'a>(&self, message: &'a HostMessage) -> Option<Cow<'a, HostMessage>> {
        if !hearing_needs(message).is_none_or(|permission| self.allows(permission)) {
            return None;
        }
        match message {
            HostMessage::PortalRequests {
                items,
                capturing,
                shortcuts,
                wallpaper,
                agents_full_control,
            } if !items.iter().all(|item| self.answers_app(&item.kind)) => {
                Some(Cow::Owned(HostMessage::PortalRequests {
                    items: items
                        .iter()
                        .filter(|item| self.answers_app(&item.kind))
                        .cloned()
                        .collect(),
                    capturing: capturing.clone(),
                    shortcuts: shortcuts.clone(),
                    wallpaper: wallpaper.clone(),
                    agents_full_control: *agents_full_control,
                }))
            }
            _ => Some(Cow::Borrowed(message)),
        }
    }

    /// What empties each part the shell may not hear of. One that heard of it
    /// before shows what it heard, and hears no more.
    pub fn withheld(&self) -> Vec<HostMessage> {
        let mut emptied = vec![
            HostMessage::Clipboard { entries: vec![] },
            HostMessage::Notifications { items: vec![] },
            HostMessage::Tray { items: vec![] },
            HostMessage::PortalRequests {
                items: vec![],
                capturing: vec![],
                shortcuts: vec![],
                wallpaper: PortalWallpaper::default(),
                agents_full_control: false,
            },
        ];
        emptied.retain(|message| self.told(message).is_none());
        emptied
    }

    /// Whether the shell may show and answer an application's request of this
    /// `kind`. A file dialog lists the user's files, and hands over any.
    pub fn answers_app(&self, kind: &PortalKind) -> bool {
        self.allows(Permission::AppRequests)
            && (!matches!(kind, PortalKind::FileChooser(_)) || self.allows(Permission::Files))
    }

    /// Whether the shell may use `permission` now.
    pub fn allows(&self, permission: Permission) -> bool {
        self.package
            .as_ref()
            .is_none_or(|shell| self.permissions.allows(shell, permission))
    }
}

/// `shell` lacks each of `any`, in words its author can act on.
fn lacks(shell: &ShellPackage, any: &[Permission]) -> String {
    let named = |any: &[Permission]| {
        let names: Vec<String> = any.iter().map(|one| format!("\"{one}\"")).collect();
        names.join(" or ")
    };
    let listed: Vec<Permission> = any
        .iter()
        .copied()
        .filter(|&one| shell.lists(one))
        .collect();
    let spec = &shell.spec;
    if listed.is_empty() {
        format!(
            "{spec} needs {} in its package.json's domicile.permissions",
            named(any)
        )
    } else {
        format!(
            "{spec} has not been allowed {} by the user; domicile.permissions.ask() asks them",
            named(&listed)
        )
    }
}

/// What the page that sent `message` is told, when it waits for an answer.
fn answer(message: &ChromeMessage, why: &str) -> Option<HostMessage> {
    match message {
        ChromeMessage::SystemRequest { id, request } => {
            refused(*id, request, SystemErrorKind::PermissionDenied, why)
        }
        // The page counts these answers, so a missing one gives the next
        // question this one's.
        ChromeMessage::SetConfigOverride { .. }
        | ChromeMessage::ResetConfigOverrides { .. }
        | ChromeMessage::WhichConfigOverrides => Some(HostMessage::ConfigOverrides {
            overrides: Vec::new(),
            refused: Some(why.into()),
        }),
        // The page waits for no other. The command line does, but names no
        // package.
        _ => None,
    }
}

/// The permission a shell needs to be told `message`.
fn hearing_needs(message: &HostMessage) -> Option<Permission> {
    match message {
        HostMessage::Clipboard { .. } => Some(Permission::ClipboardHistory),
        HostMessage::Notifications { .. } => Some(Permission::NotificationCenter),
        HostMessage::Tray { .. } => Some(Permission::Menus),
        HostMessage::PortalRequests { .. } => Some(Permission::AppRequests),
        HostMessage::Welcome { .. }
        | HostMessage::Modifiers { .. }
        | HostMessage::AppAppeared { .. }
        | HostMessage::BrowserToplevelIds { .. }
        | HostMessage::AppTitled { .. }
        | HostMessage::AppDesktopId { .. }
        | HostMessage::AppResized { .. }
        | HostMessage::PopupPlaced { .. }
        | HostMessage::AppMinSize { .. }
        | HostMessage::AppMaxSize { .. }
        | HostMessage::AppClosed { .. }
        | HostMessage::AppCursor { .. }
        | HostMessage::AppPointerConstraint { .. }
        | HostMessage::AppPresented { .. }
        | HostMessage::AppSuspended { .. }
        | HostMessage::AppTransientFor { .. }
        | HostMessage::AppAnchored { .. }
        | HostMessage::AppLaunchedFrom { .. }
        | HostMessage::AppUrgent { .. }
        | HostMessage::AppInhibitsShortcuts { .. }
        | HostMessage::Displays { .. }
        | HostMessage::Monitors { .. }
        | HostMessage::KnownShells { .. }
        | HostMessage::ShellPermissionSet { .. }
        | HostMessage::DisplayList { .. }
        | HostMessage::WindowList { .. }
        | HostMessage::Status(_)
        | HostMessage::ShellCommandList { .. }
        | HostMessage::ShellBindingList { .. }
        | HostMessage::GlobalShortcutList { .. }
        | HostMessage::InputList { .. }
        | HostMessage::IdleTime { .. }
        | HostMessage::WindowActed { .. }
        | HostMessage::DisplayConfigured { .. }
        | HostMessage::ConfigOverrides { .. }
        | HostMessage::ConfigTakenUp { .. }
        | HostMessage::LogLevelsSet { .. }
        | HostMessage::DeskShot { .. }
        | HostMessage::Executed { .. }
        | HostMessage::Emulated { .. }
        | HostMessage::WindowAsked { .. }
        | HostMessage::ShellSettled { .. }
        | HostMessage::Keymap { .. }
        | HostMessage::InputMethod { .. }
        | HostMessage::Composition { .. }
        | HostMessage::KeyPassed { .. }
        | HostMessage::Extensions { .. }
        | HostMessage::BrowserProfiles { .. }
        | HostMessage::Spellcheck { .. }
        | HostMessage::ForceDark { .. }
        | HostMessage::FocusChanged { .. }
        | HostMessage::FocusRequested { .. }
        | HostMessage::FoundFiles { .. }
        | HostMessage::Seats { .. }
        | HostMessage::AgentInput { .. }
        | HostMessage::Theme { .. }
        | HostMessage::Idle { .. }
        | HostMessage::Locked { .. }
        | HostMessage::WindowsTheme { .. }
        | HostMessage::Appearance(_)
        | HostMessage::ShellConfig { .. }
        | HostMessage::SystemReply { .. }
        | HostMessage::SystemEvent { .. }
        | HostMessage::SystemEnd { .. }
        // The browser keeps these from the page.
        | HostMessage::AskAboutShell { .. }
        | HostMessage::AskForApp { .. }
        | HostMessage::LockAnswered { .. }
        | HostMessage::WindowDrag { .. }
        | HostMessage::ShellPermissions { .. } => None,
    }
}

/// What a shell must be allowed before a message of its is acted on.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Needs {
    /// Part of drawing the desktop, or the browser's own report.
    Nothing,
    /// One of these. A call a narrow permission covers is also covered by the
    /// broad one that could make it.
    AnyOf(Vec<Permission>),
}

/// What lets a shell do something.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Grant {
    needs: Needs,
    /// The path it reads, which the user may have picked for the shell.
    reads: Option<String>,
}

impl Grant {
    /// What lets a shell send `message`.
    pub fn to_do(message: &ChromeMessage) -> Grant {
        Grant {
            needs: needs(message),
            reads: read_by(message).map(str::to_string),
        }
    }

    /// Whether it lets a shell work with agents.
    pub(crate) fn is_for_an_agent(&self) -> bool {
        self.needs == only(Permission::Agents)
    }
}

/// What `message` needs.
pub fn needs(message: &ChromeMessage) -> Needs {
    match message {
        ChromeMessage::SystemRequest { request, .. } => system_needs(request),

        // Input to a window the shell draws, and where the window is.
        ChromeMessage::SetAppBounds { .. }
        | ChromeMessage::FocusApp { .. }
        | ChromeMessage::FocusChrome
        | ChromeMessage::CloseApp { .. }
        | ChromeMessage::ActOnWindow { .. }
        | ChromeMessage::PointerMotion { .. }
        | ChromeMessage::PointerRelative { .. }
        | ChromeMessage::PointerConstrained { .. }
        | ChromeMessage::PointerLeave { .. }
        | ChromeMessage::PointerPinch { .. }
        | ChromeMessage::PointerSwipe { .. }
        | ChromeMessage::PointerHold { .. }
        | ChromeMessage::Touch { .. }
        | ChromeMessage::DragContents { .. }
        | ChromeMessage::Drag { .. }
        | ChromeMessage::PointerButton { .. }
        | ChromeMessage::PointerAxis { .. }
        | ChromeMessage::Key { .. }
        // The user takes a window from an agent, never the reverse.
        | ChromeMessage::TakeOver { .. }
        // The page's own state.
        | ChromeMessage::Hello { .. }
        | ChromeMessage::AppHello { .. }
        | ChromeMessage::SetDevicePixelRatio { .. }
        | ChromeMessage::SetDesktopSize { .. }
        | ChromeMessage::SyncFrames
        | ChromeMessage::SetTheme { .. }
        | ChromeMessage::ThemeCaptured { .. }
        // The compositor checks the passphrase.
        | ChromeMessage::Lock
        | ChromeMessage::Unlock { .. }
        // Questions about what every shell is told.
        | ChromeMessage::WhichTheme
        | ChromeMessage::WhichMonitors
        | ChromeMessage::WhichDisplays
        | ChromeMessage::WhichWindows
        | ChromeMessage::WhichStatus
        | ChromeMessage::WhichShellCommands
        | ChromeMessage::WhichShellBindings
        | ChromeMessage::WhichInputs
        | ChromeMessage::WhichIdleTime
        // The browser's reports, which no page writes.
        | ChromeMessage::Activity { .. }
        | ChromeMessage::EngineFault { .. }
        | ChromeMessage::DeskPointer { .. }
        | ChromeMessage::DeskCursor { .. }
        | ChromeMessage::AgentInputReached { .. }
        | ChromeMessage::PersonInAgentsWindow { .. }
        | ChromeMessage::LockAndAnswer { .. }
        | ChromeMessage::AnswerAboutShell { .. }
        | ChromeMessage::AnswerForApp { .. }
        | ChromeMessage::TextInput { .. }
        | ChromeMessage::KeyForInputMethod { .. } => Needs::Nothing,

        ChromeMessage::Spawn { .. }
        | ChromeMessage::Exec { .. }
        // Input to any window, such as a terminal.
        | ChromeMessage::Emulate { .. }
        // Writes a file its sender names.
        | ChromeMessage::ShootDesk { .. }
        // A setting can name a program to start.
        | ChromeMessage::ResetConfigOverrides { .. }
        // A log level can put what the user types in the journal.
        | ChromeMessage::SetLogLevels { .. }
        // Puts a question on Domicile's own screen, about any shell.
        // A shell could switch on its own.
        | ChromeMessage::WhichShells
        | ChromeMessage::SetShellPermission { .. }
        | ChromeMessage::AskToRunShell { .. }
        | ChromeMessage::AskToLeaveShell { .. } => only(Permission::Programs),

        ChromeMessage::SetConfigOverride { path, .. } if is_a_profiles_extensions(path) => {
            Needs::AnyOf(vec![Permission::Extensions, Permission::Programs])
        }
        ChromeMessage::SetConfigOverride { .. } => only(Permission::Programs),
        ChromeMessage::WhichConfigOverrides => {
            Needs::AnyOf(vec![Permission::Extensions, Permission::Programs])
        }
        // It hears what the question above answers.
        ChromeMessage::Watch { topics } => match topics.contains(&WatchTopic::ConfigOverrides) {
            true => Needs::AnyOf(vec![Permission::Extensions, Permission::Programs]),
            false => Needs::Nothing,
        },
        ChromeMessage::ConfigureDisplay { .. } => only(Permission::Displays),
        ChromeMessage::CopyClipboardEntry { .. } | ChromeMessage::RemoveClipboardEntry { .. } => {
            only(Permission::ClipboardHistory)
        }
        ChromeMessage::SearchFiles { .. } => only(Permission::SearchFiles),
        ChromeMessage::ActivateTrayItem { .. } => only(Permission::Menus),
        ChromeMessage::DismissNotifications { .. }
        | ChromeMessage::InvokeNotificationAction { .. }
        | ChromeMessage::ReplyToNotification { .. } => only(Permission::NotificationCenter),
        ChromeMessage::AnswerPortalRequest { .. }
        // The shortcuts apps asked for and got.
        | ChromeMessage::WhichGlobalShortcuts => only(Permission::AppRequests),
        ChromeMessage::GiveBack { .. }
        | ChromeMessage::AnswerAgent { .. }
        | ChromeMessage::AskForWindow { .. } => only(Permission::Agents),
    }
}

/// The path `message` reads.
fn read_by(message: &ChromeMessage) -> Option<&str> {
    match message {
        ChromeMessage::SystemRequest {
            request:
                SystemRequest::ReadFile { path, .. }
                | SystemRequest::ReadDir { path }
                | SystemRequest::Stat { path }
                | SystemRequest::Watch { path },
            ..
        } => Some(path),
        _ => None,
    }
}

/// Whether `path` is the setting that says which installed extensions a
/// browser profile has on.
fn is_a_profiles_extensions(path: &[ConfigKey]) -> bool {
    matches!(
        path,
        [ConfigKey::Name(browser), ConfigKey::Name(profiles), ConfigKey::Name(_), ConfigKey::Name(extensions)]
            if browser == "browser" && profiles == "profiles" && extensions == "extensions"
    )
}

/// What a call on the system needs.
fn system_needs(request: &SystemRequest) -> Needs {
    match request {
        // A drive of what this shell was already allowed to start.
        SystemRequest::Unwatch
        | SystemRequest::Stdin { .. }
        | SystemRequest::CloseStdin
        | SystemRequest::Kill { .. }
        | SystemRequest::ResizeVirtualMonitor { .. }
        | SystemRequest::AgentDid { .. }
        // The shell's own commands, windows and lock screen.
        | SystemRequest::ShellCommands { .. }
        | SystemRequest::SendShell { .. }
        | SystemRequest::CompleteShell { .. }
        | SystemRequest::AnswerShellCommand { .. }
        | SystemRequest::UnlockRefusals
        | SystemRequest::AskPermission { .. }
        | SystemRequest::Permissions
        | SystemRequest::AskFolder { .. }
        | SystemRequest::Folders
        | SystemRequest::SetWindowStates { .. }
        | SystemRequest::WindowRequests
        | SystemRequest::Bells
        | SystemRequest::ShortcutsInhibitor { .. }
        // Whether somebody is at the desk, and what keeps it awake.
        | SystemRequest::IdleAfter { .. }
        | SystemRequest::IdleBeforeBlanking { .. }
        | SystemRequest::IdleHolds
        // The config's keymaps, by name.
        | SystemRequest::Keymaps
        | SystemRequest::SelectKeymap { .. } => Needs::Nothing,

        SystemRequest::ReadFile { path, .. }
        | SystemRequest::ReadDir { path }
        | SystemRequest::Stat { path }
        | SystemRequest::Watch { path }
            if is_in_sys(path) =>
        {
            Needs::AnyOf(vec![Permission::Hardware, Permission::Files])
        }
        SystemRequest::ReadFile { .. }
        | SystemRequest::ReadDir { .. }
        | SystemRequest::Stat { .. }
        | SystemRequest::Watch { .. }
        | SystemRequest::WriteFile { .. }
        | SystemRequest::CreateDir { .. } => only(Permission::Files),
        SystemRequest::Spawn { .. } => listed_or(request, Permission::Programs),
        SystemRequest::DbusCall { .. } | SystemRequest::DbusMatch { .. } => {
            listed_or(request, Permission::Dbus)
        }

        SystemRequest::WatchDevices { .. } => only(Permission::Hardware),
        SystemRequest::Loudness { .. } => only(Permission::Sound),
        SystemRequest::WifiAutoJoin { .. } => only(Permission::Network),
        SystemRequest::RunCommand { .. } => only(Permission::Commands),
        SystemRequest::Apps
        | SystemRequest::OpenApp { .. }
        | SystemRequest::OpenTerminal { .. }
        | SystemRequest::OpenFile { .. }
        | SystemRequest::ShowInFolder { .. }
        | SystemRequest::AddressOpener { .. }
        | SystemRequest::Openers { .. }
        | SystemRequest::DefaultApps { .. }
        | SystemRequest::AppNames { .. }
        | SystemRequest::Icons { .. }
        | SystemRequest::DeskTerminal => only(Permission::Apps),
        SystemRequest::OpenAddress { .. }
        | SystemRequest::OpenLink { .. }
        | SystemRequest::ClaimLinks { .. } => only(Permission::Links),
        SystemRequest::VirtualMonitor { .. }
        | SystemRequest::SetColorTemperature { .. }
        | SystemRequest::SleepDisplays { .. }
        | SystemRequest::WakeDisplays { .. } => only(Permission::Displays),
        SystemRequest::Agent { .. }
        | SystemRequest::Agents
        | SystemRequest::StopAgent { .. }
        | SystemRequest::ForgetAgent { .. } => only(Permission::Agents),
        SystemRequest::ScreenKeyboard
        | SystemRequest::ScreenKeyboardInput { .. }
        | SystemRequest::ScreenKeyboardKey { .. } => only(Permission::ScreenKeyboard),
        // An app's document, which the print dialog shows.
        SystemRequest::DrawPrint { .. } | SystemRequest::PrintPage { .. } => {
            only(Permission::AppRequests)
        }
        SystemRequest::LoginForm { .. } | SystemRequest::FillLogin { .. } => {
            only(Permission::FillLogins)
        }
        SystemRequest::PreviewWindow { .. }
        | SystemRequest::Screenshot { file: None }
        | SystemRequest::ScreenRecord { scripted: None } => only(Permission::Screen),
        // With no dialog, the caller picks what is seen and where it goes.
        SystemRequest::Screenshot { file: Some(_) }
        | SystemRequest::ScreenRecord { scripted: Some(_) } => only(Permission::Programs),
    }
}

fn only(permission: Permission) -> Needs {
    Needs::AnyOf(vec![permission])
}

/// The permission that lists exactly this call, or `broad`.
fn listed_or(request: &SystemRequest, broad: Permission) -> Needs {
    Needs::AnyOf(parts_of(request).chain([broad]).collect())
}
