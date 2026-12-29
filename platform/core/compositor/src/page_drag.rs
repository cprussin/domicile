//! A page's drag over the native windows, as a `wl_data_device` drag.
//!
//! The engine runs the drag. It sends what the drag carries, then each step
//! over a window's `<app>`. Each time the drag is over a window, the seat
//! holds a drag of the compositor's own there, which ends when it leaves.
//!
//! The steps of a drag the browser runs for a native window's
//! (`crate::window_drag`) move that one instead, which the pointer ends.

use std::os::fd::OwnedFd;
use std::sync::Arc;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use domicile_protocol::drag::{Drag, DragItem};
use smithay::input::pointer::{GrabStartData, MotionEvent};
use smithay::input::Seat;
use smithay::reexports::wayland_server::protocol::wl_data_device_manager::DndAction;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::utils::SERIAL_COUNTER;
use smithay::wayland::compositor::with_states;
use smithay::wayland::selection::data_device::{start_dnd, ServerDndGrabHandler, SourceMetadata};
use tracing::{debug, error, warn};

use crate::clipboard;
use crate::surface_commit::window_geometry;
use crate::window_geometry::surface_point;
use crate::DomicileCompositor;

/// `BTN_LEFT`, which holds a drag.
const BTN_LEFT: u32 = 0x110;

/// What the last page drag carried, and the window one is over.
#[derive(Default)]
pub struct PageDrag {
    contents: DragContents,
    /// The window the drag is over, while the seat holds it.
    over: Option<String>,
}

/// What one drag carries. Each offer of it keeps these: a client reads them
/// after the drop, maybe with another drag under way.
#[derive(Clone, Default)]
pub struct DragContents(Arc<[Item]>);

struct Item {
    mime_types: Vec<String>,
    data: Arc<Vec<u8>>,
}

impl PageDrag {
    /// A new drag carries `items`. One whose base64 does not decode is
    /// logged and left out.
    fn carry(&mut self, items: Vec<DragItem>) {
        let items = items
            .into_iter()
            .filter_map(|DragItem { mime_types, data }| match STANDARD.decode(data) {
                Ok(data) => Some(Item {
                    mime_types,
                    data: Arc::new(data),
                }),
                Err(err) => {
                    error!(?mime_types, %err, "the engine sent a drag's contents that do not decode");
                    None
                }
            })
            .collect();
        self.contents = DragContents(items);
    }
}

impl DragContents {
    /// Every type the drag can be dropped as, in the engine's order.
    fn mime_types(&self) -> Vec<String> {
        self.0
            .iter()
            .flat_map(|item| item.mime_types.iter().cloned())
            .collect()
    }

    fn data(&self, mime_type: &str) -> Option<Arc<Vec<u8>>> {
        self.0
            .iter()
            .find(|item| item.mime_types.iter().any(|mime| mime == mime_type))
            .map(|item| item.data.clone())
    }
}

impl DomicileCompositor {
    /// A page starts a new drag. One it never ended leaves its window.
    pub fn a_page_drag_carries(&mut self, items: Vec<DragItem>) {
        self.page_drag_leaves();
        self.page_drag.carry(items);
    }

    /// One step of a page's drag over window `app_id`.
    pub fn a_page_drags(&mut self, app_id: &str, drag: Drag) {
        match drag {
            Drag::Motion { x, y } => self.page_drag_moves(app_id, (x, y)),
            Drag::Leave => self.page_drag_leaves_window(app_id),
            Drag::Drop => self.page_drag_drops(app_id),
        }
    }

    fn page_drag_moves(&mut self, app_id: &str, at: (f64, f64)) {
        let Some(surface) = self.surface_for(app_id) else {
            debug!(%app_id, "a page's drag over a window with no surface");
            self.page_drag_leaves();
            return;
        };
        // As the pointer does, the drag passes over a window the person
        // handed an agent.
        if self.lent_to_an_agent(app_id) {
            self.page_drag_leaves();
            return;
        }
        let at = surface_point(with_states(&surface, window_geometry), at);
        let (surface, at) = self.input_target(surface, at);
        self.yield_to_the_person(&surface, false);
        let entered = self.page_drag.over.replace(app_id.to_string()).is_none();
        if entered && !self.window_drag.is_held() {
            self.start_the_page_drag(at);
        }
        self.move_the_page_drag(Some(surface), at);
    }

    /// A page tells the window its drag enters before the one it leaves, so
    /// only the window the drag is over can end it.
    fn page_drag_leaves_window(&mut self, app_id: &str) {
        if self.page_drag.over.as_deref() == Some(app_id) {
            self.page_drag_leaves();
        }
    }

    /// Ends the drag over the window it is over, dropping nothing.
    pub fn page_drag_leaves(&mut self) {
        if self.page_drag.over.is_some() {
            // Off every window first: ending the grab over one drops there.
            self.move_the_page_drag(None, (0.0, 0.0));
            if self.window_drag.is_held() {
                self.page_drag_is_over_nothing();
            } else {
                self.end_the_page_drag();
            }
        }
    }

    fn page_drag_drops(&mut self, app_id: &str) {
        // The pointer's release drops a window's drag.
        if self.page_drag.over.as_deref() == Some(app_id) && !self.window_drag.is_held() {
            debug!(%app_id, "a page's drag dropped on a window");
            self.end_the_page_drag();
        }
    }

    fn start_the_page_drag(&mut self, at: (f64, f64)) {
        let contents = self.page_drag.contents.clone();
        let mime_types = contents.mime_types();
        debug!(?mime_types, "a page's drag entered a window");
        let (display, seat) = (self.display_handle.clone(), self.seat.clone());
        start_dnd(
            &display,
            &seat,
            self,
            SERIAL_COUNTER.next_serial(),
            Some(GrabStartData {
                focus: None,
                button: BTN_LEFT,
                location: at.into(),
            }),
            None,
            SourceMetadata {
                mime_types,
                // The page is told a copy, so a client may not move.
                dnd_action: DndAction::Copy,
            },
            contents,
        );
    }

    pub fn move_the_page_drag(&mut self, over: Option<WlSurface>, at: (f64, f64)) {
        let pointer = self.seat.get_pointer().unwrap();
        let (serial, time) = (SERIAL_COUNTER.next_serial(), self.now_ms());
        pointer.motion(
            self,
            over.map(|surface| (surface, (0.0, 0.0).into())),
            &MotionEvent {
                location: at.into(),
                serial,
                time,
            },
        );
        pointer.frame(self);
    }

    pub fn page_drag_is_over_nothing(&mut self) {
        self.page_drag.over = None;
    }

    /// Ends the seat's drag, which drops on the window it is over if that
    /// accepted it.
    fn end_the_page_drag(&mut self) {
        self.page_drag.over = None;
        let pointer = self.seat.get_pointer().unwrap();
        let (serial, time) = (SERIAL_COUNTER.next_serial(), self.now_ms());
        pointer.unset_grab(self, serial, time);
        pointer.frame(self);
    }
}

impl ServerDndGrabHandler for DomicileCompositor {
    type DndUserData = DragContents;

    fn send(&mut self, mime_type: String, fd: OwnedFd, _seat: Seat<Self>, contents: &DragContents) {
        let data = contents
            .data(&mime_type)
            .expect("Smithay sends only a type the drag offered");
        let started = self.selections.transfers.start(move || {
            if let Err(err) = clipboard::write_copy(fd, &data, clipboard::PATIENCE) {
                warn!(%mime_type, %err, "a client asked for a drag's contents and did not take them");
            }
        });
        if let Err(err) = started {
            warn!(%err, "a client is taking a drag's contents, and gets nothing");
        }
    }
}
