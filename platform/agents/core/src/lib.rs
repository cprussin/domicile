//! Agents, such as one connected through `domicile mcp`, asking to see and
//! use the desk, as `SystemRequest::Agent` describes.
//!
//! The shell asks the user with a [`PortalKind::Agent`] dialog: the whole
//! desk, or only some windows. An agent let in is listed as a
//! [`CapturingKind::Agent`], with what it did last, until its caller lets
//! go or the shell stops it. The shell's [`PortalAnswer::Change`] asks the
//! user again.
//!
//! An agent the user let reach the whole desk and asked to remember is let
//! in without asking, until forgotten. On a desk started with
//! `domicile --agents-full-control`, every agent is, since nobody may be
//! there to answer. Remembered agents are kept in
//! `$XDG_STATE_HOME/domicile/agents.json`.
//!
//! Domicile's own, not a portal's: no application asks over D-Bus. See
//! `docs/AGENTS.md`.

pub mod accessibility;
mod switching;

use std::collections::HashSet;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::channel;
use std::sync::{Arc, Mutex, OnceLock, Weak};
use std::thread;
use std::time::Duration;

use domicile_host::system::{
    AgentChanged, AgentLease, AgentStopped, AgentTold, AskingAgent, LetIn,
};
use domicile_protocol::{
    AgentAction, AgentDialog, AgentReach, AgentSession, AgentWindow, CapturingKind, ConnectedAgent,
    KnownAgents, ListedWindow, PortalAnswer, PortalKind, RememberedAgent, SystemError,
    SystemErrorKind, AGENT_ACTIONS,
};
use domicile_xdg::whole_file;
use serde::{Deserialize, Serialize};
use tracing::{debug, warn};

use domicile_portal::queue::{ask_noting, Queue};
use switching::Switch;

/// How long the user has to answer before the ask counts as canceled.
pub const PATIENCE: Duration = Duration::from_secs(60);

/// The app id an agent's dialog and session go under: none, since the agent
/// is not an application the desk knows. The shell names it by its body.
const NO_APP: &str = "";

/// The file beside `agents.json` that marks that the desk turned apps'
/// accessibility trees on. See [`switching`].
const ACCESSIBILITY_ON: &str = "accessibility-on-for-agents";

/// The windows open now, as `list-windows` lists them.
pub type OpenWindows = Arc<dyn Fn() -> Vec<ListedWindow> + Send + Sync>;

/// The time in milliseconds since the Unix epoch.
pub type Clock = Arc<dyn Fn() -> u64 + Send + Sync>;

/// Where remembered agents live, in Domicile's state directory
/// (`domicile_xdg::base_dirs::domicile_state`). `None` without one, and then
/// they last as long as the compositor.
pub fn path(domicile_state: Option<PathBuf>) -> Option<PathBuf> {
    domicile_state.map(|state| state.join("agents.json"))
}

/// Whether apps build accessibility trees: AT-SPI's `IsEnabled`, which Qt,
/// Firefox and others wait on before they expose anything. The door turns it
/// on while an agent is in, so the agent can read those apps as text, and for
/// good once a login form needs it ([`Door::keep_accessible`]).
pub struct Accessibility {
    pub enabled: Box<dyn Fn() -> bool + Send + Sync>,
    pub enable: Box<dyn Fn(bool) + Send + Sync>,
}

/// The target of the line for each agent let in without asking, which the
/// compositor shows at any levels.
pub const UNASKED: &str = "domicile::agents::unasked";

/// Every agent the desk lets in: those in now, and those remembered.
pub struct Door {
    queue: Arc<Queue>,
    clock: Clock,
    patience: Duration,
    remembered: Mutex<Remembered>,
    /// Each agent in now, by its session's id, oldest first.
    connected: Mutex<Vec<(u32, Arc<Mutex<AgentSession>>)>>,
    /// Agents the user stopped since they last answered its dialog: each
    /// asks next time, remembered or not, so a stop holds until they say.
    stopped: Mutex<HashSet<AskingAgent>>,
    /// `domicile --agents-full-control`: every agent not stopped is let reach
    /// the whole desk without the dialog, until the user stops any agent.
    full_control: FullControl,
    /// Sessions full control let in without asking: a stop that ends it
    /// stops them too, since the user never let them in.
    unasked: Mutex<HashSet<u32>>,
    /// Apps' accessibility trees, on while any agent is in, or for good once
    /// kept on.
    accessibility: Switch,
    /// Whether scripts come in to drive pages over DevTools: the config's
    /// `agents.debugging`.
    debugging: AtomicBool,
    /// Each session in to do so. A subset of `connected`.
    scripts: Mutex<HashSet<u32>>,
    /// Told each session that ends, so its seat goes with it.
    gone: OnceLock<Box<dyn Fn(u32) + Send + Sync>>,
    /// Told when the first agent comes in, and when the last one leaves.
    any_in: OnceLock<Box<dyn Fn(bool) + Send + Sync>>,
}

impl Door {
    /// Agents asked about through `queue`, given `patience` to answer, and
    /// remembered at `path`. `clock` times their actions. `accessibility` is
    /// on while any is in.
    pub fn new(
        queue: Arc<Queue>,
        path: Option<PathBuf>,
        clock: Clock,
        patience: Duration,
        accessibility: Accessibility,
    ) -> Arc<Door> {
        let mark = path
            .as_deref()
            .map(|agents| agents.with_file_name(ACCESSIBILITY_ON));
        Arc::new(Door {
            queue,
            clock,
            patience,
            remembered: Mutex::new(Remembered::load(path)),
            connected: Mutex::new(Vec::new()),
            stopped: Mutex::new(HashSet::new()),
            full_control: FullControl::default(),
            unasked: Mutex::new(HashSet::new()),
            accessibility: Switch::new(accessibility, mark),
            debugging: AtomicBool::new(false),
            scripts: Mutex::new(HashSet::new()),
            gone: OnceLock::new(),
            any_in: OnceLock::new(),
        })
    }

    /// Lets every agent that asks reach the whole desk without the dialog,
    /// as remembered ones are, though none is remembered for it. The first
    /// stop of any agent ends it, telling `ended`: an agent can name itself
    /// anything, so a stop that held only against its name would not hold.
    /// Set once, at startup, from the command line that started the desk:
    /// nothing an agent or a request sends turns it on.
    pub fn give_full_control(&self, ended: impl Fn() + Send + Sync + 'static) {
        self.full_control.give(ended);
    }

    /// Whether agents have full control: given it, and no agent stopped since.
    pub fn has_full_control(&self) -> bool {
        self.full_control.has()
    }

    /// Tells `gone` each agent session that ends. Set once, at startup.
    pub fn when_gone(&self, gone: impl Fn(u32) + Send + Sync + 'static) {
        if self.gone.set(Box::new(gone)).is_err() {
            panic!("the door is told where agents go once");
        }
    }

    /// Tells `any` when the first agent comes in, and when the last one
    /// leaves. Set once, at startup.
    pub fn when_any_in(&self, any: impl Fn(bool) + Send + Sync + 'static) {
        if self.any_in.set(Box::new(any)).is_err() {
            panic!("the door is told where agents being in goes once");
        }
    }

    /// Tells whoever listens whether any agent is in. Called holding
    /// `connected`, so each is told in the order it happened.
    fn say_any_in(&self, any: bool) {
        if let Some(told) = self.any_in.get() {
            told(any);
        }
    }

    /// Lets scripts in to drive pages over DevTools when `on`, and stops
    /// those in when not. Off until told.
    pub fn allow_debugging(&self, on: bool) {
        self.debugging.store(on, Ordering::SeqCst);
        if !on {
            // Copied out of the lock: each stop drops a lease, which takes it.
            let scripts: Vec<u32> = self.scripts.lock().unwrap().iter().copied().collect();
            for session in scripts {
                self.queue.answer(session, PortalAnswer::Stop);
            }
        }
    }

    /// Lets `agent` in: at once when it is remembered, by its sign-in too if
    /// it has one, else when the user
    /// allows it, offering `windows` but private browser windows. Blocks
    /// until the user answers, or the patience passes. One `debugging` is
    /// refused unasked unless [`Door::allow_debugging`] allows it.
    /// The shell reads `pass`, and may answer for a user who agreed to this
    /// agent already; the door makes nothing of it.
    pub fn let_in(
        self: &Arc<Self>,
        agent: AskingAgent,
        debugging: bool,
        pass: Option<String>,
        windows: OpenWindows,
        told: AgentTold,
    ) -> Result<LetIn, SystemError> {
        if debugging && !self.debugging.load(Ordering::SeqCst) {
            return Err(no_debugging());
        }
        let stopped = self.stopped.lock().unwrap().contains(&agent);
        let remembered = !stopped && self.remembered.lock().unwrap().has(&agent);
        let full_control = !stopped && self.full_control.has();
        let (reach, remember) = if remembered {
            (AgentReach::Desk, true)
        } else if full_control {
            warn!(target: UNASKED, agent = %agent.name, "an agent was given full control without asking (--agents-full-control)");
            (AgentReach::Desk, false)
        } else {
            let offered = offered(windows());
            let kind = PortalKind::Agent(AgentDialog {
                agent: agent.name.clone(),
                windows: offered.clone(),
                current: None,
                remembered: false,
                pass,
            });
            match asked(&self.queue, kind, self.patience) {
                Some(PortalAnswer::Agent { reach, remember }) => {
                    let reach = offered_only(reach, &offered)?;
                    self.stopped.lock().unwrap().remove(&agent);
                    (reach, remember)
                }
                Some(PortalAnswer::Canceled) => {
                    return Err(canceled("the user did not let it in"))
                }
                Some(PortalAnswer::Refused) => return Err(canceled(
                    "nobody answered: the shell did not show the dialog, or the user left it for a minute",
                )),
                None => {
                    return Err(SystemError {
                        kind: SystemErrorKind::Other,
                        message: "no shell is running to ask the user".into(),
                    })
                }
                answer => unreachable!("the queue gives an agent's dialog no {answer:?}"),
            }
        };
        if remember {
            self.remembered.lock().unwrap().used(&agent, (self.clock)());
        }
        debug!(agent = %agent.name, ?reach, remembered, "an agent was let in");
        let session = Arc::new(Mutex::new(AgentSession {
            agent: agent.name.clone(),
            reach: reach.clone(),
            actions: Vec::new(),
        }));
        let listed = Arc::new(OnceLock::new());
        let control = Controls {
            door: Arc::downgrade(self),
            listed: listed.clone(),
            agent,
            session: session.clone(),
            windows,
            stopped: Mutex::new(Some(told.stopped)),
            changed: Arc::new(told.changed),
            changing: Arc::new(AtomicBool::new(false)),
        };
        let id = self.queue.begin_controlled(
            NO_APP.into(),
            CapturingKind::Agent(session.lock().unwrap().clone()),
            move |answer| control.take(answer),
        );
        listed.set(id).expect("a session is listed once");
        if full_control && !remembered {
            // Checked again under the lock: a stop that ended full control
            // since took `unasked` without this session, so it goes now.
            let mut unasked = self.unasked.lock().unwrap();
            if self.full_control.has() {
                unasked.insert(id);
            } else {
                drop(unasked);
                self.queue.answer(id, PortalAnswer::Stop);
            }
        }
        let (done, on) = channel();
        {
            // Asked under the lock, so it comes in order with a lease's drop.
            let mut connected = self.connected.lock().unwrap();
            connected.push((id, Arc::clone(&session)));
            if connected.len() == 1 {
                self.say_any_in(true);
            }
            self.accessibility.on(done);
        }
        // The agent's first read needs the trees.
        on.recv().expect("the switch answers each ask");
        let let_in = LetIn {
            reach,
            session: id,
            lease: Box::new(Lease {
                id,
                door: Arc::clone(self),
                session,
            }),
        };
        if debugging {
            self.scripts.lock().unwrap().insert(id);
            // It may have been turned off while the user decided, before
            // `scripts` listed this one.
            if !self.debugging.load(Ordering::SeqCst) {
                return Err(no_debugging());
            }
        }
        Ok(let_in)
    }

    /// Turns apps' accessibility trees on until the desktop ends, agents in
    /// or not. Answers whether they were off, so apps are only now building
    /// theirs.
    pub fn keep_accessible(&self) -> bool {
        self.accessibility.keep()
    }

    /// The agents in now, and those remembered.
    pub fn known(&self) -> KnownAgents {
        KnownAgents {
            connected: self
                .connected
                .lock()
                .unwrap()
                .iter()
                .map(|(id, session)| {
                    let session = session.lock().unwrap();
                    ConnectedAgent {
                        session: *id,
                        agent: session.agent.clone(),
                        reach: session.reach.clone(),
                    }
                })
                .collect(),
            remembered: self.remembered.lock().unwrap().listed(),
        }
    }

    /// Ends agent session `session`, as the shell's stop does.
    pub fn stop(&self, session: u32) -> Result<(), SystemError> {
        let known = self
            .connected
            .lock()
            .unwrap()
            .iter()
            .any(|(id, _)| *id == session);
        if !known {
            return Err(SystemError {
                kind: SystemErrorKind::NotFound,
                message: format!("no agent is in as session {session}"),
            });
        }
        // Outside the lock: the stop drops the lease, which takes it off.
        self.queue.answer(session, PortalAnswer::Stop);
        Ok(())
    }

    /// Makes every agent named `agent` ask again next time.
    pub fn forget(&self, agent: &str) {
        self.remembered
            .lock()
            .unwrap()
            .forget(|kept| kept.name == agent);
    }

    /// Asks the user again what agent session `id` may reach, unless they
    /// are being asked already.
    fn change(self: Arc<Self>, id: u32, controls: &Controls) {
        if controls.changing.swap(true, Ordering::SeqCst) {
            return;
        }
        let (agent, session, windows, changed, changing) = (
            controls.agent.clone(),
            controls.session.clone(),
            controls.windows.clone(),
            controls.changed.clone(),
            controls.changing.clone(),
        );
        thread::spawn(move || {
            let offered = offered(windows());
            let current = session.lock().unwrap().reach.clone();
            let remembered = self.remembered.lock().unwrap().has(&agent);
            let kind = PortalKind::Agent(AgentDialog {
                agent: agent.name.clone(),
                windows: offered.clone(),
                current: Some(current),
                remembered,
                pass: None,
            });
            let answer = asked(&self.queue, kind, self.patience);
            changing.store(false, Ordering::SeqCst);
            // Canceled or unanswered, it keeps what it has.
            let Some(PortalAnswer::Agent { reach, remember }) = answer else {
                return;
            };
            let reach = match offered_only(reach, &offered) {
                Ok(reach) => reach,
                Err(why) => {
                    warn!(agent = %agent.name, %why.message, "the shell changed an agent to a window it did not offer");
                    return;
                }
            };
            {
                let mut remembered = self.remembered.lock().unwrap();
                if remember {
                    remembered.used(&agent, (self.clock)());
                } else {
                    remembered.forget(|kept| *kept == agent);
                }
            }
            let listed = {
                let mut session = session.lock().unwrap();
                session.reach = reach.clone();
                session.clone()
            };
            // Gone already when the agent left meanwhile.
            if self
                .queue
                .revise_session(id, move |kind| *kind = CapturingKind::Agent(listed))
                .is_ok()
            {
                debug!(agent = %agent.name, ?reach, "an agent's reach was changed");
                changed(reach);
            }
        });
    }
}

/// What an agent's session takes from the shell.
struct Controls {
    door: Weak<Door>,
    /// The session's id, once listed.
    listed: Arc<OnceLock<u32>>,
    agent: AskingAgent,
    session: Arc<Mutex<AgentSession>>,
    windows: OpenWindows,
    stopped: Mutex<Option<AgentStopped>>,
    changed: Arc<AgentChanged>,
    /// Whether the user is being asked to change it now.
    changing: Arc<AtomicBool>,
}

impl Controls {
    /// The shell's stop or change.
    fn take(&self, answer: &PortalAnswer) {
        match answer {
            PortalAnswer::Stop => {
                if let Some(door) = self.door.upgrade() {
                    door.stopped.lock().unwrap().insert(self.agent.clone());
                    if door.full_control.end() {
                        warn!(agent = %self.agent.name, "an agent was stopped, so agents no longer have full control: each asks again, and those let in without asking are stopped");
                        let own = self.listed.get().copied();
                        let unasked = std::mem::take(&mut *door.unasked.lock().unwrap());
                        // Outside the lock: each stop comes back through here.
                        for id in unasked.into_iter().filter(|id| Some(*id) != own) {
                            door.queue.answer(id, PortalAnswer::Stop);
                        }
                    }
                }
                if let Some(stopped) = self.stopped.lock().unwrap().take() {
                    stopped();
                }
            }
            PortalAnswer::Change => {
                if let (Some(door), Some(id)) = (self.door.upgrade(), self.listed.get()) {
                    door.change(*id, self);
                }
            }
            answer => unreachable!("the queue gives an agent's session no {answer:?}"),
        }
    }
}

/// `domicile --agents-full-control`, until the first stop of an agent.
#[derive(Default)]
struct FullControl {
    on: AtomicBool,
    /// Told once when a stop ends it.
    ended: OnceLock<Box<dyn Fn() + Send + Sync>>,
}

impl FullControl {
    fn give(&self, ended: impl Fn() + Send + Sync + 'static) {
        if self.ended.set(Box::new(ended)).is_err() {
            panic!("agents are given full control once");
        }
        self.on.store(true, Ordering::SeqCst);
    }

    fn has(&self) -> bool {
        self.on.load(Ordering::SeqCst)
    }

    /// Ends it, telling `ended`. Whether it was on.
    fn end(&self) -> bool {
        let was = self.on.swap(false, Ordering::SeqCst);
        if was {
            if let Some(ended) = self.ended.get() {
                ended();
            }
        }
        was
    }
}

/// `open` but private browser windows, as a dialog offers them.
fn offered(open: Vec<ListedWindow>) -> Vec<AgentWindow> {
    open.into_iter()
        .filter(|window| !window.private)
        .map(|window| AgentWindow {
            id: window.id,
            kind: window.kind,
            title: window.title,
            app: window.app,
        })
        .collect()
}

/// Puts `kind` to the shell and waits for its answer, withdrawing it after
/// `patience`, which answers [`PortalAnswer::Refused`]. `None` when no shell
/// listens, so nobody was asked.
fn asked(queue: &Arc<Queue>, kind: PortalKind, patience: Duration) -> Option<PortalAnswer> {
    let (answered, answer) = channel();
    let asking = Arc::clone(queue);
    let (submitted, id) = channel();
    thread::spawn(move || {
        let mut queued = false;
        let answer = zbus::block_on(ask_noting(&asking, NO_APP.into(), "", kind, |asked| {
            queued = true;
            let _ = submitted.send(asked);
        }));
        let _ = answered.send(queued.then_some(answer));
    });
    match answer.recv_timeout(patience) {
        Ok(answer) => answer,
        Err(_) => {
            // Answered meanwhile, the withdrawal is dropped and the answer
            // stands.
            if let Ok(id) = id.try_recv() {
                queue.withdraw(id);
            }
            answer.recv().unwrap_or(Some(PortalAnswer::Refused))
        }
    }
}

/// `reach` with each window the dialog offered as offered, or why it is not
/// one the dialog offered.
fn offered_only(reach: AgentReach, offered: &[AgentWindow]) -> Result<AgentReach, SystemError> {
    match reach {
        AgentReach::Desk => Ok(AgentReach::Desk),
        AgentReach::Windows { windows } => windows
            .into_iter()
            .map(|picked| {
                offered
                    .iter()
                    .find(|window| window.id == picked.id)
                    .cloned()
                    .ok_or_else(|| SystemError {
                        kind: SystemErrorKind::InvalidInput,
                        message: format!("the shell picked {}, which was not offered", picked.id),
                    })
            })
            .collect::<Result<_, _>>()
            .map(|windows| AgentReach::Windows { windows }),
    }
}

/// Why a script is refused while the config doesn't let one in.
fn no_debugging() -> SystemError {
    SystemError {
        kind: SystemErrorKind::Other,
        message: "agents.debugging is off in the config, so no script drives this desktop's pages"
            .into(),
    }
}

fn canceled(why: &str) -> SystemError {
    SystemError {
        kind: SystemErrorKind::Canceled,
        message: why.into(),
    }
}

/// An agent's listing, which ends when dropped.
struct Lease {
    id: u32,
    door: Arc<Door>,
    session: Arc<Mutex<AgentSession>>,
}

impl AgentLease for Lease {
    fn did(&self, said: String) {
        let mut session = self.session.lock().unwrap();
        session.actions.insert(
            0,
            AgentAction {
                said,
                at_ms: (self.door.clock)(),
            },
        );
        session.actions.truncate(AGENT_ACTIONS);
        let listed = session.clone();
        // Gone already when the shell stopped it meanwhile.
        let _ = self.door.queue.revise_session(self.id, move |kind| {
            *kind = CapturingKind::Agent(listed);
        });
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        let mut connected = self.door.connected.lock().unwrap();
        connected.retain(|(id, _)| *id != self.id);
        self.door.unasked.lock().unwrap().remove(&self.id);
        self.door.scripts.lock().unwrap().remove(&self.id);
        if connected.is_empty() {
            self.door.accessibility.off();
            self.door.say_any_in(false);
        }
        drop(connected);
        self.door.queue.end(self.id);
        if let Some(gone) = self.door.gone.get() {
            gone(self.id);
        }
    }
}

/// The agents let in without asking, as kept on disk.
struct Remembered {
    path: Option<PathBuf>,
    /// Most recently used first.
    agents: Vec<KeptAgent>,
}

/// `agents.json`.
#[derive(Default, Serialize, Deserialize)]
struct Kept {
    agents: Vec<KeptAgent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct KeptAgent {
    #[serde(flatten)]
    agent: RememberedAgent,
    /// The sign-in it comes by; none for one on this computer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    sign_in: Option<String>,
}

impl KeptAgent {
    fn asking(&self) -> AskingAgent {
        AskingAgent {
            name: self.agent.agent.clone(),
            sign_in: self.sign_in.clone(),
        }
    }
}

impl Remembered {
    /// The agents remembered at `path`. A file that cannot be read is logged
    /// and read as none, so each agent asks again. One the disk failed to
    /// give is left alone too: it may read well next time.
    fn load(path: Option<PathBuf>) -> Remembered {
        let nobody = |path| Remembered {
            path,
            agents: Vec::new(),
        };
        let Some(path) = path else {
            return nobody(None);
        };
        let bytes = match whole_file::read(&path) {
            Ok(None) => return nobody(Some(path)),
            Ok(Some(bytes)) => bytes,
            Err(why) => {
                tracing::error!(%why, path = %path.display(), "remembered agents unreadable; each asks again, and changes last only until the desktop restarts");
                return nobody(None);
            }
        };
        match serde_json::from_slice::<Kept>(&bytes) {
            Ok(kept) => Remembered {
                path: Some(path),
                agents: kept.agents,
            },
            Err(why) => {
                tracing::error!(%why, path = %path.display(), "remembered agents unreadable; each asks again");
                nobody(Some(path))
            }
        }
    }

    fn has(&self, agent: &AskingAgent) -> bool {
        self.agents.iter().any(|kept| kept.asking() == *agent)
    }

    /// Each name once, as last used: sign-ins may share one.
    fn listed(&self) -> Vec<RememberedAgent> {
        let mut named = HashSet::new();
        self.agents
            .iter()
            .map(|kept| &kept.agent)
            .filter(|kept| named.insert(&kept.agent))
            .cloned()
            .collect()
    }

    /// Remembers `agent`, as last used at `at_ms`.
    fn used(&mut self, agent: &AskingAgent, at_ms: u64) {
        self.agents.retain(|kept| kept.asking() != *agent);
        self.agents.insert(
            0,
            KeptAgent {
                agent: RememberedAgent {
                    agent: agent.name.clone(),
                    last_used_ms: at_ms,
                },
                sign_in: agent.sign_in.clone(),
            },
        );
        self.save();
    }

    fn forget(&mut self, forgotten: impl Fn(&AskingAgent) -> bool) {
        let before = self.agents.len();
        self.agents.retain(|kept| !forgotten(&kept.asking()));
        if self.agents.len() != before {
            self.save();
        }
    }

    /// Writes them. A failure is logged: they are still remembered while the
    /// compositor runs.
    fn save(&self) {
        if let Some(path) = &self.path {
            if let Err(why) = write(path, &self.agents) {
                tracing::error!(%why, path = %path.display(), "could not save the remembered agents");
            }
        }
    }
}

fn write(path: &Path, agents: &[KeptAgent]) -> io::Result<()> {
    let kept = Kept {
        agents: agents.to_vec(),
    };
    whole_file::write(path, &serde_json::to_vec(&kept)?)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::sync::mpsc::{channel, Receiver};

    use domicile_protocol::{Capturing, PortalRequest, WindowKind};

    use super::*;

    fn window(id: &str, private: bool) -> ListedWindow {
        ListedWindow {
            id: id.into(),
            kind: if private {
                WindowKind::Browser
            } else {
                WindowKind::Native
            },
            title: format!("{id}'s title"),
            app: None,
            pid: None,
            size: None,
            focused: false,
            urgent: false,
            held_by: None,
            focused_by: None,
            url: None,
            private,
            engine_id: None,
            views: Vec::new(),
        }
    }

    fn offered(id: &str) -> AgentWindow {
        AgentWindow {
            id: id.into(),
            kind: WindowKind::Native,
            title: format!("{id}'s title"),
            app: None,
        }
    }

    /// What a queue publishes: its dialogs and its sessions.
    type Published = Receiver<(Vec<PortalRequest>, Vec<Capturing>)>;

    /// A door whose queue a shell listens to, what it publishes, and its
    /// clock's time.
    struct Desk {
        door: Arc<Door>,
        queue: Arc<Queue>,
        published: Published,
        /// Each time the door switched apps' accessibility trees on or off.
        switched: Receiver<bool>,
    }

    fn desk(path: Option<PathBuf>, patience: Duration) -> Desk {
        desk_accessible(path, patience, &Arc::new(AtomicBool::new(false)))
    }

    /// [`desk`], whose apps build accessibility trees while `accessible`.
    fn desk_accessible(
        path: Option<PathBuf>,
        patience: Duration,
        accessible: &Arc<AtomicBool>,
    ) -> Desk {
        let (reads, writes) = (Arc::clone(accessible), Arc::clone(accessible));
        let (switching, switched) = channel();
        let accessibility = Accessibility {
            enabled: Box::new(move || reads.load(Ordering::SeqCst)),
            enable: Box::new(move |on| {
                writes.store(on, Ordering::SeqCst);
                let _ = switching.send(on);
            }),
        };
        let mut desk = desk_switching(path, patience, accessibility);
        desk.switched = switched;
        desk
    }

    /// [`desk`], whose door switches `accessibility`.
    fn desk_switching(
        path: Option<PathBuf>,
        patience: Duration,
        accessibility: Accessibility,
    ) -> Desk {
        let queue = Arc::new(Queue::default());
        let (publish, published) = channel();
        queue.listen(
            move |items, capturing| {
                let _ = publish.send((items, capturing));
            },
            |_| true,
            |_| None,
        );
        Desk {
            door: Door::new(queue.clone(), path, Arc::new(|| 7), patience, accessibility),
            queue,
            published,
            switched: channel().1,
        }
    }

    /// What the caller of a let-in heard: the stop and each change.
    struct Heard {
        stopped: Receiver<()>,
        changed: Receiver<AgentReach>,
    }

    fn told() -> (AgentTold, Heard) {
        let (stop, stopped) = channel();
        let (change, changed) = channel();
        let change = Mutex::new(change);
        (
            AgentTold {
                stopped: Box::new(move || stop.send(()).expect("the test listens")),
                changed: Box::new(move |reach| {
                    let _ = change.lock().unwrap().send(reach);
                }),
            },
            Heard { stopped, changed },
        )
    }

    /// The next dialog `desk` publishes.
    fn next_dialog(desk: &Desk) -> PortalRequest {
        loop {
            let (items, _) = desk.published.recv().expect("the dialog is published");
            if let Some(request) = items.into_iter().next() {
                break request;
            }
        }
    }

    /// The sessions `desk` published last.
    fn sessions(desk: &Desk) -> Vec<Capturing> {
        desk.published
            .try_iter()
            .last()
            .expect("the queue was published")
            .1
    }

    /// Lets `agent` in on a thread with `open` windows, and answers its
    /// dialog with `answer` once it is up.
    fn let_in_answering(
        desk: &Desk,
        open: Vec<ListedWindow>,
        answer: impl FnOnce(&PortalRequest) -> PortalAnswer,
    ) -> (Result<LetIn, SystemError>, Heard) {
        let_in_as(desk, false, open, answer)
    }

    /// [`let_in_answering`], `debugging` or not.
    fn let_in_as(
        desk: &Desk,
        debugging: bool,
        open: Vec<ListedWindow>,
        answer: impl FnOnce(&PortalRequest) -> PortalAnswer,
    ) -> (Result<LetIn, SystemError>, Heard) {
        let (told, heard) = told();
        let door = Arc::clone(&desk.door);
        let letting = thread::spawn(move || {
            door.let_in(
                "Claude Code".into(),
                debugging,
                Some("shown to the shell".into()),
                Arc::new(move || open.clone()),
                told,
            )
        });
        let request = next_dialog(desk);
        desk.queue.answer(request.id, answer(&request));
        (letting.join().expect("letting in does not panic"), heard)
    }

    fn allow(reach: AgentReach) -> PortalAnswer {
        PortalAnswer::Agent {
            reach,
            remember: false,
        }
    }

    #[test]
    fn the_dialog_offers_every_window_but_private_ones() {
        let desk = desk(None, PATIENCE);
        let (let_in, _) = let_in_answering(
            &desk,
            vec![window("a", false), window("b", true), window("c", false)],
            |request| {
                assert_eq!(
                    request.kind,
                    PortalKind::Agent(AgentDialog {
                        agent: "Claude Code".into(),
                        windows: vec![offered("a"), offered("c")],
                        current: None,
                        remembered: false,
                        pass: Some("shown to the shell".into()),
                    })
                );
                PortalAnswer::Canceled
            },
        );
        assert_eq!(
            let_in.err().map(|error| error.kind),
            Some(SystemErrorKind::Canceled)
        );
    }

    #[test]
    fn an_agent_let_in_is_listed_with_what_it_did_until_its_lease_drops() {
        let desk = desk(None, PATIENCE);
        let (let_in, _) = let_in_answering(&desk, vec![window("a", false)], |_| {
            allow(AgentReach::Windows {
                windows: vec![offered("a")],
            })
        });
        let let_in = let_in.expect("the user let it in");
        assert_eq!(
            let_in.reach,
            AgentReach::Windows {
                windows: vec![offered("a")]
            }
        );
        let_in.lease.did("Clicked \"Save\" in Notes".into());
        assert_eq!(
            sessions(&desk)[0].kind,
            CapturingKind::Agent(AgentSession {
                agent: "Claude Code".into(),
                reach: let_in.reach.clone(),
                actions: vec![AgentAction {
                    said: "Clicked \"Save\" in Notes".into(),
                    at_ms: 7,
                }],
            })
        );
        assert_eq!(desk.door.known().connected.len(), 1);
        drop(let_in.lease);
        assert!(sessions(&desk).is_empty());
        assert!(desk.door.known().connected.is_empty());
    }

    /// How long a test waits for what another thread does.
    const SOON: Duration = Duration::from_secs(20);

    #[test]
    fn apps_build_accessibility_trees_while_an_agent_is_in() {
        let desk = desk(None, PATIENCE);
        let (first, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        assert_eq!(desk.switched.try_recv(), Ok(true), "on once it is in");
        let (second, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        drop(first.expect("let in").lease);
        let (third, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        assert!(desk.switched.try_recv().is_err(), "one agent is in still");
        drop(second.expect("let in").lease);
        drop(third.expect("let in").lease);
        assert_eq!(desk.switched.recv_timeout(SOON), Ok(false));
    }

    #[test]
    fn the_first_agent_in_and_the_last_one_out_are_told() {
        let desk = desk(None, PATIENCE);
        let (tell, told) = channel();
        desk.door
            .when_any_in(move |any| tell.send(any).expect("the test listens"));
        let (first, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        let (second, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        assert_eq!(told.try_iter().collect::<Vec<_>>(), [true]);
        drop(first.expect("let in").lease);
        assert_eq!(told.try_iter().next(), None, "one agent is in still");
        drop(second.expect("let in").lease);
        assert_eq!(told.try_iter().collect::<Vec<_>>(), [false]);
    }

    /// Lets an agent in and out of `desk`, which leaves accessibility alone.
    fn stays_as_it_is_after_an_agent(desk: Desk) {
        let (let_in, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        drop(let_in.expect("let in").lease);
        // The door is done switching once it is gone.
        drop(desk.door);
        assert_eq!(desk.switched.iter().next(), None);
    }

    #[test]
    fn accessibility_the_user_turned_on_stays_on_after_the_agents() {
        let desk = desk_accessible(None, PATIENCE, &Arc::new(AtomicBool::new(true)));
        stays_as_it_is_after_an_agent(desk);
    }

    #[test]
    fn accessibility_kept_on_stays_on_after_the_agents() {
        let desk = desk(None, PATIENCE);
        assert!(desk.door.keep_accessible(), "it was off");
        assert_eq!(desk.switched.try_recv(), Ok(true), "on once it answers");
        assert!(!desk.door.keep_accessible(), "it is on already");
        stays_as_it_is_after_an_agent(desk);
    }

    #[test]
    fn stopping_the_last_agent_does_not_wait_for_accessibility() {
        let (answer, answered) = channel::<()>();
        let answered = Mutex::new(answered);
        let desk = desk_switching(
            None,
            PATIENCE,
            Accessibility {
                enabled: Box::new(|| false),
                enable: Box::new(move |on| {
                    if !on {
                        let _ = answered.lock().unwrap().recv();
                    }
                }),
            },
        );
        let (let_in, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        let lease = let_in.expect("let in").lease;
        let (stopped, stopping) = channel();
        let door = Arc::clone(&desk.door);
        thread::spawn(move || {
            drop(lease);
            let _ = stopped.send(door.known().connected);
        });
        assert_eq!(stopping.recv_timeout(SOON), Ok(vec![]));
        drop(answer);
    }

    #[test]
    fn accessibility_left_on_by_a_compositor_that_died_goes_off() {
        let (living, state) = (tempdir(), tempdir());
        let path = || Some(state.path().join("agents.json"));
        let accessible = Arc::new(AtomicBool::new(false));
        let desk = desk_accessible(
            Some(living.path().join("agents.json")),
            PATIENCE,
            &accessible,
        );
        let (let_in, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        // What its death would leave: the file, which nothing has locked.
        let left = |directory: &Path| directory.join(ACCESSIBILITY_ON);
        fs::copy(left(living.path()), left(state.path())).expect("it left a mark");

        let next = desk_accessible(path(), PATIENCE, &accessible);
        assert_eq!(next.switched.recv_timeout(SOON), Ok(false));

        // Turned off, it is the user's again.
        drop(next.door);
        assert_eq!(next.switched.iter().next(), None);
        accessible.store(true, Ordering::SeqCst);
        let last = desk_accessible(path(), PATIENCE, &accessible);
        drop(last.door);
        assert_eq!(last.switched.iter().next(), None);
        drop(let_in);
    }

    #[test]
    fn a_nested_desktop_leaves_on_the_accessibility_an_agent_of_the_outer_one_uses() {
        let state = tempdir();
        let path = || Some(state.path().join("agents.json"));
        let accessible = Arc::new(AtomicBool::new(false));
        let outer = desk_accessible(path(), PATIENCE, &accessible);
        let (let_in, _) = let_in_answering(&outer, vec![], |_| allow(AgentReach::Desk));

        let nested = desk_accessible(path(), PATIENCE, &accessible);
        drop(nested.door);
        assert_eq!(nested.switched.iter().next(), None);
        drop(let_in);
    }

    fn tempdir() -> tempfile::TempDir {
        tempfile::tempdir().expect("a temporary directory")
    }

    #[test]
    fn an_agent_lists_only_its_last_few_actions() {
        let desk = desk(None, PATIENCE);
        let (let_in, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        let let_in = let_in.expect("the user let it in");
        for done in 0..AGENT_ACTIONS + 2 {
            let_in.lease.did(format!("did {done}"));
        }
        let CapturingKind::Agent(session) = &sessions(&desk)[0].kind else {
            panic!("an agent's session is listed");
        };
        assert_eq!(session.actions.len(), AGENT_ACTIONS);
        assert_eq!(
            session.actions[0].said,
            format!("did {}", AGENT_ACTIONS + 1)
        );
    }

    #[test]
    fn the_shell_stopping_an_agent_tells_its_caller() {
        let desk = desk(None, PATIENCE);
        let (let_in, heard) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        let _let_in = let_in.expect("the user let it in");
        let id = sessions(&desk)[0].id;
        desk.queue.answer(id, PortalAnswer::Stop);
        assert_eq!(heard.stopped.try_recv(), Ok(()));
    }

    #[test]
    fn settings_stopping_an_agent_tells_its_caller() {
        let desk = desk(None, PATIENCE);
        let (let_in, heard) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        let _let_in = let_in.expect("the user let it in");
        let session = desk.door.known().connected[0].session;
        desk.door.stop(session).expect("it is in");
        assert_eq!(heard.stopped.try_recv(), Ok(()));
        assert_eq!(
            desk.door.stop(session + 1).err().map(|error| error.kind),
            Some(SystemErrorKind::NotFound)
        );
    }

    #[test]
    fn a_script_is_refused_unasked_until_debugging_is_allowed() {
        let desk = desk(None, PATIENCE);
        let (told, _) = told();
        let refused = desk
            .door
            .let_in("Playwright".into(), true, None, Arc::new(Vec::new), told)
            .err()
            .expect("the config lets no script in");
        assert!(refused.message.contains("agents.debugging"), "{refused:?}");
        assert!(desk.published.try_iter().all(|(items, _)| items.is_empty()));

        desk.door.allow_debugging(true);
        let (let_in, _) = let_in_as(&desk, true, vec![], |_| allow(AgentReach::Desk));
        assert!(let_in.is_ok());
    }

    #[test]
    fn full_control_lets_no_script_in_while_debugging_is_off() {
        let desk = desk(None, PATIENCE);
        desk.door.give_full_control(|| {});
        let (told, _) = told();
        let refused = desk
            .door
            .let_in("Playwright".into(), true, None, Arc::new(Vec::new), told);
        assert!(refused.is_err());
        assert_eq!(desk.door.known().connected, vec![]);
    }

    #[test]
    fn turning_debugging_off_stops_scripts_and_no_other_agent() {
        let desk = desk(None, PATIENCE);
        desk.door.allow_debugging(true);
        let (script, script_heard) = let_in_as(&desk, true, vec![], |_| allow(AgentReach::Desk));
        let (agent, agent_heard) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        let (_script, _agent) = (script.expect("it is in"), agent.expect("it is in"));

        desk.door.allow_debugging(false);

        assert_eq!(script_heard.stopped.try_recv(), Ok(()));
        assert!(agent_heard.stopped.try_recv().is_err());
    }

    #[test]
    fn a_script_let_in_after_debugging_turned_off_is_refused() {
        let desk = desk(None, PATIENCE);
        desk.door.allow_debugging(true);
        let (let_in, _) = let_in_as(&desk, true, vec![], |_| {
            desk.door.allow_debugging(false);
            allow(AgentReach::Desk)
        });
        assert!(let_in.is_err());
        assert_eq!(desk.door.known().connected, vec![]);
    }

    #[test]
    fn a_window_the_dialog_did_not_offer_is_refused() {
        let desk = desk(None, PATIENCE);
        let (let_in, _) = let_in_answering(&desk, vec![window("a", false)], |_| {
            allow(AgentReach::Windows {
                windows: vec![offered("z")],
            })
        });
        assert_eq!(
            let_in.err().map(|error| error.kind),
            Some(SystemErrorKind::InvalidInput)
        );
    }

    /// As between a compositor's restart and its shell's return.
    #[test]
    fn an_agent_with_no_shell_to_ask_the_user_is_not_canceled() {
        let door = Door::new(
            Arc::new(Queue::default()),
            None,
            Arc::new(|| 7),
            PATIENCE,
            Accessibility {
                enabled: Box::new(|| false),
                enable: Box::new(|_| ()),
            },
        );
        let (told_it, _) = told();
        let unasked = door.let_in(
            "Claude Code".into(),
            false,
            None,
            Arc::new(Vec::new),
            told_it,
        );
        assert_eq!(
            unasked.err().map(|error| error.kind),
            Some(SystemErrorKind::Other)
        );
    }

    #[test]
    fn a_dialog_nobody_answers_is_withdrawn_and_canceled() {
        let desk = desk(None, Duration::from_millis(50));
        let (told_it, _) = told();
        let refused = desk.door.let_in(
            "Claude Code".into(),
            false,
            None,
            Arc::new(Vec::new),
            told_it,
        );
        assert_eq!(
            refused.err().map(|error| error.kind),
            Some(SystemErrorKind::Canceled)
        );
        let (items, _) = desk
            .published
            .try_iter()
            .last()
            .expect("the queue was published");
        assert!(items.is_empty(), "{items:?}");
    }

    #[test]
    fn a_remembered_agent_comes_in_without_asking_until_forgotten() {
        let state = tempfile::tempdir().expect("a temporary directory");
        let path = state.path().join("domicile/agents.json");
        {
            let desk = desk(Some(path.clone()), PATIENCE);
            let (let_in, _) = let_in_answering(&desk, vec![], |_| PortalAnswer::Agent {
                reach: AgentReach::Desk,
                remember: true,
            });
            let_in.expect("the user let it in");
        }
        // A compositor started later reads it back.
        let desk = desk(Some(path.clone()), Duration::from_millis(50));
        assert_eq!(
            desk.door.known().remembered,
            vec![RememberedAgent {
                agent: "Claude Code".into(),
                last_used_ms: 7,
            }]
        );
        let (told_it, _) = told();
        let let_in = desk
            .door
            .let_in(
                "Claude Code".into(),
                false,
                None,
                Arc::new(Vec::new),
                told_it,
            )
            .expect("a remembered agent is let in");
        assert_eq!(let_in.reach, AgentReach::Desk);
        drop(let_in);

        desk.door.forget("Claude Code");

        assert!(desk.door.known().remembered.is_empty());
        let (told_it, _) = told();
        let asked = desk.door.let_in(
            "Claude Code".into(),
            false,
            None,
            Arc::new(Vec::new),
            told_it,
        );
        assert_eq!(
            asked.err().map(|error| error.kind),
            Some(SystemErrorKind::Canceled),
            "a forgotten agent asks again"
        );
        assert_eq!(
            fs::read_to_string(&path).expect("the file is kept"),
            r#"{"agents":[]}"#
        );
    }

    #[test]
    fn a_remembered_sign_in_lets_no_other_in_under_its_name() {
        let state = tempfile::tempdir().expect("a temporary directory");
        let path = state.path().join("agents.json");
        let by = |sign_in: Option<&str>| AskingAgent {
            name: "Claude (claude.ai)".into(),
            sign_in: sign_in.map(str::to_string),
        };
        fs::write(
            &path,
            r#"{"agents":[
                {"agent":"Claude (claude.ai)","last_used_ms":3,"sign_in":"a"},
                {"agent":"Claude (claude.ai)","last_used_ms":2,"sign_in":"b"},
                {"agent":"Claude Code","last_used_ms":1}
            ]}"#,
        )
        .expect("the file is written");
        let desk = desk(Some(path), Duration::from_millis(50));
        let let_in = |agent: AskingAgent| {
            let (told_it, _) = told();
            desk.door
                .let_in(agent, false, None, Arc::new(Vec::new), told_it)
                .map(|let_in| let_in.reach)
                .map_err(|error| error.kind)
        };
        let asked = Err(SystemErrorKind::Canceled);

        assert_eq!(let_in(by(Some("a"))), Ok(AgentReach::Desk));
        assert_eq!(let_in(by(Some("b"))), Ok(AgentReach::Desk));
        assert_eq!(let_in(by(Some("c"))), asked, "another sign-in");
        assert_eq!(let_in(by(None)), asked, "one on this computer");
        assert_eq!(
            let_in(AskingAgent {
                name: "Claude Code".into(),
                sign_in: Some("a".into()),
            }),
            asked,
            "a sign-in under the name of one on this computer"
        );

        let names = |desk: &Desk| -> Vec<String> {
            let remembered = desk.door.known().remembered;
            remembered.into_iter().map(|kept| kept.agent).collect()
        };
        assert_eq!(names(&desk), ["Claude (claude.ai)", "Claude Code"]);
        desk.door.forget("Claude (claude.ai)");
        assert_eq!(names(&desk), ["Claude Code"], "each sign-in of the name");
    }

    #[test]
    fn a_stopped_agent_asks_next_time_though_it_is_remembered() {
        let desk = desk(None, PATIENCE);
        let (let_in, heard) = let_in_answering(&desk, vec![], |_| PortalAnswer::Agent {
            reach: AgentReach::Desk,
            remember: true,
        });
        let let_in = let_in.expect("the user let it in");
        let session = desk.door.known().connected[0].session;
        desk.door.stop(session).expect("it is in");
        assert_eq!(heard.stopped.try_recv(), Ok(()));
        drop(let_in);

        // Still remembered, but the stop holds: it asks, and a refusal
        // leaves it asking.
        assert_eq!(desk.door.known().remembered.len(), 1);
        let (refused, _) = let_in_answering(&desk, vec![], |_| PortalAnswer::Canceled);
        assert_eq!(
            refused.err().map(|error| error.kind),
            Some(SystemErrorKind::Canceled)
        );
        let (let_in, _) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        drop(let_in.expect("the user let it in again"));

        // Once they let it in, it is remembered as before.
        let (told_it, _) = told();
        desk.door
            .let_in(
                "Claude Code".into(),
                false,
                None,
                Arc::new(Vec::new),
                told_it,
            )
            .expect("a remembered agent is let in without asking");
    }

    #[test]
    fn full_control_lets_every_agent_in_without_asking_or_remembering() {
        // No dialog is answered: one asked would be refused at once.
        let desk = desk(None, Duration::from_millis(50));
        desk.door.give_full_control(|| {});
        for agent in ["Claude Code", "Codex"] {
            let (told_it, _) = told();
            let let_in = desk
                .door
                .let_in(agent.into(), false, None, Arc::new(Vec::new), told_it)
                .expect("full control lets it in");
            assert_eq!(let_in.reach, AgentReach::Desk);
            drop(let_in);
        }
        assert!(desk.door.known().remembered.is_empty());
    }

    #[test]
    fn a_stop_that_ends_full_control_stops_the_agents_it_let_in() {
        let desk = desk(None, Duration::from_millis(50));
        desk.door.give_full_control(|| {});
        let (first_told, first_heard) = told();
        let _first = desk
            .door
            .let_in(
                "Claude Code".into(),
                false,
                None,
                Arc::new(Vec::new),
                first_told,
            )
            .expect("full control lets it in");
        let (second_told, second_heard) = told();
        let _second = desk
            .door
            .let_in("Codex".into(), false, None, Arc::new(Vec::new), second_told)
            .expect("full control lets it in");
        let first = desk.door.known().connected[0].session;
        desk.door.stop(first).expect("it is in");
        assert_eq!(first_heard.stopped.try_recv(), Ok(()));
        assert_eq!(second_heard.stopped.try_recv(), Ok(()));
    }

    #[test]
    fn a_stop_ends_full_control_so_every_agent_asks_again() {
        let desk = desk(None, Duration::from_millis(50));
        let (end, ended) = channel();
        desk.door
            .give_full_control(move || end.send(()).expect("the test listens"));
        let (told_it, heard) = told();
        let let_in = desk
            .door
            .let_in(
                "Claude Code".into(),
                false,
                None,
                Arc::new(Vec::new),
                told_it,
            )
            .expect("full control lets it in");
        let session = desk.door.known().connected[0].session;
        desk.door.stop(session).expect("it is in");
        assert_eq!(heard.stopped.try_recv(), Ok(()));
        assert_eq!(ended.try_recv(), Ok(()));
        assert!(!desk.door.has_full_control());
        drop(let_in);

        // Under its own name or another: it could name itself anything.
        for agent in ["Claude Code", "Claude Code 2"] {
            let (told_it, _) = told();
            assert_eq!(
                desk.door
                    .let_in(agent.into(), false, None, Arc::new(Vec::new), told_it)
                    .err()
                    .map(|error| error.kind),
                Some(SystemErrorKind::Canceled)
            );
        }
    }

    #[test]
    fn an_unreadable_file_remembers_nobody() {
        let state = tempfile::tempdir().expect("a temporary directory");
        let path = state.path().join("agents.json");
        fs::write(&path, "not json").expect("written");
        let desk = desk(Some(path), PATIENCE);
        assert!(desk.door.known().remembered.is_empty());
    }

    #[test]
    fn a_file_the_disk_fails_to_give_is_not_written_over() {
        let state = tempfile::tempdir().expect("a temporary directory");
        let path = state.path().join("agents.json");
        // Reading a directory fails, as reading a file on a bad disk does.
        fs::create_dir(&path).expect("made");
        let mut remembered = Remembered::load(Some(path.clone()));
        fs::remove_dir(&path).expect("removed");
        fs::write(&path, "readable again").expect("written");

        remembered.used(&"Claude".into(), 1);

        assert!(remembered.has(&"Claude".into()));
        assert_eq!(fs::read(&path).expect("read"), b"readable again");
    }

    #[test]
    fn changing_an_agent_asks_again_and_tells_its_caller() {
        let desk = desk(None, PATIENCE);
        let (let_in, heard) =
            let_in_answering(&desk, vec![window("a", false)], |_| allow(AgentReach::Desk));
        let _let_in = let_in.expect("the user let it in");
        let id = sessions(&desk)[0].id;

        desk.queue.answer(id, PortalAnswer::Change);

        let request = next_dialog(&desk);
        let PortalKind::Agent(dialog) = &request.kind else {
            panic!("an agent's dialog, not {:?}", request.kind);
        };
        assert_eq!(dialog.current, Some(AgentReach::Desk));
        let narrowed = AgentReach::Windows {
            windows: vec![offered("a")],
        };
        desk.queue.answer(request.id, allow(narrowed.clone()));
        assert_eq!(
            heard.changed.recv_timeout(Duration::from_secs(5)),
            Ok(narrowed.clone())
        );
        assert_eq!(desk.door.known().connected[0].reach, narrowed);
    }

    #[test]
    fn canceling_a_change_keeps_what_it_has() {
        let desk = desk(None, PATIENCE);
        let (let_in, heard) = let_in_answering(&desk, vec![], |_| allow(AgentReach::Desk));
        let _let_in = let_in.expect("the user let it in");
        let id = sessions(&desk)[0].id;

        desk.queue.answer(id, PortalAnswer::Change);
        let request = next_dialog(&desk);
        desk.queue.answer(request.id, PortalAnswer::Canceled);

        assert!(heard
            .changed
            .recv_timeout(Duration::from_millis(200))
            .is_err());
        assert_eq!(desk.door.known().connected[0].reach, AgentReach::Desk);
    }

    #[test]
    fn narrowing_a_remembered_agent_forgets_it() {
        let desk = desk(None, PATIENCE);
        let (let_in, heard) =
            let_in_answering(&desk, vec![window("a", false)], |_| PortalAnswer::Agent {
                reach: AgentReach::Desk,
                remember: true,
            });
        let _let_in = let_in.expect("the user let it in");
        let id = sessions(&desk)[0].id;

        desk.queue.answer(id, PortalAnswer::Change);
        let request = next_dialog(&desk);
        let PortalKind::Agent(dialog) = &request.kind else {
            panic!("an agent's dialog");
        };
        assert!(dialog.remembered);
        desk.queue.answer(
            request.id,
            allow(AgentReach::Windows {
                windows: vec![offered("a")],
            }),
        );
        heard
            .changed
            .recv_timeout(Duration::from_secs(5))
            .expect("the change is told");

        assert!(desk.door.known().remembered.is_empty());
    }
}
