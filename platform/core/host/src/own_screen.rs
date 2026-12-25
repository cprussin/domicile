//! What Domicile's own screen shows: one thing at a time, above the shell.
//!
//! It asks what a shell may do and which folder it may read
//! ([`crate::shell_questions`]), and it asks what
//! applications want of the user when no shell may answer them. Questions about
//! a shell come first. See `docs/architecture/OWN-SCREEN.md`.

use std::collections::BTreeMap;

use domicile_protocol::{
    CastOffer, HostMessage, PortalAnswer, PortalKind, PortalRequest, ScreenCastDialog,
    ShellQuestion, WindowKind,
};

use crate::shell_questions::{FolderQuestion, Question};

/// Whether Domicile has a dialog of its own for `kind`. An application is
/// refused the others when no shell may answer it.
pub fn draws(kind: &PortalKind) -> bool {
    match kind {
        PortalKind::Access(_)
        | PortalKind::Account(_)
        | PortalKind::Agent(_)
        | PortalKind::FileChooser(_)
        | PortalKind::InputCapture(_)
        | PortalKind::RemoteDesktop(_)
        | PortalKind::ScreenCast(_)
        | PortalKind::Usb(_) => true,
        PortalKind::AppChooser(_)
        | PortalKind::DynamicLauncher(_)
        | PortalKind::GlobalShortcuts(_)
        | PortalKind::Inhibit(_)
        | PortalKind::PickColor(_)
        | PortalKind::Print(_)
        | PortalKind::Screenshot(_)
        | PortalKind::Wallpaper(_) => false,
    }
}

/// The applications whose windows `kind` offers, each perhaps more than once.
fn offered_apps(kind: &PortalKind) -> Vec<&str> {
    match kind {
        PortalKind::Agent(dialog) => dialog
            .windows
            .iter()
            .filter(|window| window.kind == WindowKind::Native)
            .filter_map(|window| window.app.as_deref())
            .collect(),
        _ => vec![],
    }
}

/// `request` with no frame of the desk, which the offers' pictures replace.
fn without_the_desk(request: PortalRequest) -> PortalRequest {
    match request.kind {
        PortalKind::ScreenCast(dialog) => PortalRequest {
            kind: PortalKind::ScreenCast(ScreenCastDialog {
                desk: None,
                ..dialog
            }),
            ..request
        },
        _ => request,
    }
}

/// Names an application by its desktop file's id.
type NameApp = Box<dyn Fn(&str) -> String + Send>;

/// What the screen offers to share. Drawing the pictures takes a moment, and
/// the browser reads a request once, so a request waits for them.
enum Offers {
    /// No request has needed them.
    Unwanted,
    /// Being drawn for the request with this id.
    Drawing(u32),
    Drawn(u32, Vec<CastOffer>),
}

/// Which applications' requests are asked on the screen, since no shell may
/// answer them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AsksForApps {
    Nothing,
    /// File dialogs alone, which take a shell that may use `files`.
    Files,
    Everything,
}

/// What applications ask of the user.
struct AppRequests {
    /// The unanswered requests that [`draws`] takes, oldest first.
    waiting: Vec<PortalRequest>,
    asks: AsksForApps,
}

impl AppRequests {
    /// The first request to ask here, whatever else is on the screen.
    fn first(&self) -> Option<&PortalRequest> {
        self.waiting.iter().find(|request| match self.asks {
            AsksForApps::Nothing => false,
            AsksForApps::Files => matches!(request.kind, PortalKind::FileChooser(_)),
            AsksForApps::Everything => true,
        })
    }
}

/// What waits for the screen, and what is on it.
pub struct OwnScreen {
    name_app: NameApp,
    question: Option<ShellQuestion>,
    /// The folder a shell asks for. Never with a `question`.
    folder: Option<FolderQuestion>,
    requests: AppRequests,
    offers: Offers,
    locked: bool,
}

impl OwnScreen {
    /// A screen with nothing on it, which names applications with `name_app`.
    pub fn new(name_app: impl Fn(&str) -> String + Send + 'static) -> OwnScreen {
        OwnScreen {
            name_app: Box::new(name_app),
            question: None,
            folder: None,
            requests: AppRequests {
                waiting: vec![],
                asks: AsksForApps::Nothing,
            },
            offers: Offers::Unwanted,
            locked: false,
        }
    }

    /// What to ask about a shell now. Returns what to tell the browser.
    pub fn ask_about_shell(&mut self, question: Option<Question>) -> Vec<HostMessage> {
        let (question, folder) = match question {
            Some(Question::Shell(question)) => (Some(question), None),
            Some(Question::Folder(folder)) => (None, Some(*folder)),
            None => (None, None),
        };
        let asks = HostMessage::AskAboutShell {
            question: question.clone(),
        };
        let taken = question.is_none();
        let mut told = self.change(|screen| {
            screen.question = question;
            screen.folder = folder;
        });
        // The browser takes one thing down before it puts another up.
        told.insert(if taken { 0 } else { told.len() }, asks);
        told
    }

    /// Every unanswered request, oldest first.
    pub fn requests(&mut self, requests: &[PortalRequest]) -> Vec<HostMessage> {
        let drawn = requests.iter().filter(|request| draws(&request.kind));
        let drawn = drawn.cloned().collect();
        self.change(|screen| screen.requests.waiting = drawn)
    }

    /// Ask `asks` of what applications want, and leave the rest to a shell.
    pub fn ask_for_apps(&mut self, asks: AsksForApps) -> Vec<HostMessage> {
        self.change(|screen| screen.requests.asks = asks)
    }

    /// The desktop locked or unlocked. No application is answered while it is
    /// locked: the user may not be the one at it.
    pub fn locked(&mut self, locked: bool) -> Vec<HostMessage> {
        self.change(|screen| screen.locked = locked)
    }

    /// The request to draw offers for now, asked once for each. They come back
    /// through [`OwnScreen::offer`].
    pub fn wants_offers(&mut self) -> Option<(u32, ScreenCastDialog)> {
        let request = self.requests.first()?;
        let PortalKind::ScreenCast(dialog) = &request.kind else {
            return None;
        };
        match self.offers {
            Offers::Drawing(id) | Offers::Drawn(id, _) if id == request.id => None,
            _ => {
                let wanted = (request.id, dialog.clone());
                self.offers = Offers::Drawing(wanted.0);
                Some(wanted)
            }
        }
    }

    /// What request `id` may share. Dropped when it no longer waits for them.
    pub fn offer(&mut self, id: u32, offers: Vec<CastOffer>) -> Vec<HostMessage> {
        self.change(|screen| {
            if matches!(screen.offers, Offers::Drawing(drawing) if drawing == id) {
                screen.offers = Offers::Drawn(id, offers);
            }
        })
    }

    /// What asks the application's request on the screen, or takes it down.
    pub fn ask_for_app(&self) -> HostMessage {
        if let Some(FolderQuestion { name, request, .. }) = self.asking_for_folder() {
            return HostMessage::AskForApp {
                asker: name.clone(),
                apps: BTreeMap::new(),
                offers: vec![],
                for_a_shell: true,
                request: Some(Box::new(request.clone())),
            };
        }
        let request = self.asking_for_app();
        HostMessage::AskForApp {
            for_a_shell: false,
            asker: request
                .filter(|request| !request.app_id.is_empty())
                .map(|request| (self.name_app)(&request.app_id))
                .unwrap_or_default(),
            apps: request
                .map(|request| offered_apps(&request.kind))
                .unwrap_or_default()
                .into_iter()
                .map(|app| (app.to_owned(), (self.name_app)(app)))
                .collect(),
            offers: match &self.offers {
                Offers::Drawn(id, offers) if request.is_some_and(|request| request.id == *id) => {
                    offers.clone()
                }
                _ => vec![],
            },
            request: request.cloned().map(without_the_desk).map(Box::new),
        }
    }

    /// The folder a shell asks for on the screen.
    fn asking_for_folder(&self) -> Option<&FolderQuestion> {
        self.folder.as_ref().filter(|_| !self.locked)
    }

    /// The application's request on the screen.
    pub fn asking_for_app(&self) -> Option<&PortalRequest> {
        self.requests
            .first()
            .filter(|_| !self.locked && self.question.is_none() && self.folder.is_none())
            .filter(|request| match (&request.kind, &self.offers) {
                (PortalKind::ScreenCast(_), Offers::Drawn(id, _)) => *id == request.id,
                (PortalKind::ScreenCast(_), _) => false,
                _ => true,
            })
    }

    /// The answer the application gets when the screen gives `answer` to
    /// request `id`. `None` when that is not what it asks: it was taken back as
    /// the user answered. One that does not fit refuses the application, which
    /// would wait for good.
    pub fn answered(&self, id: u32, answer: PortalAnswer) -> Option<PortalAnswer> {
        self.asking_for_app()
            .filter(|request| request.id == id)
            .map(|request| match request.kind.accepts(&answer) {
                true => answer,
                false => PortalAnswer::Refused,
            })
    }

    /// Apply `change`, and return the line about applications if it changed.
    fn change(&mut self, change: impl FnOnce(&mut Self)) -> Vec<HostMessage> {
        let asking = |screen: &Self| {
            (
                screen.asking_for_folder().cloned(),
                screen.asking_for_app().cloned(),
            )
        };
        let before = asking(self);
        change(self);
        if asking(self) == before {
            Vec::new()
        } else {
            vec![self.ask_for_app()]
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use domicile_protocol::{
        AccountDialog, AgentDialog, AgentWindow, CastPick, FileChooserDialog, Inhibited,
        Inhibition, WallpaperDialog, WallpaperTarget,
    };

    use super::*;

    fn request(id: u32) -> PortalRequest {
        PortalRequest {
            id,
            app_id: "com.example.App".into(),
            parent_app_id: None,
            kind: PortalKind::Account(AccountDialog {
                reason: None,
                name: "Ada Lovelace".into(),
                image: None,
            }),
        }
    }

    fn picks_files(id: u32) -> PortalRequest {
        PortalRequest {
            kind: PortalKind::FileChooser(FileChooserDialog::open(
                "Attach".into(),
                "/home/ada".into(),
            )),
            ..request(id)
        }
    }

    fn question() -> ShellQuestion {
        ShellQuestion {
            id: 7,
            name: "Harbor".into(),
            shell: "github:harbor/shell".into(),
            publisher: None,
            first_use: true,
            starting: false,
            permissions: vec![],
            everyday: vec![],
            taken_down: None,
        }
    }

    fn asks(request: Option<PortalRequest>) -> HostMessage {
        HostMessage::AskForApp {
            asker: request.iter().map(|_| "Call").collect(),
            apps: BTreeMap::new(),
            offers: vec![],
            for_a_shell: false,
            request: request.map(Box::new),
        }
    }

    fn asks_about(question: Option<ShellQuestion>) -> HostMessage {
        HostMessage::AskAboutShell { question }
    }

    /// A screen that names every application Call.
    fn screen() -> OwnScreen {
        OwnScreen::new(|_| "Call".into())
    }

    /// A screen that answers applications, asking request 1.
    fn asking() -> OwnScreen {
        let mut screen = screen();
        assert_eq!(screen.ask_for_apps(AsksForApps::Everything), vec![]);
        assert_eq!(
            screen.requests(&[request(1), request(2)]),
            vec![asks(Some(request(1)))]
        );
        screen
    }

    #[test]
    fn it_asks_the_oldest_request_and_then_the_next() {
        let mut screen = asking();
        assert_eq!(screen.requests(&[request(1), request(2)]), vec![]);
        assert_eq!(screen.requests(&[request(2)]), vec![asks(Some(request(2)))]);
        assert_eq!(screen.requests(&[]), vec![asks(None)]);
    }

    #[test]
    fn an_application_with_no_id_has_no_name() {
        let mut screen = asking();
        let nameless = PortalRequest {
            app_id: String::new(),
            ..request(3)
        };
        assert_eq!(
            screen.requests(std::slice::from_ref(&nameless)),
            vec![HostMessage::AskForApp {
                asker: String::new(),
                apps: BTreeMap::new(),
                offers: vec![],
                for_a_shell: false,
                request: Some(Box::new(nameless)),
            }]
        );
    }

    #[test]
    fn it_names_the_applications_whose_windows_an_agent_may_use() {
        let window = |kind, app: Option<&str>| AgentWindow {
            id: "1".into(),
            kind,
            title: "Boat trip".into(),
            app: app.map(Into::into),
        };
        let asks = PortalRequest {
            kind: PortalKind::Agent(AgentDialog {
                pass: None,
                agent: "Codex".into(),
                windows: vec![
                    window(WindowKind::Native, Some("com.example.Notes")),
                    window(WindowKind::Native, None),
                    window(WindowKind::Browser, Some("calendar")),
                ],
                current: None,
                remembered: false,
            }),
            ..request(1)
        };
        let mut screen = OwnScreen::new(|app| format!("the name of {app}"));
        screen.ask_for_apps(AsksForApps::Everything);
        assert_eq!(
            screen.requests(std::slice::from_ref(&asks)),
            vec![HostMessage::AskForApp {
                asker: "the name of com.example.App".into(),
                apps: BTreeMap::from([(
                    "com.example.Notes".into(),
                    "the name of com.example.Notes".into(),
                )]),
                offers: vec![],
                for_a_shell: false,
                request: Some(Box::new(asks)),
            }]
        );
    }

    /// A request to record the desktop, and what it may share.
    fn cast(id: u32) -> (PortalRequest, Vec<CastOffer>) {
        let request = PortalRequest {
            kind: PortalKind::ScreenCast(ScreenCastDialog {
                multiple: false,
                sources: vec![],
                region: false,
                browser_windows: true,
                desk: None,
            }),
            ..request(id)
        };
        let offer = CastOffer {
            pick: CastPick::Monitor {
                name: "DP-1".into(),
            },
            title: "Dell U2720Q".into(),
            app: None,
            picture: None,
        };
        (request, vec![offer])
    }

    #[test]
    fn it_asks_what_to_share_once_the_pictures_are_drawn() {
        let mut screen = screen();
        let (request, offers) = cast(1);
        assert_eq!(screen.requests(std::slice::from_ref(&request)), vec![]);
        assert_eq!(screen.wants_offers(), None, "a shell may answer it");
        assert_eq!(screen.ask_for_apps(AsksForApps::Everything), vec![]);
        assert_eq!(screen.wants_offers().map(|(id, _)| id), Some(1));
        assert_eq!(screen.wants_offers(), None, "they are being drawn");
        assert_eq!(screen.offer(2, vec![]), vec![], "not this request's");
        assert_eq!(
            screen.offer(1, offers.clone()),
            vec![HostMessage::AskForApp {
                asker: "Call".into(),
                apps: BTreeMap::new(),
                offers,
                for_a_shell: false,
                request: Some(Box::new(request)),
            }]
        );
        assert_eq!(screen.wants_offers(), None);
    }

    #[test]
    fn it_drops_pictures_drawn_for_a_request_that_is_gone() {
        let mut screen = screen();
        screen.ask_for_apps(AsksForApps::Everything);
        screen.requests(&[cast(1).0]);
        screen.wants_offers();
        screen.requests(&[cast(2).0]);
        assert_eq!(screen.wants_offers().map(|(id, _)| id), Some(2));
        assert_eq!(screen.offer(1, cast(1).1), vec![]);
        assert_eq!(screen.offer(2, cast(2).1).len(), 1);
    }

    #[test]
    fn it_asks_only_which_files_when_a_shell_may_answer_the_rest() {
        let mut screen = screen();
        assert_eq!(screen.requests(&[request(1), picks_files(2)]), vec![]);
        assert_eq!(
            screen.ask_for_apps(AsksForApps::Files),
            vec![asks(Some(picks_files(2)))]
        );
        assert_eq!(
            screen.ask_for_apps(AsksForApps::Everything),
            vec![asks(Some(request(1)))]
        );
    }

    #[test]
    fn it_leaves_applications_to_a_shell_that_may_answer() {
        let mut screen = screen();
        assert_eq!(screen.requests(&[request(1)]), vec![]);
        assert_eq!(
            screen.ask_for_apps(AsksForApps::Everything),
            vec![asks(Some(request(1)))]
        );
        assert_eq!(screen.ask_for_apps(AsksForApps::Nothing), vec![asks(None)]);
    }

    #[test]
    fn it_asks_which_files_an_application_may_use() {
        let mut screen = screen();
        screen.ask_for_apps(AsksForApps::Everything);
        assert_eq!(
            screen.requests(&[picks_files(1)]),
            vec![asks(Some(picks_files(1)))]
        );
    }

    #[test]
    fn it_asks_for_a_shells_folder_before_an_application() {
        let mut screen = asking();
        let folder = FolderQuestion {
            name: "Harbor".into(),
            request: PortalRequest {
                app_id: "github:harbor/shell".into(),
                ..request(9)
            },
            home: "/home/ada".into(),
        };
        let asks_for_it = HostMessage::AskForApp {
            asker: "Harbor".into(),
            apps: BTreeMap::new(),
            offers: vec![],
            for_a_shell: true,
            request: Some(Box::new(folder.request.clone())),
        };
        assert_eq!(
            screen.ask_about_shell(Some(Question::Folder(Box::new(folder)))),
            vec![asks_about(None), asks_for_it.clone()]
        );
        assert_eq!(screen.locked(true), vec![asks(None)]);
        assert_eq!(screen.locked(false), vec![asks_for_it]);
        assert_eq!(
            screen.ask_about_shell(None),
            vec![asks_about(None), asks(Some(request(1)))]
        );
    }

    #[test]
    fn it_skips_what_it_has_no_dialog_for() {
        let mut screen = screen();
        screen.ask_for_apps(AsksForApps::Everything);
        let held = PortalRequest {
            kind: PortalKind::Inhibit(Inhibition {
                what: vec![Inhibited::Suspend],
                reason: None,
            }),
            ..request(1)
        };
        assert_eq!(
            screen.requests(&[held, request(2)]),
            vec![asks(Some(request(2)))]
        );
        // The picture is the shell's to draw, and this one is never told it.
        assert!(!draws(&PortalKind::Wallpaper(WallpaperDialog {
            path: "/a.png".into(),
            set_on: WallpaperTarget::Both,
        })));
    }

    #[test]
    fn a_question_about_a_shell_comes_first() {
        let mut screen = asking();
        assert_eq!(
            screen.ask_about_shell(Some(Question::Shell(question()))),
            vec![asks(None), asks_about(Some(question()))]
        );
        assert_eq!(
            screen.ask_about_shell(None),
            vec![asks_about(None), asks(Some(request(1)))]
        );
    }

    #[test]
    fn it_asks_nothing_while_the_desktop_is_locked() {
        let mut screen = asking();
        assert_eq!(screen.locked(true), vec![asks(None)]);
        assert_eq!(screen.answered(1, PortalAnswer::Access), None);
        assert_eq!(screen.locked(false), vec![asks(Some(request(1)))]);
    }

    #[test]
    fn an_answer_is_for_the_request_on_the_screen() {
        let screen = asking();
        assert_eq!(
            screen.answered(1, PortalAnswer::Access),
            Some(PortalAnswer::Access)
        );
        assert_eq!(screen.answered(2, PortalAnswer::Access), None);
    }

    #[test]
    fn an_answer_that_does_not_fit_refuses_the_application() {
        assert_eq!(
            asking().answered(1, PortalAnswer::Stop),
            Some(PortalAnswer::Refused)
        );
    }
}
