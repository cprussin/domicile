//! What a failed `domicile screenshot` or `domicile screen-record` tells the
//! user on the desk.
//!
//! The launcher's entries and a binding run them with nobody watching their
//! output. The dialog or the recording's toolbar has closed by then, so the
//! picture or the video would look saved.

use domicile_control::Request;

/// The notification's title when `request` failed, or `None` when the
/// command's own output says enough: it captures nothing, or its stderr is not
/// the journal's (`journal`).
pub fn unsaved(request: &Request, journal: bool) -> Option<&'static str> {
    match request {
        Request::Screenshot { .. } if journal => Some("Your screenshot wasn't saved"),
        Request::ScreenRecord { .. } if journal => Some("Your screen recording wasn't saved"),
        _ => None,
    }
}
