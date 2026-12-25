//! Walks each drive mounted in the home on a thread of its own.
//!
//! Reading an NFS share or an sshfs mount that has stopped answering blocks
//! for good, so the index thread never reads one. A drive's thread reads it
//! and watches it, and tells the index what it finds. One that doesn't answer
//! holds back only its own files. See [`domicile_host::home_drives`].

use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;
use std::thread;

use domicile_config::Omit;
use domicile_host::home_drives::{drives_under, WithoutDrives};
use domicile_host::home_walk::{walk_within, Directory, Entry};
use domicile_host::home_watch::HomeWatcher;
use tracing::{debug, error};

use crate::file_indexing::{looked_inside, report_unwatched, watch_the_home, Heard, BATCH};

/// The drives in the home and how they are read. Tests stand in for both.
pub struct Mounts {
    pub drives: Drives,
    pub read: Read,
}

/// The drives under a home that a rule does not omit, relative to it.
pub type Drives = Box<dyn Fn(&Path, &Omit) -> Vec<String> + Send>;

/// Lists a directory and watches it.
pub type Read = Arc<dyn Fn(&HomeWatcher, &Path) -> io::Result<Vec<Entry>> + Send + Sync>;

impl Mounts {
    /// The kernel's.
    pub fn real() -> Self {
        Mounts {
            drives: Box::new(mounted_drives),
            read: Arc::new(|watcher, path| watcher.read(path)),
        }
    }
}

/// What a drive's walk found, for the index.
#[derive(Debug)]
pub struct DriveNews {
    pub drive: String,
    pub found: Vec<String>,
    /// Whether the drive's walk has ended.
    pub walked: bool,
    round: u64,
}

/// The threads that walk the drives.
pub struct DriveWalks {
    drives: Vec<String>,
    home: PathBuf,
    mounts: Mounts,
    omit: Omit,
    /// Counts the walks of the home. A drive's walk from an earlier one is
    /// cut short, and what it found ignored.
    round: Arc<AtomicU64>,
    /// Each drive's thread. One stuck in a drive that doesn't answer keeps its
    /// place, so walking the home again never adds another.
    threads: HashMap<String, Sender<Job>>,
    told: Sender<Heard>,
}

/// Work for a drive's thread, in order.
enum Job {
    /// Walk the drive, but not `others`, which have threads of their own.
    Walk {
        omit: Omit,
        others: Vec<String>,
        round: u64,
    },
    /// Offer what is inside a path that appeared on the drive.
    LookInside(String),
}

impl DriveWalks {
    /// No drives yet: see [`DriveWalks::start`].
    pub fn new(home: PathBuf, mounts: Mounts, told: Sender<Heard>) -> Self {
        DriveWalks {
            drives: Vec::new(),
            home,
            mounts,
            omit: Omit::default(),
            round: Arc::new(AtomicU64::new(0)),
            threads: HashMap::new(),
            told,
        }
    }

    /// The drives, which the index must not read.
    pub fn drives(&self) -> &[String] {
        &self.drives
    }

    /// Walks every drive in the home, under a new rule.
    pub fn start(&mut self, omit: &Omit) {
        self.round.fetch_add(1, Ordering::Relaxed);
        self.omit = omit.clone();
        self.drives.clear();
        self.follow_new();
        // Ends the threads of drives that are gone.
        let drives = &self.drives;
        self.threads.retain(|drive, _| drives.contains(drive));
    }

    /// Walks the drives mounted since the last look, and forgets those
    /// unmounted, so one mounted again is walked again.
    pub fn follow_new(&mut self) {
        let mounted = (self.mounts.drives)(&self.home, &self.omit);
        self.drives.retain(|drive| mounted.contains(drive));
        let new: Vec<String> = mounted
            .iter()
            .filter(|drive| !self.drives.contains(drive))
            .cloned()
            .collect();
        self.drives.extend(new.iter().cloned());
        for drive in new {
            let others = mounted
                .iter()
                .filter(|other| **other != drive)
                .cloned()
                .collect();
            let job = Job::Walk {
                omit: self.omit.clone(),
                others,
                round: self.round.load(Ordering::Relaxed),
            };
            self.tell(&drive, job);
        }
    }

    /// Offers what is inside `path`, which appeared on `drive`.
    pub fn look_inside(&mut self, drive: &str, path: String) {
        self.tell(drive, Job::LookInside(path));
    }

    /// Whether `news` is of the current walk of the home.
    pub fn is_current(&self, news: &DriveNews) -> bool {
        news.round == self.round.load(Ordering::Relaxed)
    }

    /// Gives `drive`'s thread a job, starting the thread if it has none.
    fn tell(&mut self, drive: &str, job: Job) {
        let jobs = self.threads.entry(drive.to_string()).or_insert_with(|| {
            let (jobs, given) = channel();
            let walker = Walker {
                drive: drive.to_string(),
                home: self.home.clone(),
                read: self.mounts.read.clone(),
                round: self.round.clone(),
                told: self.told.clone(),
            };
            thread::spawn(move || walker.run(&given));
            jobs
        });
        jobs.send(job)
            .expect("a drive's thread runs until its jobs end");
    }
}

/// One drive's thread.
struct Walker {
    drive: String,
    home: PathBuf,
    read: Read,
    round: Arc<AtomicU64>,
    told: Sender<Heard>,
}

/// What a [`Walker`] reads its drive through, from its first walk on.
struct Walking {
    omit: Omit,
    others: Vec<String>,
    round: u64,
    watcher: HomeWatcher,
}

impl Walker {
    fn run(&self, jobs: &Receiver<Job>) {
        let mut walking: Option<Walking> = None;
        while let Ok(job) = jobs.recv() {
            match job {
                Job::Walk {
                    omit,
                    others,
                    round,
                } => {
                    if self.is_over(round) {
                        continue;
                    }
                    // A new watcher, so directories a new rule omits stop
                    // being watched.
                    walking =
                        watch_the_home(&self.home, self.told.clone()).map(|watcher| Walking {
                            omit,
                            others,
                            round,
                            watcher,
                        });
                    if let Some(walking) = &walking {
                        self.walk(walking);
                    }
                }
                Job::LookInside(path) => {
                    if let Some(walking) = &walking {
                        let found = self.through(walking, |directory, omitted| {
                            looked_inside(&self.home, &path, directory, omitted)
                        });
                        report_unwatched(&walking.watcher);
                        self.say(walking.round, found, false);
                    }
                }
            }
        }
    }

    /// Walks the whole drive, telling the index as it goes.
    fn walk(&self, walking: &Walking) {
        debug!(drive = self.drive, "walking a drive in the home");
        self.through(walking, |directory, omitted| {
            match walk_within(&self.home, &self.drive, directory, omitted) {
                Ok(mut found) => loop {
                    let batch: Vec<String> = found.by_ref().take(BATCH).collect();
                    if batch.is_empty() || self.is_over(walking.round) {
                        break;
                    }
                    self.say(walking.round, batch, false);
                },
                Err(err) => debug!(
                    %err, drive = self.drive,
                    "a drive in the home could not be read, so a launcher is \
                     not offered what is on it"
                ),
            }
        });
        report_unwatched(&walking.watcher);
        // Unmounting takes the drive's own directory out of the index too.
        self.say(walking.round, vec![self.drive.clone()], true);
        debug!(drive = self.drive, "a drive in the home is indexed");
    }

    /// Calls `each` with how the drive is read and what is left out of it.
    fn through<T>(
        &self,
        walking: &Walking,
        each: impl FnOnce(&WithoutDrives<Reading>, &&dyn Fn(&str) -> bool) -> T,
    ) -> T {
        let omitted: &dyn Fn(&str) -> bool = &|path: &str| walking.omit.omits(path);
        let directory = Reading {
            read: &self.read,
            watcher: &walking.watcher,
        };
        each(
            &WithoutDrives {
                directory: &directory,
                drives: &walking.others,
                home: &self.home,
            },
            &omitted,
        )
    }

    /// Whether a newer walk of the home replaced `round`.
    fn is_over(&self, round: u64) -> bool {
        round != self.round.load(Ordering::Relaxed)
    }

    fn say(&self, round: u64, found: Vec<String>, walked: bool) {
        // Fails only when the index thread has exited at shutdown.
        let _ = self.told.send(Heard::Drive(DriveNews {
            drive: self.drive.clone(),
            found,
            round,
            walked,
        }));
    }
}

/// A drive's directories, read through its watcher.
struct Reading<'a> {
    read: &'a Read,
    watcher: &'a HomeWatcher,
}

impl Directory for Reading<'_> {
    fn read(&self, path: &Path) -> io::Result<Vec<Entry>> {
        (self.read)(self.watcher, path)
    }
}

/// The drives the kernel says are mounted under `home`.
///
/// Without the kernel's list, or the home's real path, the home is walked as
/// one, which is logged.
fn mounted_drives(home: &Path, omit: &Omit) -> Vec<String> {
    let mounts = home
        .canonicalize()
        .and_then(|home| Ok((home, std::fs::read("/proc/self/mountinfo")?)));
    match mounts {
        Ok((home, mountinfo)) => drives_under(
            &String::from_utf8_lossy(&mountinfo),
            &home,
            &|path: &str| omit.omits(path),
        ),
        Err(err) => {
            error!(
                %err,
                "the drives in the home could not be listed, so one that \
                 stops answering holds up the launcher's files"
            );
            Vec::new()
        }
    }
}
