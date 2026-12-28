//! A native window's drag, handed to the browser so a page can take it.
//!
//! The window's own `wl_data_device` drag stays on the seat, for the native
//! windows. The browser runs one of its own beside it with the same contents,
//! and says each step of it over a window's `<app>` (`crate::page_drag`), which
//! moves the window's. The release of the pointer ends both.

use std::os::fd::{AsFd as _, OwnedFd};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use domicile_host::clipboard::{LONGEST_COPY, LONGEST_IMAGE};
use domicile_protocol::drag::DragItem;
use domicile_protocol::HostMessage;
use smithay::input::Seat;
use smithay::reexports::wayland_server::protocol::wl_data_source::WlDataSource;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::wayland::selection::data_device::{with_source_metadata, ClientDndGrabHandler};
use tracing::{debug, error, warn};

use crate::client_requests::ClientRequest;
use crate::clipboard;
use crate::DomicileCompositor;

/// What a page can be dropped, each by the names clients offer it as, best
/// first. Nothing else is asked of a client before the drop.
const TAKEN: [&[&str]; 5] = [
    &["text/uri-list"],
    &["text/x-moz-url"],
    &["text/html"],
    &[
        "text/plain;charset=utf-8",
        "UTF8_STRING",
        "text/plain",
        "STRING",
        "TEXT",
    ],
    &["image/png", "image/jpeg", "image/gif", "image/webp"],
];

/// The drag a native window started with the pointer, while the seat holds it.
#[derive(Default)]
pub struct WindowDrag {
    held: bool,
    /// The last one's number. They start from the clock, so they grow across
    /// compositor restarts: the browser keeps the first of each, as every
    /// page's channel hears it.
    serial: Option<u64>,
}

impl WindowDrag {
    pub fn is_held(&self) -> bool {
        self.held
    }

    fn next_serial(&mut self) -> u64 {
        let serial = self.serial.map_or_else(
            || {
                SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map_or(1, |since| {
                        u64::try_from(since.as_micros()).unwrap_or(u64::MAX / 2)
                    })
            },
            |last| last + 1,
        );
        self.serial = Some(serial);
        serial
    }
}

/// The types to ask a client that offers `offered` for.
fn asked(offered: &[String]) -> Vec<String> {
    let has = |name: &&&str| offered.iter().any(|mime| mime == **name);
    TAKEN
        .iter()
        .filter_map(|names| names.iter().find(has))
        .map(ToString::to_string)
        .collect()
}

impl ClientDndGrabHandler for DomicileCompositor {
    /// A finger's drag stays among native windows, as an agent's does.
    fn started(
        &mut self,
        source: Option<WlDataSource>,
        _icon: Option<WlSurface>,
        seat: Seat<Self>,
    ) {
        let pointed = self.seat.get_pointer().is_some_and(|it| it.is_grabbed());
        if seat == self.seat && pointed {
            self.window_drag.held = true;
            let serial = self.window_drag.next_serial();
            // With no source, the window only drags to itself.
            if let Some(source) = source {
                self.read_a_window_drag(&source, serial);
            }
        }
    }

    fn dropped(&mut self, _target: Option<WlSurface>, _validated: bool, seat: Seat<Self>) {
        if seat == self.seat {
            self.window_drag.held = false;
            self.page_drag_is_over_nothing();
        }
    }
}

impl DomicileCompositor {
    /// Asks the client for what its drag carries. Read on a thread, as it may
    /// write slowly; it writes once the requests go out at the flush.
    fn read_a_window_drag(&mut self, source: &WlDataSource, serial: u64) {
        let offered = with_source_metadata(source, |offered| offered.mime_types.clone())
            .expect("Smithay hands on only sources it made");
        let mut reads: Vec<(String, OwnedFd)> = Vec::new();
        for mime_type in asked(&offered) {
            match clipboard::pipe() {
                Ok((ours, theirs)) => {
                    source.send(mime_type.clone(), theirs.as_fd());
                    reads.push((mime_type, ours));
                }
                Err(err) => error!(%err, "no pipe to read a window's drag over"),
            }
        }
        debug!(?offered, "a window started a drag");
        let hub = self.hub.clone();
        thread::spawn(move || {
            let items: Vec<_> = reads
                .into_iter()
                .filter_map(|(mime_type, ours)| {
                    let longest = if mime_type.starts_with("image/") {
                        LONGEST_IMAGE
                    } else {
                        LONGEST_COPY
                    };
                    match clipboard::read_copy(ours, longest, clipboard::PATIENCE) {
                        Ok(data) => Some(DragItem {
                            mime_types: vec![mime_type],
                            data: STANDARD.encode(data),
                        }),
                        Err(err) => {
                            warn!(%mime_type, %err, "a window did not hand over what it drags");
                            None
                        }
                    }
                })
                .collect();
            // With nothing a page takes, the browser's drag still moves the
            // window's.
            hub.send_request(ClientRequest::WindowDragRead { serial, items });
        });
    }

    /// Hands the browser the drag `serial`, unless it ended meanwhile.
    pub fn read_what_a_window_drags(&mut self, serial: u64, items: Vec<DragItem>) {
        if self.window_drag.held && self.window_drag.serial == Some(serial) {
            // The window that was pressed keeps the pointer until the browser
            // takes it, and the drag dropped on a page would drop there.
            self.move_the_page_drag(None, (0.0, 0.0));
            self.hub
                .broadcast(HostMessage::WindowDrag { serial, items });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::asked;

    #[test]
    fn each_thing_is_asked_for_once_as_its_best_type() {
        let offered = [
            "TEXT",
            "text/plain",
            "text/plain;charset=utf-8",
            "image/jpeg",
            "text/uri-list",
            "application/x-secret",
        ]
        .map(String::from);
        assert_eq!(
            asked(&offered),
            ["text/uri-list", "text/plain;charset=utf-8", "image/jpeg"]
        );
        assert!(asked(&[]).is_empty());
    }
}
