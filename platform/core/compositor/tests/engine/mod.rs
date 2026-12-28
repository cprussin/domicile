//! A fake engine for a real compositor: the test is the browser.
//!
//! `fake_engine.c` is compiled against the engine's own header and loaded as
//! `libdomicile_engine.so`. It passes the test's orders to the compositor and
//! tells the test what the compositor asks of it.

// Each test binary compiles its own copy of this module and uses only part of
// it, so the rest is dead code in that binary.
#![allow(dead_code)]

use std::io::{BufRead as _, BufReader, Write as _};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use tempfile::TempDir;

/// How long to wait for the compositor to ask for something.
const PATIENCE: Duration = Duration::from_secs(20);

/// Where the compositor finds the fake engine, and joins it.
pub struct FakeEngine {
    directory: TempDir,
    listener: UnixListener,
}

/// One run of the engine, as the compositor joined it.
pub struct Joined {
    orders: UnixStream,
    said: BufReader<UnixStream>,
}

impl FakeEngine {
    /// An engine whose compositor cannot copy a window to the GPU, whatever
    /// this machine has.
    pub fn built() -> FakeEngine {
        let engine = FakeEngine::beside_the_graphics();
        // It has none of libgbm's functions, and Mesa's EGL loads libgbm too.
        let directory = engine.directory.path();
        std::os::unix::fs::symlink(
            directory.join("libdomicile_engine.so"),
            directory.join("libgbm.so.1"),
        )
        .expect("a libgbm of no use");
        engine
    }

    /// An engine whose compositor has this machine's graphics.
    pub fn beside_the_graphics() -> FakeEngine {
        let directory = tempfile::tempdir().expect("a directory for the engine");
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let library = directory.path().join("libdomicile_engine.so");
        let built = Command::new("cc")
            .args([
                "-shared",
                "-fPIC",
                "-pthread",
                "-D_GNU_SOURCE",
                "-Wall",
                "-Wextra",
                "-I",
            ])
            .arg(manifest.join("../engine/src/components/domicile/engine"))
            .arg("-o")
            .arg(&library)
            .arg(manifest.join("tests/engine/fake_engine.c"))
            .status()
            .expect("a C compiler, which rustc links with too");
        assert!(built.success(), "the fake engine does not compile");
        let listener =
            UnixListener::bind(directory.path().join("engine.sock")).expect("the engine's socket");
        FakeEngine {
            directory,
            listener,
        }
    }

    pub fn socket(&self) -> PathBuf {
        self.directory.path().join("engine.sock")
    }

    /// The compositor's `LD_LIBRARY_PATH`, which finds this engine first.
    pub fn library_path(&self) -> String {
        let inherited = std::env::var_os("LD_LIBRARY_PATH").unwrap_or_default();
        std::env::join_paths(
            std::iter::once(self.directory.path().to_path_buf())
                .chain(std::env::split_paths(&inherited)),
        )
        .expect("no directory has a colon in its name")
        .into_string()
        .expect("library directories are UTF-8")
    }

    /// The run of the engine the compositor joins next.
    pub fn joined(&self) -> Joined {
        let (orders, _) = self.listener.accept().expect("the compositor joins");
        orders
            .set_read_timeout(Some(PATIENCE))
            .expect("a socket takes a timeout");
        let said = BufReader::new(orders.try_clone().expect("a duplicate"));
        Joined { orders, said }
    }
}

impl Joined {
    /// Says whether this engine composites in memory.
    pub fn composites_in_memory(&mut self, in_memory: bool) {
        self.order(&format!("compositing {}", i32::from(in_memory)));
    }

    /// Embeds `surface` in the page, at box number `at_box`.
    pub fn embeds(&mut self, surface: u32, at_box: u64) {
        self.order(&format!("configure {surface} 640 480 {at_box}"));
    }

    /// Falls back to compositing in memory and embeds `surface`, which the
    /// compositor hears at once.
    pub fn falls_back_and_embeds(&mut self, surface: u32, at_box: u64) {
        self.order(&format!(
            "compositing 1\nconfigure {surface} 640 480 {at_box}"
        ));
    }

    /// Refuses every buffer from here on.
    pub fn takes_nothing(&mut self) {
        self.order("take nothing");
    }

    /// Says the browser went away.
    pub fn dies(&mut self) {
        self.order("disconnected");
    }

    /// The next thing the compositor asks for.
    #[track_caller]
    pub fn hears(&mut self) -> String {
        let mut line = String::new();
        match self.said.read_line(&mut line) {
            Ok(_) => {}
            Err(why) => panic!("the compositor asked the engine for nothing: {why}"),
        }
        line.trim_end().to_string()
    }

    fn order(&mut self, order: &str) {
        // One write, so orders given together are read together.
        self.orders
            .write_all(format!("{order}\n").as_bytes())
            .expect("the compositor is there to hear it");
    }
}
