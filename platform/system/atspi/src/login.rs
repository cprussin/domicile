//! A native window's login form: its username and password fields, found by
//! role and by where they are on screen, and filled in.

use std::collections::HashSet;

use crate::{act_on, state, Accessible, Act, Element, Unreadable, MOST, PASSWORD_ROLE};

/// Where an element is in its window, in logical pixels from its top left.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Place {
    pub x: i32,
    pub y: i32,
}

/// The fields a login goes in. A form that asks in two steps shows one at a
/// time.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LoginForm {
    Username(Element),
    Password(Element),
    Both {
        username: Element,
        password: Element,
    },
}

/// A one-line field someone can type in.
struct Field {
    element: Element,
    place: Place,
    password: bool,
    focused: bool,
}

/// The login form `window` shows, or `None` for a window with none.
///
/// The password is the focused password field, else the topmost. The username
/// is the nearest field above it: apps list their fields in any order, so
/// only their places say which belong together. With no password field, a
/// focused field is a username asked for on its own.
pub fn login_form(
    bus: &mut impl Accessible,
    window: &Element,
) -> Result<Option<LoginForm>, String> {
    let mut fields = Vec::new();
    collect(bus, window, &mut fields, &mut HashSet::new())?;
    let password = fields
        .iter()
        .filter(|field| field.password)
        .min_by_key(|field| (!field.focused, field.place.y, field.place.x));
    let Some(password) = password else {
        return Ok(fields
            .into_iter()
            .find(|field| field.focused)
            .map(|field| LoginForm::Username(field.element)));
    };
    let username = fields
        .iter()
        .filter(|field| !field.password)
        .filter(|field| (field.place.y, field.place.x) < (password.place.y, password.place.x))
        .max_by_key(|field| (field.place.y, field.place.x));
    Ok(Some(match username {
        Some(username) => LoginForm::Both {
            username: username.element.clone(),
            password: password.element.clone(),
        },
        None => LoginForm::Password(password.element.clone()),
    }))
}

/// Adds each field under `element` to `fields`, in the tree's order.
fn collect(
    bus: &mut impl Accessible,
    element: &Element,
    fields: &mut Vec<Field>,
    seen: &mut HashSet<Element>,
) -> Result<(), Unreadable> {
    // An app whose tree loops back on itself would never end.
    if seen.len() >= MOST || !seen.insert(element.clone()) {
        return Ok(());
    }
    let described = bus.describe(element)?;
    if !described.has(state::VISIBLE) {
        return Ok(());
    }
    if described.has(state::EDITABLE)
        && described.has(state::SHOWING)
        && !described.has(state::MULTI_LINE)
    {
        fields.push(Field {
            element: element.clone(),
            place: bus.place(element)?,
            password: described.role == PASSWORD_ROLE,
            focused: described.has(state::FOCUSED),
        });
    }
    for child in bus.children(element)? {
        match collect(bus, &child, fields, seen) {
            // Gone since it was listed, as a closed tooltip is, or its app
            // can't answer for it. The form may be beside it.
            Ok(()) | Err(Unreadable::Element(_)) => {}
            Err(why) => return Err(why),
        }
    }
    Ok(())
}

/// Puts a login in the fields of a form process `pid` shows. A password goes
/// only in a field that is still a password's.
pub fn fill(
    bus: &mut impl Accessible,
    pid: u32,
    username: Option<(&Element, &str)>,
    password: Option<(&Element, &str)>,
) -> Result<(), String> {
    if let Some((field, _)) = password {
        let role = bus.describe(field)?.role;
        if role != PASSWORD_ROLE {
            return Err(format!(
                "{} is a {role}, not a password field",
                field.reference()
            ));
        }
    }
    for (field, value) in username.into_iter().chain(password) {
        act_on(bus, pid, field, &Act::SetText(value.to_string()))?;
    }
    Ok(())
}
