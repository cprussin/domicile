//! `domicile mcp --ask-first`: which steps wait for the user's yes. A step
//! that sends, pays, deletes or hands something over is known by what its
//! button or link is called. One that runs a program or script, or acts on
//! what can't be read, is told apart as unread, and one that gives a site text
//! of the agent's choosing as carrying, for its client to judge another way.
//! See `docs/AGENTS.md#asking-first`.

use std::io;

use domicile_host::plain_text::plainly;
use domicile_protocol::{focused_window, named_window, ListedWindow, WindowKind};
use serde_json::{Map, Value};

use super::browser::{self, Aim, Browser, Element, SHELL};
use super::{pair, string, Ran, Tool};

/// A step that waits for a yes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Step {
    /// What it does, in a short phrase the user reads, such as
    /// `Click “Send” on mail.example`.
    pub what: String,
    pub kind: Kind,
    /// The steps one yes could cover from here on, such as
    /// `typing and addresses on mail.example`, or none. Never for a step that
    /// sends, pays or deletes, nor for one `what` doesn't fully say: the same
    /// “Send” sends anything to anyone.
    pub again: Option<String>,
}

/// What is known of a step that waits.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// It sends, pays, deletes or hands something over.
    Known,
    /// What it does can't be read: `what` says all there is to judge it by.
    Unread,
    /// It gives a site an address or text, which could carry anything the
    /// agent has read.
    Carries,
}

/// Words that say a button sends, pays, deletes or hands something over.
const WORDS: [&str; 56] = [
    "accept",
    "agree",
    "allow",
    "approve",
    "authorize",
    "bet",
    "bid",
    "book",
    "buy",
    "checkout",
    "clear",
    "comment",
    "commit",
    "confirm",
    "deactivate",
    "decline",
    "delete",
    "discard",
    "donate",
    "empty",
    "erase",
    "give",
    "grant",
    "install",
    "invite",
    "merge",
    "order",
    "overwrite",
    "pay",
    "permanently",
    "post",
    "publish",
    "purchase",
    "remove",
    "renew",
    "reply",
    "repost",
    "reset",
    "revoke",
    "rsvp",
    "sell",
    "send",
    "share",
    "submit",
    "subscribe",
    "trade",
    "transfer",
    "trash",
    "tweet",
    "uninstall",
    "unsend",
    "unsubscribe",
    "upgrade",
    "vote",
    "wipe",
    "withdraw",
];

/// Roles a click presses, as Chromium and AT-SPI name them.
const PRESSED: [&str; 12] = [
    "button",
    "push button",
    "toggle button",
    "push button menu",
    "popUpButton",
    "link",
    "menuitem",
    "menu item",
    "menuitemcheckbox",
    "menuitemradio",
    "check menu item",
    "radio menu item",
];

/// Roles a click only focuses, picks or opens, which commits nothing.
const HARMLESS: [&str; 18] = [
    "textbox",
    "searchbox",
    "combobox",
    "combo box",
    "checkbox",
    "check box",
    "radio",
    "radio button",
    "switch",
    "tab",
    "page tab",
    "slider",
    "spinbutton",
    "spin button",
    "option",
    "text",
    "entry",
    "password text",
];

/// Roles text is typed in, where Enter may send it.
const FIELDS: [&str; 7] = [
    "textbox",
    "searchbox",
    "combobox",
    "combo box",
    "text",
    "entry",
    "password text",
];

/// Roles a click changes a choice with, which in Settings is a change to the
/// desktop.
const CHOSEN: [&str; 9] = [
    "checkbox",
    "check box",
    "radio",
    "radio button",
    "switch",
    "slider",
    "spinbutton",
    "spin button",
    "option",
];

/// The shell commands that only look at or move windows, by their first word.
const ARRANGES: [&str; 16] = [
    "address-bar",
    "floating",
    "focus",
    "fullscreen",
    "group",
    "kill",
    "launcher",
    "layout",
    "move",
    "overview",
    "resize",
    "scratchpad",
    "split",
    "splith",
    "splitv",
    "workspace",
];

/// The keys that move around or put something away, which press nothing.
const MOVES: [&str; 22] = [
    "tab",
    "iso_left_tab",
    "escape",
    "backspace",
    "up",
    "down",
    "left",
    "right",
    "arrowup",
    "arrowdown",
    "arrowleft",
    "arrowright",
    "home",
    "end",
    "pageup",
    "pagedown",
    "page_up",
    "page_down",
    "prior",
    "next",
    "insert",
    "menu",
];

/// The roles whose choice [`MOVES`] keys change without a press.
const SLIDES: [&str; 5] = [
    "radio",
    "radio button",
    "slider",
    "spinbutton",
    "spin button",
];

/// The first words of the names of folders for what is deleted, beside
/// [`WORDS`]: a drop there deletes, though a click only opens them.
const DELETED: [&str; 2] = ["bin", "deleted"];

/// Words of other browsers' app ids. Their pages can't be told by their
/// outline alone: a page picks its body's role, and Chromium shows none unless
/// a screen reader runs.
const BROWSERS: [&str; 14] = [
    "brave",
    "chrome",
    "chromium",
    "edge",
    "epiphany",
    "falkon",
    "firefox",
    "floorp",
    "librewolf",
    "opera",
    "qutebrowser",
    "vivaldi",
    "waterfox",
    "zen",
];

/// The longest name a step shows, in characters.
const LONGEST: usize = 80;

/// The longest address or text a step shows, in characters.
const LONGEST_CARRIED: usize = 300;

/// How far a drag goes, in pixels, before it is more than a click.
const DRAGGED: f64 = 8.0;

/// The step `tool` with `arguments` waits on a yes for, if it does, or why
/// that can't be told. Agent session `seat` calls it. It reads as what it
/// does: a page's names and the agent's words can't turn it around.
pub(super) fn risky(
    tool: Tool,
    arguments: &Map<String, Value>,
    seat: u32,
    domicile: &mut impl FnMut(&[String]) -> io::Result<Ran>,
) -> io::Result<Result<Option<Step>, String>> {
    Ok(waiting(tool, arguments, seat, domicile)?.map(|step| {
        step.map(|step| Step {
            what: plainly(&step.what),
            again: step.again.as_deref().map(plainly),
            ..step
        })
    }))
}

/// [`risky`], its words as they came.
fn waiting(
    tool: Tool,
    arguments: &Map<String, Value>,
    seat: u32,
    domicile: &mut impl FnMut(&[String]) -> io::Result<Ran>,
) -> io::Result<Result<Option<Step>, String>> {
    let text = |name: &str| string(arguments, name).ok().flatten().unwrap_or_default();
    let words = |name: &str| -> Vec<String> {
        arguments
            .get(name)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|word| word.as_str().map(str::to_string))
            .collect()
    };
    let point = |name: &str| pair(arguments, name).ok();
    let step = match tool {
        Tool::Exec => {
            let argv = words("argv");
            // One that names no program is refused, so there is nothing to ask.
            (!argv.is_empty()).then(|| spelled_out(format!("Run {}", as_typed(&argv))))
        }
        Tool::SendShell => {
            let words = words("words");
            // The shell takes a window's flag from anywhere among the words,
            // and may join them before it reads them.
            let command = named_window(&words).map_or_else(|_| words.clone(), |(_, rest)| rest);
            let command = command.join(" ");
            let first = command.split_whitespace().next().unwrap_or_default();
            (!ARRANGES.contains(&first) && !first.starts_with("get-"))
                .then(|| spelled_out(format!("Run the shell command {}", as_typed(&words))))
        }
        Tool::Open => opening(&text("target")),
        Tool::Click => Some(unread("Click at a point of the screen".to_string())),
        // A long one takes what it began on along, such as a file or a text,
        // into any window it ends in.
        Tool::Drag => Some(unread(
            match short(point("from"), point("to")) {
                true => "Click at a point of the screen",
                false => "Drag something from one point of the screen to another",
            }
            .to_string(),
        )),
        Tool::Key => {
            let chord = text("chord");
            match pressing(&chord) {
                None => None,
                Some(press) => return in_the_seats_window(arguments, seat, press, domicile),
            }
        }
        Tool::TypeText => {
            let window = match window_of(arguments, seat, domicile)? {
                Ok(window) => window,
                Err(why) => return Ok(Err(why)),
            };
            keyed(&text("text"), &window, domicile)?
        }
        Tool::AppAct("set-text") => {
            let window = match window_of(arguments, seat, domicile)? {
                Ok(window) => window,
                Err(why) => return Ok(Err(why)),
            };
            let web = shows_a_page(&window, tree_of(&window.id, domicile)?.as_deref());
            typing(&text("text"), &window, web)
        }
        Tool::AppAct("click") => {
            let window = match window_of(arguments, seat, domicile)? {
                Ok(window) => window,
                Err(why) => return Ok(Err(why)),
            };
            let place = place_of(&window);
            let clicked = tree_of(&window.id, domicile)?
                .and_then(|tree| tree.into_iter().find(|node| node.reference == text("ref")));
            match clicked {
                Some(node) => clicking(&[node.element], &place, Page::Ordinary),
                None => Some(unread(format!(
                    "Click an element that can’t be read {place}"
                ))),
            }
        }
        Tool::Browser(browser) => return in_a_page(browser, arguments, seat, domicile),
        _ => None,
    };
    Ok(Ok(step))
}

fn known(what: String) -> Step {
    Step {
        what,
        kind: Kind::Known,
        again: None,
    }
}

fn unread(what: String) -> Step {
    Step {
        what,
        kind: Kind::Unread,
        again: None,
    }
}

/// An unread step `what` says all of, so a yes to it could stand.
fn spelled_out(what: String) -> Step {
    Step {
        again: Some(what.clone()),
        ..unread(what)
    }
}

/// A step that gives `host` something.
fn carries(what: String, host: Option<String>) -> Step {
    Step {
        what,
        kind: Kind::Carries,
        again: host.map(|host| format!("typing and addresses on {host}")),
    }
}

fn is_known(step: &Step) -> bool {
    step.kind == Kind::Known
}

/// The step opening `target` is: a site gets the address, and a file or
/// another kind of address starts whatever app takes it. Domicile's own only
/// show themselves.
fn opening(target: &str) -> Option<Step> {
    match scheme_of(target).as_deref() {
        Some("http" | "https") => Some(carries(
            format!("Open {}", carried(target)),
            host_of(target),
        )),
        Some("domicile" | "about") => None,
        // All of it, so a yes that stands covers no other.
        _ => Some(spelled_out(format!("Open {target}"))),
    }
}

/// The step going `go` from the page in `window`, at `place`, is. Reloading can
/// send a form again. A yes can stand for the site it names, and for none when
/// the page says no address.
fn going(go: &str, window: &ListedWindow, place: &str) -> Option<Step> {
    let act = match go {
        "back" => "Go back from",
        "forward" => "Go forward from",
        "reload" => "Reload",
        _ => return None,
    };
    let page = place
        .strip_prefix("on ")
        .or_else(|| place.strip_prefix("in "))
        .unwrap_or(place);
    let what = format!("{act} {page}");
    Some(match window.url.as_deref().and_then(host_of) {
        Some(_) => spelled_out(what),
        None => unread(what),
    })
}

/// `target`'s scheme, in lower case, if it is an address.
fn scheme_of(target: &str) -> Option<String> {
    target
        .trim_start()
        .split_once(':')
        .map(|(scheme, _)| scheme.to_ascii_lowercase())
        .filter(|scheme| {
            scheme
                .chars()
                .all(|letter| letter.is_ascii_alphanumeric() || "+-.".contains(letter))
        })
}

/// The step typing `text` in `window` is: a page's scripts read it as it is
/// typed, before anything sends it. In the desktop's own page it could pass
/// for the user's words. An app that shows a page (`web`), such as another
/// browser, gives it the text as well.
fn typing(text: &str, window: &ListedWindow, web: bool) -> Option<Step> {
    let what = format!("Type “{}” {}", carried(text), place_of(window));
    match (window.kind, Page::of(window)) {
        // Which site it is on, nothing says.
        (WindowKind::Native, _) => web.then(|| carries(what, None)),
        (WindowKind::Browser, Page::Desktop) => Some(unread(what)),
        (WindowKind::Browser, _) => Some(carries(what, window.url.as_deref().and_then(host_of))),
    }
}

/// The step typing `text` in `window` with the agent's own keyboard is, by
/// each key it presses: the first known to do something, then the first that
/// can't be read, then as any typing.
fn keyed(
    text: &str,
    window: &ListedWindow,
    domicile: &mut impl FnMut(&[String]) -> io::Result<Ran>,
) -> io::Result<Option<Step>> {
    let page = Page::of(window);
    let place = place_of(window);
    let said = format!("Type “{}”", carried(text));
    let focus = Focus::of(window, domicile)?;
    let mut keys: Vec<Key> = Vec::new();
    for key in text.chars().map(key_typing) {
        if !keys.contains(&key) {
            keys.push(key);
        }
    }
    let mut steps: Vec<Step> = keys
        .into_iter()
        .filter(|key| *key != Key::Move)
        .filter_map(|key| {
            let press = Press {
                said: said.clone(),
                held: false,
                key,
            };
            focus.pressed(&press, &place, page)
        })
        .collect();
    let web = focus.on_a_page();
    let kind = match web {
        true => WindowKind::Browser,
        false => window.kind,
    };
    if moves_and_presses(text, kind) {
        steps.push(unread(format!("{said} {place}")));
    }
    let first = steps.iter().position(is_known).unwrap_or(0);
    Ok(match steps.is_empty() {
        true => typing(text, window, web),
        false => Some(steps.swap_remove(first)),
    })
}

/// The key that types `character`.
fn key_typing(character: char) -> Key {
    match character {
        '\n' | '\r' => Key::Enter,
        ' ' => Key::Space,
        '\u{7f}' => Key::Delete,
        '\t' | '\u{8}' | '\u{1b}' => Key::Move,
        _ => Key::Mark,
    }
}

/// Whether a key of `text` could move the focus, and one after it press what
/// it moved to: any, in a page, and all but letters in an app.
fn moves_and_presses(text: &str, kind: WindowKind) -> bool {
    text.split_once(['\n', '\r', '\t', '\u{1b}'])
        .is_some_and(|(_, after)| {
            after.chars().map(key_typing).any(|key| match key {
                Key::Enter | Key::Space | Key::Delete => true,
                Key::Mark => kind == WindowKind::Browser,
                Key::Paste | Key::Move => false,
            })
        })
}

/// `text` on one line, cut to [`LONGEST_CARRIED`] characters. What is left
/// out is counted, as it could be what matters.
fn carried(text: &str) -> String {
    let line = text
        .replace("\r\n", "⏎")
        .replace(['\n', '\r'], "⏎")
        .replace('\t', "⇥")
        .replace('\u{7f}', "⌦");
    let left = line.chars().count().saturating_sub(LONGEST_CARRIED);
    match left {
        0 => line,
        _ => format!(
            "{}… ({left} more characters)",
            line.chars().take(LONGEST_CARRIED).collect::<String>()
        ),
    }
}

/// What a press on a page could do beyond what its button says.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Page {
    Ordinary,
    /// It takes a payment.
    Checkout,
    /// The shell, or one of Domicile's apps such as Settings, which change
    /// the desktop and what agents may do on it.
    Desktop,
}

impl Page {
    fn of(window: &ListedWindow) -> Page {
        let url = window.url.as_deref();
        if window.id == SHELL || url.and_then(scheme_of).as_deref() == Some("domicile") {
            Page::Desktop
        } else if url.is_some_and(is_a_checkout) {
            Page::Checkout
        } else {
            Page::Ordinary
        }
    }
}

/// Whether a drag between the two points is a click: it ends where it began,
/// or its points can't be read, which the tool refuses.
fn short(from: Option<(f64, f64)>, to: Option<(f64, f64)>) -> bool {
    match (from, to) {
        (Some(from), Some(to)) => (from.0 - to.0).hypot(from.1 - to.1) < DRAGGED,
        _ => false,
    }
}

/// [`risky`] for a browser tool.
fn in_a_page(
    tool: Browser,
    arguments: &Map<String, Value>,
    seat: u32,
    domicile: &mut impl FnMut(&[String]) -> io::Result<Ran>,
) -> io::Result<Result<Option<Step>, String>> {
    // Each is named, so that a new one has to be placed.
    match tool {
        Browser::Snapshot
        | Browser::Text
        | Browser::Find
        | Browser::Hover
        | Browser::Scroll
        | Browser::Screenshot => return Ok(Ok(None)),
        Browser::Click
        | Browser::Drag
        | Browser::Key
        | Browser::Type
        | Browser::Navigate
        | Browser::ChooseFiles
        | Browser::AnswerDialog
        | Browser::Evaluate => {}
    }
    let window = match window_of(arguments, seat, domicile)? {
        Ok(window) => window,
        Err(why) => return Ok(Err(why)),
    };
    let place = place_of(&window);
    let page = Page::of(&window);
    let (view, element) = match browser::aimed(arguments) {
        Ok(aimed) => aimed,
        Err(why) => return Ok(Err(why)),
    };
    let wanted = |found: &Element| {
        PRESSED.contains(&found.role.as_str())
            && clicking(std::slice::from_ref(found), &place, page)
                .is_some_and(|step| is_known(&step))
    };
    let takes_a_drop = |found: &Element| dropping(found, &place, page).is_some();
    let mut reading = |aim, wanted: &dyn Fn(&Element) -> bool| {
        browser::elements_at(&window.id, view.clone(), aim, wanted, domicile)
    };
    let step = match tool {
        Browser::Click => match (element, pair(arguments, "at")) {
            (Some(element), _) => {
                let chain = reading(Aim::Element(element), &wanted)?;
                let named = match chain.is_empty() {
                    true => Some(unread(format!(
                        "Click an element that can’t be read {place}"
                    ))),
                    false => clicking(&chain, &place, page),
                };
                match named {
                    Some(step) if is_known(&step) => Some(step),
                    // The click lands in its middle, on whatever is drawn
                    // there: a message can be under a “Send”.
                    named => {
                        let over = reading(Aim::Over(element), &wanted)?;
                        // The shell draws its own over every page on the desk.
                        let into = match page {
                            Page::Desktop => chain.first(),
                            Page::Ordinary | Page::Checkout => over.first(),
                        };
                        match into.is_some_and(browser::is_a_frame) {
                            true => Some(unread(format!(
                                "Click in a frame of another site, which can’t be read, {place}"
                            ))),
                            false => clicking(&over, &place, page).filter(is_known).or(named),
                        }
                    }
                }
            }
            (None, Ok((x, y))) => clicking(&reading(Aim::Point(x, y), &wanted)?, &place, page)
                .filter(is_known)
                .or_else(|| Some(unread(format!("Click at a point {place}")))),
            // The tool says what it lacks.
            (None, Err(_)) => None,
        },
        Browser::Drag => match (pair(arguments, "from"), pair(arguments, "to")) {
            // Files moves what is dragged, and a dialog's slider sets it.
            (Ok(_), Ok(_)) if page == Page::Desktop => {
                Some(unread(format!("Drag something {place}")))
            }
            (Ok(from), Ok(to)) => {
                let pressed =
                    clicking(&reading(Aim::Point(from.0, from.1), &wanted)?, &place, page)
                        .filter(is_known);
                match (pressed, short(Some(from), Some(to))) {
                    (Some(step), _) => Some(step),
                    (None, true) => Some(unread(format!("Click at a point {place}"))),
                    // A message dropped on “Trash” goes there.
                    (None, false) => reading(Aim::Point(to.0, to.1), &takes_a_drop)?
                        .first()
                        .and_then(|onto| dropping(onto, &place, page)),
                }
            }
            _ => None,
        },
        Browser::Key => {
            let key = string(arguments, "key").ok().flatten().unwrap_or_default();
            let modifiers: Vec<&str> = arguments
                .get("modifiers")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect();
            match pressing(&[modifiers.as_slice(), &[key.as_str()]].concat().join("+")) {
                None => None,
                Some(press) if press.key == Key::Move && page != Page::Desktop => None,
                Some(press) => {
                    let focused = browser::focused_in(&window.id, view.clone(), domicile)?;
                    pressed_in_a_page(&press, focused.as_deref(), &place, page)
                }
            }
        }
        // A page asks before it deletes or sends, and hears the text.
        Browser::AnswerDialog => match arguments.get("accept") {
            Some(Value::Bool(true)) => Some(known(match string(arguments, "text") {
                Ok(Some(text)) => format!("Answer “{text}” to the dialog {place}"),
                _ => format!("Accept the dialog {place}"),
            })),
            _ => None,
        },
        Browser::ChooseFiles => {
            let paths: Vec<&str> = arguments
                .get("paths")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect();
            let to = place.strip_prefix("on ").unwrap_or("the page");
            match paths.split_last() {
                None => None,
                Some((only, [])) => Some(known(format!("Give {only} to {to}"))),
                Some((last, rest)) => Some(known(format!(
                    "Give {} and {last} to {to}",
                    rest.join(", ")
                ))),
            }
        }
        Browser::Type => typing(
            &string(arguments, "text").ok().flatten().unwrap_or_default(),
            &window,
            true,
        ),
        Browser::Navigate => match (string(arguments, "url"), string(arguments, "go")) {
            (Ok(Some(url)), Ok(None)) => opening(&url),
            (Ok(None), Ok(Some(go))) => going(&go, &window, &place),
            // The tool says what it lacks.
            _ => None,
        },
        Browser::Evaluate => Some(spelled_out(format!(
            "Run code {place}: {}",
            string(arguments, "expression")
                .ok()
                .flatten()
                .unwrap_or_default()
        ))),
        _ => unreachable!("only the tools above are read here"),
    };
    Ok(Ok(step))
}

/// A key that may do more than move around.
struct Press {
    /// Such as `Press Ctrl+Enter`.
    said: String,
    /// Ctrl, Alt or Meta is held, which sends from any field.
    held: bool,
    key: Key,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Key {
    /// Or what a terminal takes for it, Ctrl+J and Ctrl+M.
    Enter,
    Space,
    Delete,
    /// Ctrl+V and the like, which give what was copied.
    Paste,
    /// A letter, a digit or a mark: typed in a field, and a shortcut
    /// elsewhere.
    Mark,
    /// One of [`MOVES`].
    Move,
}

/// The press `chord` is, if its key may do anything.
fn pressing(chord: &str) -> Option<Press> {
    let mut keys: Vec<String> = chord.split('+').map(str::to_string).collect();
    let key = keys.pop()?;
    let holds = |start: &str| keys.iter().any(|key| key.to_lowercase().starts_with(start));
    let held = keys
        .iter()
        .any(|key| !key.to_lowercase().starts_with("shift"));
    let pressed = match key.to_lowercase().as_str() {
        "enter" | "return" | "kp_enter" | "iso_enter" | "linefeed" => Key::Enter,
        "j" | "m" if holds("c") => Key::Enter,
        "space" | "kp_space" => Key::Space,
        "delete" | "kp_delete" => Key::Delete,
        "v" if held => Key::Paste,
        "insert" | "kp_insert" if holds("shift") => Key::Paste,
        "paste" | "xf86paste" => Key::Paste,
        moves if !held && MOVES.contains(&moves) => Key::Move,
        _ => Key::Mark,
    };
    let said = keys
        .iter()
        .map(|key| {
            let mut letters = key.chars();
            letters.next().map_or(String::new(), |first| {
                first.to_uppercase().chain(letters).collect()
            })
        })
        .chain([key])
        .collect::<Vec<_>>()
        .join("+");
    Some(Press {
        said: format!("Press {said}"),
        held,
        key: pressed,
    })
}

/// [`risky`] for `press` with the agent's own keyboard, in the window
/// `arguments` name or the one it is in.
fn in_the_seats_window(
    arguments: &Map<String, Value>,
    seat: u32,
    press: Press,
    domicile: &mut impl FnMut(&[String]) -> io::Result<Ran>,
) -> io::Result<Result<Option<Step>, String>> {
    let window = match window_of(arguments, seat, domicile)? {
        Ok(window) => window,
        Err(why) => return Ok(Err(why)),
    };
    let place = place_of(&window);
    let page = Page::of(&window);
    if press.key == Key::Move && page != Page::Desktop {
        return Ok(Ok(None));
    }
    Ok(Ok(
        Focus::of(&window, domicile)?.pressed(&press, &place, page)
    ))
}

/// What may have the keyboard in a window: an element, then those it is in.
enum Focus {
    /// As [`browser::focused_in`] gives it.
    InPage(Option<Vec<Vec<Element>>>),
    InApp {
        focused: Vec<Element>,
        /// Whether the app shows a page.
        web: bool,
    },
}

impl Focus {
    fn of(
        window: &ListedWindow,
        domicile: &mut impl FnMut(&[String]) -> io::Result<Ran>,
    ) -> io::Result<Focus> {
        Ok(match window.kind {
            WindowKind::Browser => Focus::InPage(browser::focused_in(&window.id, None, domicile)?),
            WindowKind::Native => {
                let tree = tree_of(&window.id, domicile)?;
                Focus::InApp {
                    web: shows_a_page(window, tree.as_deref()),
                    focused: tree
                        .into_iter()
                        .flatten()
                        .filter(|node| node.focused)
                        .map(|node| node.element)
                        .next_back()
                        .into_iter()
                        .collect(),
                }
            }
        })
    }

    /// Whether an app shows a page, which gets what is typed there.
    fn on_a_page(&self) -> bool {
        matches!(self, Focus::InApp { web: true, .. })
    }

    /// The step `press` is there, if it waits.
    fn pressed(&self, press: &Press, place: &str, page: Page) -> Option<Step> {
        match self {
            Focus::InPage(focused) => pressed_in_a_page(press, focused.as_deref(), place, page),
            Focus::InApp { focused, web } => {
                let on = |kind| pressed(press, focused, place, page, kind);
                on(WindowKind::Native).or_else(|| web.then(|| on(WindowKind::Browser)).flatten())
            }
        }
    }
}

/// The step `press` is in a page where each of `focused` may have the
/// keyboard ([`browser::focused_in`]), if it waits on any: one known to do
/// something first.
fn pressed_in_a_page(
    press: &Press,
    focused: Option<&[Vec<Element>]>,
    place: &str,
    page: Page,
) -> Option<Step> {
    let on = |chain: &[Element]| pressed(press, chain, place, page, WindowKind::Browser);
    match focused {
        // It could press anything.
        None => on(&[]).or_else(|| Some(unread(format!("{} {place}", press.said)))),
        Some([]) => on(&[]),
        Some(chains) => {
            let mut steps: Vec<Step> = chains.iter().filter_map(|chain| on(chain)).collect();
            let first = steps.iter().position(is_known).unwrap_or(0);
            (!steps.is_empty()).then(|| steps.swap_remove(first))
        }
    }
}

/// The step `press` is with the focus in `focused`, an element and those it
/// is in, in a window of `kind`, if it waits.
fn pressed(
    press: &Press,
    focused: &[Element],
    place: &str,
    page: Page,
    kind: WindowKind,
) -> Option<Step> {
    let what = format!("{} {place}", press.said);
    let native = kind == WindowKind::Native;
    let element = focused.first().filter(|element| !is_a_page(element));
    let field = element.filter(|element| FIELDS.contains(&element.role.as_str()));
    let role = element
        .map(|element| element.role.as_str())
        .unwrap_or_default();
    // A switch turns on with Space, a slider moves with an arrow and Files
    // opens a selected file with Enter.
    let sets = page == Page::Desktop
        && match press.key {
            Key::Enter | Key::Space => CHOSEN.contains(&role),
            Key::Move => SLIDES.contains(&role),
            Key::Delete | Key::Paste | Key::Mark => false,
        };
    match (press.key, field, element) {
        _ if sets => Some(unread(match element.map(|element| shown(&element.name)) {
            Some(name) if !name.is_empty() => format!("{} on “{name}” {place}", press.said),
            _ => what,
        })),
        (Key::Move, ..) => None,
        // A page gets what was copied, wherever the focus is. An app only
        // has it until it is sent.
        (Key::Paste, ..) if !native => Some(unread(format!(
            "{} {place}, which gives it what was copied",
            press.said
        ))),
        (Key::Enter, Some(field), _) => {
            let name = shown(&field.name);
            let named = match name.is_empty() {
                true => "a text field".to_string(),
                false => format!("“{name}”"),
            };
            let searches = field.role == "searchbox" || searches(&words_of(&field.name));
            (press.held || !searches).then(|| known(format!("{} in {named} {place}", press.said)))
        }
        // It edits the text, or types.
        (_, Some(_), _) => None,
        // What is selected: files, messages, rows.
        (Key::Delete, None, _) => Some(known(what)),
        (Key::Enter | Key::Space, None, Some(_)) => {
            pressed_on(focused, place, page).unwrap_or_else(|| {
                // A terminal, or something else that takes the key itself.
                let takes = !focused
                    .first()
                    .is_some_and(|element| HARMLESS.contains(&element.role.as_str()));
                // What a frame focuses may be out of sight.
                let hides = role.starts_with("Iframe");
                (hides || (press.key == Key::Enter && takes)).then(|| unread(what))
            })
        }
        // Space with nothing focused scrolls a page; in an app that says
        // nothing of itself, it types.
        (Key::Enter, None, None) => Some(unread(what)),
        (Key::Space, None, None) => None,
        // In an app that says nothing of itself, or a terminal, a chord can
        // run what was typed. Elsewhere it is the app's own shortcut.
        (Key::Mark | Key::Paste, None, element) if native => (press.held
            && element.is_none_or(|element| {
                ![&PRESSED[..], &HARMLESS[..]]
                    .concat()
                    .contains(&element.role.as_str())
            }))
        .then(|| unread(what)),
        // A page's own shortcut, which could delete or send. With Ctrl it is
        // mostly the browser's.
        (Key::Mark | Key::Paste, None, _) => (!press.held).then(|| unread(what)),
    }
}

/// Whether a field named `words` takes a search or an address to go to, not
/// one to send to, such as an email address.
fn searches(words: &[String]) -> bool {
    let has = |any: &[&str]| words.iter().any(|word| any.contains(&word.as_str()));
    has(&["search", "find", "filter", "url"]) || (has(&["address"]) && has(&["bar"]))
}

/// What Enter or Space does on `focused`: the step it is, if it waits, once
/// that is something to press.
fn pressed_on(focused: &[Element], place: &str, page: Page) -> Option<Option<Step>> {
    focused
        .iter()
        .any(|element| PRESSED.contains(&element.role.as_str()))
        .then(|| {
            clicking(focused, place, page).map(|step| Step {
                what: step.what.replacen("Click", "Press", 1),
                ..step
            })
        })
}

/// The step a click is on the first of `chain`, an element and those it is
/// in, if it waits: by the name of the nearest it presses, or its own.
fn clicking(chain: &[Element], place: &str, page: Page) -> Option<Step> {
    let element = chain
        .iter()
        .find(|element| {
            PRESSED.contains(&element.role.as_str()) || HARMLESS.contains(&element.role.as_str())
        })
        .or(chain.first())?;
    let name = shown(&element.name);
    if HARMLESS.contains(&element.role.as_str()) {
        let changes = page == Page::Desktop && CHOSEN.contains(&element.role.as_str());
        return changes.then(|| unread(format!("Change “{name}” {place}")));
    }
    let link = element.role == "link";
    let button = PRESSED.contains(&element.role.as_str());
    if name.is_empty() {
        let what = match (link, button) {
            (true, _) => return None,
            (_, true) => "an unnamed button",
            (_, false) => "an unnamed element",
        };
        return Some(unread(format!("Click {what} {place}")));
    }
    let words = words_of(&element.name);
    let warned = |at: usize| commits(&words[at..], words.len());
    // A link is named for where it goes, and a page's text can be long: only
    // its first word says what pressing it does.
    let risky = match button && !link {
        true => page == Page::Checkout || (0..words.len()).any(warned),
        false => !words.is_empty() && warned(0),
    };
    let what = format!("Click “{name}” {place}");
    match (risky, page) {
        (true, _) => Some(known(what)),
        (false, Page::Desktop) if button && !link => Some(unread(what)),
        (false, _) => None,
    }
}

/// The step a drop on `element` is, if it waits: a button above, or a folder
/// for what is deleted.
fn dropping(element: &Element, place: &str, page: Page) -> Option<Step> {
    let takes = element.role == "treeitem" || PRESSED.contains(&element.role.as_str());
    let deletes = words_of(&element.name)
        .first()
        .is_some_and(|word| DELETED.contains(&word.as_str()));
    let presses = || clicking(std::slice::from_ref(element), place, page);
    (takes && (deletes || presses().as_ref().is_some_and(is_known))).then(|| {
        known(format!(
            "Drag something onto “{}” {place}",
            shown(&element.name)
        ))
    })
}

/// Whether the first of `words`, the rest of a name `of` words long, says the
/// button commits something. "Cancel" alone only closes what asks.
fn commits(words: &[String], of: usize) -> bool {
    let next = words.get(1).map(String::as_str);
    match words.first().map(String::as_str) {
        Some("cancel") => of > 1,
        Some("check") => next == Some("out"),
        Some("sign") => !matches!(next, Some("in" | "out")),
        Some(word) => WORDS.contains(&word),
        None => false,
    }
}

/// Whether `element` is a page or window itself, focused for want of
/// anything in it.
fn is_a_page(element: &Element) -> bool {
    ["RootWebArea", "WebArea", "frame", "window"].contains(&element.role.as_str())
}

/// `name`'s words, in lower case. A place to break a word, or not to, is no
/// part of it.
fn words_of(name: &str) -> Vec<String> {
    name.replace(['\u{ad}', '\u{200c}', '\u{200d}', '\u{2060}'], "")
        .split(|letter: char| !letter.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(str::to_lowercase)
        .collect()
}

/// `name` on one line, cut to [`LONGEST`] characters.
fn shown(name: &str) -> String {
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    match name.char_indices().nth(LONGEST) {
        None => name,
        Some((end, _)) => format!("{}…", &name[..end]),
    }
}

/// `words` as a terminal would take them, each quoted that needs it.
fn as_typed(words: &[String]) -> String {
    let plain = |word: &str| {
        !word.is_empty()
            && word
                .chars()
                .all(|letter| letter.is_alphanumeric() || "-_./:=@%+,".contains(letter))
    };
    words
        .iter()
        .map(|word| match plain(word) {
            true => word.clone(),
            false => format!("'{}'", word.replace('\'', r"'\''")),
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// The window a tool acts on: the one `arguments` name, or the one seat
/// `seat`'s keyboard is in.
fn window_of(
    arguments: &Map<String, Value>,
    seat: u32,
    domicile: &mut impl FnMut(&[String]) -> io::Result<Ran>,
) -> io::Result<Result<ListedWindow, String>> {
    let windows = match browser::listed(domicile)? {
        Ok(windows) => windows,
        Err(why) => return Ok(Err(why)),
    };
    let named = match string(arguments, "window") {
        Ok(named) => named,
        Err(why) => return Ok(Err(why)),
    };
    Ok(match named {
        Some(shell) if shell == SHELL => Ok(shells_page()),
        Some(id) => windows
            .into_iter()
            .find(|window| window.id == id)
            .ok_or_else(|| format!("there is no window {id}; list_windows lists them")),
        None => focused_window(&windows, Some(seat)).cloned(),
    })
}

/// The shell's own page, as the browser tools name it.
fn shells_page() -> ListedWindow {
    ListedWindow {
        id: SHELL.to_string(),
        kind: WindowKind::Browser,
        title: String::new(),
        app: None,
        pid: None,
        size: None,
        focused: false,
        urgent: false,
        held_by: None,
        focused_by: None,
        url: None,
        private: false,
        engine_id: None,
        views: Vec::new(),
    }
}

/// The site the address `url` is on, if it is on one.
fn host_of(url: &str) -> Option<String> {
    let rest = url.split_once("://")?.1;
    let host = rest.split(['/', '\\', '?', '#']).next()?;
    // What comes before an @ is a name to sign in with, not the site.
    let host = host.rsplit('@').next().unwrap_or(host);
    (!host.is_empty()).then(|| host.to_ascii_lowercase())
}

/// Where `window` is, by its site or app: its title is its page's own word.
fn place_of(window: &ListedWindow) -> String {
    if window.id == SHELL {
        return "on your desktop".to_string();
    }
    // One of Domicile's own apps, whose host is a number. Its title is its own.
    if Page::of(window) == Page::Desktop {
        return format!("in {}", shown(&window.title));
    }
    let host = window.url.as_deref().and_then(host_of);
    match (window.kind, host, &window.app) {
        (WindowKind::Browser, Some(host), _) => format!("on {host}"),
        (_, _, Some(app)) => format!("in {app}"),
        (WindowKind::Browser, ..) => "on a page".to_string(),
        (WindowKind::Native, ..) => "in a window".to_string(),
    }
}

/// Whether the page at `url` looks like one that takes a payment.
fn is_a_checkout(url: &str) -> bool {
    let address = url.split(['?', '#']).next().unwrap_or(url);
    words_of(address).iter().any(|word| {
        [
            "checkout", "payment", "payments", "pay", "billing", "purchase",
        ]
        .contains(&word.as_str())
    })
}

/// An element of a native window's outline.
struct Node {
    element: Element,
    reference: String,
    focused: bool,
}

/// Whether native window `window` is another browser's, or its `tree` holds a
/// page of the web.
fn shows_a_page(window: &ListedWindow, tree: Option<&[Node]>) -> bool {
    window.app.as_deref().is_some_and(|app| {
        words_of(app)
            .iter()
            .any(|word| BROWSERS.contains(&word.as_str()))
    }) || tree
        .into_iter()
        .flatten()
        .any(|node| node.element.role == "document web")
}

/// Native window `window`'s elements, or `None` when it shows none.
fn tree_of(
    window: &str,
    domicile: &mut impl FnMut(&[String]) -> io::Result<Ran>,
) -> io::Result<Option<Vec<Node>>> {
    let ran = domicile(&[
        "accessibility".to_string(),
        "--window".to_string(),
        window.to_string(),
    ])?;
    Ok(ran
        .success
        .then(|| ran.stdout.lines().filter_map(outlined).collect()))
}

/// An outline's line, `- role "name" [ref=ref] text="text" focused`, as the
/// element it says. A name or text is quoted, so it can't pass for the rest.
fn outlined(line: &str) -> Option<Node> {
    let line = line.trim_start().strip_prefix("- ")?;
    let (role, rest) = line.split_at(line.find(['"', '['])?);
    let (name, rest) = match rest.strip_prefix('"') {
        Some(quoted) => quoted.split_at(quoted_end(quoted)?),
        None => ("", rest),
    };
    let rest = rest.trim_start_matches('"').trim_start();
    let (reference, rest) = rest.strip_prefix("[ref=")?.split_once(']')?;
    let states = match rest.trim_start().strip_prefix("text=\"") {
        Some(quoted) => &quoted[quoted_end(quoted)?..],
        None => rest,
    };
    Some(Node {
        element: Element {
            role: role.trim().to_string(),
            name: name.replace("\\\"", "\"").replace("\\n", " "),
        },
        reference: reference.to_string(),
        focused: states.split_whitespace().any(|state| state == "focused"),
    })
}

/// Where the quoted text `quoted` starts with ends, at its closing quote.
fn quoted_end(quoted: &str) -> Option<usize> {
    let mut escaped = false;
    quoted
        .char_indices()
        .find(|(_, letter)| {
            let ends = *letter == '"' && !escaped;
            escaped = *letter == '\\' && !escaped;
            ends
        })
        .map(|(at, _)| at)
}
