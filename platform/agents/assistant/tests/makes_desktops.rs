//! The tools that make a desktop, as the model calls them.

#[expect(dead_code, reason = "shared with the other tests")]
mod stand_ins;

use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::rc::Rc;
use std::sync::{mpsc, Arc};

use base64::prelude::{Engine, BASE64_STANDARD};
use serde_json::{json, Value};

use domicile_assistant::desk::{Kind, Outcome, Step, Works};
use domicile_assistant::desktops::Desktops;
use domicile_assistant::guide;
use domicile_assistant::maker::{Job, Maker};
use domicile_assistant::showing::Showing;
use domicile_assistant::tryout::{Tried, Tries};
use domicile_host::shell_answers::{Answers, ShellAnswers};
use stand_ins::Tools;
use tempfile::TempDir;

/// What runs desktops: each one as `goes`.
#[derive(Clone)]
struct Runs {
    goes: Result<Tried, String>,
    shown: Rc<RefCell<Vec<PathBuf>>>,
}

impl Tries for Runs {
    fn try_out(&self, _project: &Path) -> Result<Tried, String> {
        self.goes.clone()
    }

    fn show(&self, project: &Path) -> Result<(), String> {
        self.shown.borrow_mut().push(project.to_path_buf());
        Ok(())
    }
}

struct Bench {
    home: TempDir,
    maker: Maker<Tools, Runs>,
    shown: Rc<RefCell<Vec<PathBuf>>>,
    desk: Tools,
}

fn bench(goes: Result<Tried, String>) -> Bench {
    bench_for(goes, Job::Any)
}

fn bench_for(goes: Result<Tried, String>, job: impl FnOnce(Tools) -> Job<Tools>) -> Bench {
    let home = tempfile::tempdir().expect("a directory");
    let shown = Rc::<RefCell<Vec<PathBuf>>>::default();
    let desk = Tools::default();
    let runs = Runs {
        goes,
        shown: Rc::clone(&shown),
    };
    let desktops = Desktops::at(
        home.path().join("desktops"),
        home.path().join("answers.json"),
    );
    let (asks, _) = mpsc::channel();
    let showing = Showing::new(Arc::new(|| Command::new("true")), desktops.clone(), asks);
    Bench {
        maker: Maker::new(job(desk.clone()), runs, desktops, showing),
        home,
        shown,
        desk,
    }
}

fn fine() -> Result<Tried, String> {
    Ok(Tried {
        errors: Vec::new(),
        picture: stand_ins::picture(),
    })
}

impl Bench {
    /// Calls `tool`, the user answering each question `yes`.
    fn calls(&mut self, tool: &str, arguments: Value, yes: bool) -> (Outcome, Vec<Step>) {
        let mut asked = Vec::new();
        let outcome = self
            .maker
            .call(tool, &arguments, &mut |step| {
                asked.push(step.clone());
                yes
            })
            .expect("the tools go on");
        (outcome, asked)
    }

    fn does(&mut self, tool: &str, arguments: Value) -> String {
        let (outcome, asked) = self.calls(tool, arguments, true);
        assert!(!outcome.failed, "{tool}: {outcome:?}");
        assert_eq!(asked, [], "{tool} asks nothing");
        said(&outcome)
    }

    fn fails(&mut self, tool: &str, arguments: Value) -> String {
        let (outcome, _) = self.calls(tool, arguments, true);
        assert!(outcome.failed, "{tool}: {outcome:?}");
        said(&outcome)
    }

    fn writes(&mut self) {
        self.does(
            "write_desktop",
            json!({
                "desktop": "harbor",
                "files": [{"path": "src/index.tsx", "text": "const sea = 1;"}],
            }),
        );
    }
}

fn said(outcome: &Outcome) -> String {
    outcome
        .content
        .iter()
        .filter_map(|part| part["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n")
}

fn harbor() -> Value {
    json!({"desktop": "harbor"})
}

#[test]
fn it_adds_its_tools_and_its_guide_to_the_desks() {
    let mut bench = bench(fine());
    let names: Vec<Value> = bench
        .maker
        .tools()
        .unwrap()
        .iter()
        .map(|tool| tool["name"].clone())
        .collect();
    for name in ["exec", "write_desktop", "try_desktop", "show_desktop"] {
        assert!(names.contains(&json!(name)), "{name} in {names:?}");
    }
    assert!(bench.maker.guide().starts_with("Read windows first."));
    assert!(bench.maker.guide().contains("export const Shell"));

    bench.does("exec", json!({"command": "true"}));
    assert_eq!(bench.desk.ran()[0].0, "exec");
}

#[test]
fn a_desktop_is_written_changed_read_and_listed() {
    let mut bench = bench(fine());
    assert_eq!(
        bench.does("list_desktops", json!({})),
        "There are none yet."
    );
    bench.writes();
    bench.does(
        "change_desktop",
        json!({"desktop": "harbor", "path": "src/index.tsx", "find": "1", "replace": "2"}),
    );
    assert_eq!(
        bench.does("read_desktop", harbor()),
        "src/index.tsx:\nconst sea = 2;"
    );
    assert_eq!(bench.does("list_desktops", json!({})), "harbor");
    assert_eq!(
        bench.desk.ran(),
        [],
        "none of it reaches the desk's own tools"
    );
}

#[test]
fn trying_answers_a_picture_and_what_went_wrong() {
    let mut fine = bench(fine());
    fine.writes();
    let (outcome, _) = fine.calls("try_desktop", harbor(), true);
    assert!(said(&outcome).contains("no errors"));
    assert_eq!(
        outcome.content[1],
        json!({
            "type": "image",
            "mimeType": "image/png",
            "data": BASE64_STANDARD.encode(stand_ins::picture()),
        })
    );

    let mut errs = bench(Ok(Tried {
        errors: vec!["no x".into()],
        picture: Vec::new(),
    }));
    errs.writes();
    assert!(errs.does("try_desktop", harbor()).contains("no x"));

    let mut broken = bench(Err("line 1: Unexpected ;".into()));
    broken.writes();
    assert_eq!(
        broken.fails("try_desktop", harbor()),
        "line 1: Unexpected ;"
    );
}

#[test]
fn a_desktop_is_shown_once_it_ran_as_it_is_and_the_user_says_yes() {
    let mut bench = bench(fine());
    bench.writes();
    assert_eq!(
        bench.fails("show_desktop", harbor()),
        "Try it first, as it is now."
    );
    bench.does("try_desktop", harbor());

    let (outcome, asked) = bench.calls("show_desktop", harbor(), false);
    assert!(outcome.failed);
    assert_eq!(asked[0].kind, Kind::Unread);
    assert_eq!(bench.shown.borrow().len(), 0);

    let (outcome, _) = bench.calls("show_desktop", harbor(), true);
    assert!(!outcome.failed);
    assert_eq!(
        *bench.shown.borrow(),
        [bench.home.path().join("desktops/harbor")]
    );
    // For Settings' list.
    let picture = bench.home.path().join("desktops/harbor/picture.png");
    assert!(std::fs::read(picture).unwrap().starts_with(b"\x89PNG"));

    let again = json!({"path": "src/index.tsx", "text": "const sea = 2;"});
    let again = json!({"desktop": "harbor", "files": [again]});
    assert!(!bench.calls("write_desktop", again, true).0.failed);
    assert_eq!(
        bench.fails("show_desktop", harbor()),
        "Try it first, as it is now."
    );
}

#[test]
fn wrong_arguments_say_what_is_missing() {
    let mut bench = bench(fine());
    assert!(bench
        .fails("write_desktop", json!({"desktop": "harbor"}))
        .contains("files"));
}

#[test]
fn the_guide_lists_a_documents_sections_and_reads_one_in_react() {
    let mut bench = bench(fine());
    let listed = bench.does("desktop_guide", json!({"document": "browser"}));
    assert!(listed.contains("“Focus”"), "{listed}");
    let section = bench.does(
        "desktop_guide",
        json!({"document": "browser", "section": "focus"}),
    );
    assert!(section.starts_with("## Focus\n"));
    assert!(section.len() < listed.len() + 20_000);

    let whole = guide::document("shell", Some("The smallest shell")).unwrap();
    assert!(whole.contains("sdk-react/mount"));
    assert!(!whole.contains("document.createElement(\"app\")"));

    let missing = bench.fails("desktop_guide", json!({"document": "cooking"}));
    assert!(missing.contains("`browser`"));
    let missing = bench.fails(
        "desktop_guide",
        json!({"document": "browser", "section": "Cooking"}),
    );
    assert!(missing.contains("“Focus”"));
}

/// The model copies it, so it is one the tools take.
#[test]
fn the_example_can_be_written_as_it_is() {
    let mut bench = bench(fine());
    let files: Vec<Value> = guide::EXAMPLE
        .iter()
        .map(|(path, text)| json!({"path": path, "text": text}))
        .collect();
    bench.does(
        "write_desktop",
        json!({"desktop": "small", "files": files, "permissions": ["apps", "browser"]}),
    );
}

#[test]
fn a_change_has_only_the_tools_for_its_own_desktop() {
    let mut bench = bench_for(fine(), |_| Job::Change("harbor".into()));
    let names: Vec<Value> = bench
        .maker
        .tools()
        .unwrap()
        .iter()
        .map(|tool| tool["name"].clone())
        .collect();
    assert!(!names.contains(&json!("exec")), "{names:?}");
    assert!(bench.maker.guide().starts_with("# Making a desktop"));

    bench.fails("exec", json!({"command": "true"}));
    assert_eq!(bench.desk.ran(), []);
    for (tool, arguments) in [
        (
            "write_desktop",
            json!({"desktop": "meadow", "files": [{"path": "src/index.tsx", "text": ""}]}),
        ),
        (
            "change_desktop",
            json!({"desktop": "meadow", "path": "src/index.tsx", "find": "a", "replace": "b"}),
        ),
        ("show_desktop", json!({"desktop": "meadow"})),
    ] {
        assert_eq!(
            bench.fails(tool, arguments),
            "The user is changing harbor. Work on that one."
        );
    }

    // They asked for the change, so showing it asks nothing.
    bench.writes();
    bench.does("try_desktop", harbor());
    bench.does("show_desktop", harbor());
    assert_eq!(bench.shown.borrow().len(), 1);
}

/// The user may run it by now, and the next start asks them nothing.
#[test]
fn changing_a_desktop_the_user_was_shown_asks() {
    let mut bench = bench(fine());
    bench.writes();
    bench.does("try_desktop", harbor());
    bench.calls("show_desktop", harbor(), true);

    let entry = bench.home.path().join("desktops/harbor/src/index.tsx");
    let change = json!({"desktop": "harbor", "path": "src/index.tsx", "find": "1", "replace": "2"});
    let write = |permissions: Value| {
        json!({
            "desktop": "harbor",
            "files": [{"path": "src/index.tsx", "text": "const sea = 3;"}],
            "permissions": permissions,
        })
    };
    let changes = Step {
        what: "Change your desktop, “harbor”".into(),
        kind: Kind::Unread,
        again: Some("changes to “harbor”".into()),
    };
    let widens = Step {
        what: "Change your desktop, “harbor”, and let it use: apps, browser".into(),
        kind: Kind::Known,
        again: None,
    };
    for (tool, arguments, step) in [
        ("change_desktop", change.clone(), &changes),
        ("write_desktop", write(json!([])), &changes),
        ("write_desktop", write(json!(["apps", "browser"])), &widens),
    ] {
        let (outcome, asked) = bench.calls(tool, arguments, false);
        assert!(outcome.failed);
        assert_eq!(asked, std::slice::from_ref(step), "{tool}");
        assert_eq!(std::fs::read_to_string(&entry).unwrap(), "const sea = 1;");
    }
    let (outcome, _) = bench.calls("change_desktop", change, true);
    assert!(!outcome.failed);
    assert_eq!(std::fs::read_to_string(&entry).unwrap(), "const sea = 2;");
}

/// Settings runs one too, which takes no picture, and one whose folder is gone
/// is still agreed to by its name.
#[test]
fn changing_a_desktop_the_user_agreed_to_run_asks() {
    let mut bench = bench(fine());
    let project = bench.home.path().join("desktops/harbor");
    ShellAnswers::load(bench.home.path().join("answers.json"))
        .unwrap()
        .record(project.to_str().unwrap(), Answers::new())
        .unwrap();
    let write = json!({
        "desktop": "harbor",
        "files": [{"path": "src/index.tsx", "text": "const sea = 1;"}],
        "permissions": ["browser"],
    });
    let widens = Step {
        what: "Change your desktop, “harbor”, and let it use: browser".into(),
        kind: Kind::Known,
        again: None,
    };

    let (outcome, asked) = bench.calls("write_desktop", write.clone(), false);
    assert!(outcome.failed);
    assert_eq!(asked, [widens]);
    assert!(!project.exists());

    assert!(!bench.calls("write_desktop", write.clone(), true).0.failed);
    let (_, asked) = bench.calls("write_desktop", write, false);
    assert_eq!(asked[0].what, "Change your desktop, “harbor”");
}
