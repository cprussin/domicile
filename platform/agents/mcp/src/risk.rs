//! `domicile mcp --ask-first`: which steps wait for the user's yes. A step
//! that sends, pays, deletes or hands something over is known by what its
//! button or link is called. One that runs a program or script, or acts on
//! what can't be read, is told apart as unread, and one that gives a site text
//! of the agent's choosing as carrying, for its client to judge another way.
//! See `docs/AGENTS.md#asking-first`.

use std::io;

use domicile_protocol::{focused_window, ListedWindow, WindowKind};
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
const WORDS: [&str; 36] = [
    "accept",
    "agree",
    "allow",
    "approve",
    "authorize",
    "buy",
    "checkout",
    "commit",
    "confirm",
    "delete",
    "discard",
    "donate",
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
    "reset",
    "revoke",
    "send",
    "share",
    "submit",
    "subscribe",
    "transfer",
    "uninstall",
    "unsubscribe",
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

/// The longest name a step shows, in characters.
const LONGEST: usize = 80;

/// The longest address or text a step shows, in characters.
const LONGEST_CARRIED: usize = 300;

/// How far a drag goes, in pixels, before it is more than a click.
const DRAGGED: f64 = 8.0;

/// The step `tool` with `arguments` waits on a yes for, if it does, or why
/// that can't be told. Agent session `seat` calls it.
pub(super) fn risky(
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
        Tool::Exec => Some(spelled_out(format!("Run {}", as_typed(&words("argv"))))),
        Tool::SendShell => {
            let words = words("words");
            (words.first().is_some_and(|first| first == "exec"))
                .then(|| spelled_out(format!("Run the shell command {}", as_typed(&words))))
        }
        Tool::Open => opening(&text("target")),
        Tool::Click => Some(unread("Click at a point of the screen".to_string())),
        Tool::Drag => short(point("from"), point("to"))
            .then(|| unread("Click at a point of the screen".to_string())),
        Tool::Key => {
            let chord = text("chord");
            match pressing(&chord) {
                None => None,
                Some(press) => return in_the_seats_window(arguments, seat, press, domicile),
            }
        }
        Tool::TypeText => {
            let typed = text("text");
            if typed.contains(['\n', '\r']) {
                let press = Press {
                    said: format!("Type “{}”", carried(&typed)),
                    held: false,
                    enter: true,
                };
                return in_the_seats_window(arguments, seat, press, domicile);
            }
            match window_of(arguments, seat, domicile)? {
                Ok(window) => typing(&typed, &window),
                Err(why) => return Ok(Err(why)),
            }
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
/// for the user's words.
fn typing(text: &str, window: &ListedWindow) -> Option<Step> {
    let what = format!("Type “{}” {}", carried(text), place_of(window));
    match (window.kind, Page::of(window)) {
        (WindowKind::Native, _) => None,
        (WindowKind::Browser, Page::Desktop) => Some(unread(what)),
        (WindowKind::Browser, _) => Some(carries(what, window.url.as_deref().and_then(host_of))),
    }
}

/// `text` on one line, cut to [`LONGEST_CARRIED`] characters. What is left
/// out is counted, as it could be what matters.
fn carried(text: &str) -> String {
    let line = text.replace("\r\n", "⏎").replace(['\n', '\r'], "⏎");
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
    let mut reading = |aim| browser::elements_at(&window.id, view.clone(), aim, &wanted, domicile);
    let step = match tool {
        Browser::Click => match (element, pair(arguments, "at")) {
            (Some(element), _) => match reading(Aim::Element(element))? {
                chain if chain.is_empty() => Some(unread(format!(
                    "Click an element that can’t be read {place}"
                ))),
                chain => clicking(&chain, &place, page),
            },
            (None, Ok((x, y))) => clicking(&reading(Aim::Point(x, y))?, &place, page)
                .filter(is_known)
                .or_else(|| Some(unread(format!("Click at a point {place}")))),
            // The tool says what it lacks.
            (None, Err(_)) => None,
        },
        Browser::Drag => match (pair(arguments, "from"), pair(arguments, "to")) {
            (Ok(from), Ok(to)) => clicking(&reading(Aim::Point(from.0, from.1))?, &place, page)
                .filter(is_known)
                .or_else(|| {
                    short(Some(from), Some(to)).then(|| unread(format!("Click at a point {place}")))
                }),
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
                Some(press) => pressed(press, &reading(Aim::Focus)?, &place, page),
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
        ),
        Browser::Navigate => {
            let url = string(arguments, "url").ok().flatten().unwrap_or_default();
            opening(&url)
        }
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

/// A key that may press or send: Enter, or Space.
struct Press {
    /// Such as `Press Ctrl+Enter`.
    said: String,
    /// Ctrl, Alt or Meta is held, which sends from any field.
    held: bool,
    enter: bool,
}

/// The press `chord` is, if its key is Enter or Space.
fn pressing(chord: &str) -> Option<Press> {
    let mut keys: Vec<String> = chord.split('+').map(str::to_string).collect();
    let key = keys.pop()?;
    let enter = matches!(
        key.to_lowercase().as_str(),
        "enter" | "return" | "kp_enter" | "iso_enter" | "linefeed"
    );
    if !enter && !key.eq_ignore_ascii_case("space") {
        return None;
    }
    let held = keys
        .iter()
        .any(|key| !key.to_lowercase().starts_with("shift"));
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
        enter,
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
    let focused = match window.kind {
        WindowKind::Browser => {
            browser::elements_at(&window.id, None, Aim::Focus, &|_| false, domicile)?
        }
        WindowKind::Native => tree_of(&window.id, domicile)?
            .into_iter()
            .flatten()
            .filter(|node| node.focused)
            .map(|node| node.element)
            .next_back()
            .into_iter()
            .collect(),
    };
    Ok(Ok(pressed(press, &focused, &place, page)))
}

/// The step `press` is with the focus in `focused`, an element and those it
/// is in, if it waits.
fn pressed(press: Press, focused: &[Element], place: &str, page: Page) -> Option<Step> {
    let Some(element) = focused.first().filter(|element| !is_a_page(element)) else {
        // Space with nothing focused scrolls a page; in an app that says
        // nothing of itself, it types.
        return press
            .enter
            .then(|| unread(format!("{} {place}", press.said)));
    };
    if FIELDS.contains(&element.role.as_str()) {
        let name = shown(&element.name);
        let field = match name.is_empty() {
            true => "a text field".to_string(),
            false => format!("“{name}”"),
        };
        let searches = matches!(
            element.role.as_str(),
            "searchbox" | "combobox" | "combo box"
        ) || words_of(&element.name)
            .iter()
            .any(|word| ["search", "find", "address", "url", "filter"].contains(&word.as_str()));
        let sends = press.enter && (press.held || !searches);
        return sends.then(|| known(format!("{} in {field} {place}", press.said)));
    }
    let chain: Vec<Element> = focused.to_vec();
    if chain
        .iter()
        .any(|element| PRESSED.contains(&element.role.as_str()))
    {
        return clicking(&chain, place, page).map(|step| Step {
            what: step.what.replacen("Click", "Press", 1),
            ..step
        });
    }
    // A terminal, or something else that takes the key itself.
    (press.enter && !HARMLESS.contains(&element.role.as_str()))
        .then(|| unread(format!("{} {place}", press.said)))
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
    let warned = |word: &String| WORDS.contains(&word.as_str());
    // A link is named for where it goes, and a page's text can be long: only
    // its first word says what pressing it does.
    let risky = match button && !link {
        true => page == Page::Checkout || words.iter().any(warned),
        false => words.first().is_some_and(warned),
    };
    let what = format!("Click “{name}” {place}");
    match (risky, page) {
        (true, _) => Some(known(what)),
        (false, Page::Desktop) if button && !link => Some(unread(what)),
        (false, _) => None,
    }
}

/// Whether `element` is a page or window itself, focused for want of
/// anything in it.
fn is_a_page(element: &Element) -> bool {
    ["RootWebArea", "WebArea", "frame", "window"].contains(&element.role.as_str())
}

/// `name`'s words, in lower case.
fn words_of(name: &str) -> Vec<String> {
    name.split(|letter: char| !letter.is_alphanumeric())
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
