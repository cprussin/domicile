//! A native window's drag, taken to the window under the pointer.
//!
//! The page captures the pointer for the window that was pressed, so until
//! the release it names that window, with points past its edges. While that
//! window drags something, the window under each point is found here, from
//! where the page last put each one.

use domicile_scene::{Bounds, Point};
use smithay::input::Seat;
use smithay::reexports::wayland_server::protocol::wl_data_source::WlDataSource;
use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::wayland::selection::data_device::ClientDndGrabHandler;
use tracing::debug;

use crate::windows::is_held;
use crate::DomicileCompositor;

/// The drag a native window started with the pointer, while the seat holds it.
#[derive(Default)]
pub struct WindowDrag {
    /// The window that was pressed.
    from: Option<String>,
}

/// A native window the page shows.
struct Placed {
    app_id: String,
    bounds: Bounds,
    /// Its size in its client's units, which the page may draw at another.
    size: (f64, f64),
    layer: Layer,
    /// Whether it has the keyboard.
    focused: bool,
}

/// How windows stack, top first.
#[derive(PartialEq, Eq, PartialOrd, Ord)]
enum Layer {
    Menu,
    Floating,
    /// Tiled, maximized or fullscreen.
    Tiled,
}

impl Placed {
    /// Where `at`, in the client's units, is on the page.
    fn on_the_page(&self, at: (f64, f64)) -> Point {
        let (x, y) = self.scale();
        Point::new(self.bounds.min.x + at.0 * x, self.bounds.min.y + at.1 * y)
    }

    /// Where `point` of the page is, in the client's units.
    fn within(&self, point: Point) -> (f64, f64) {
        let (x, y) = self.scale();
        (
            (point.x - self.bounds.min.x) / x,
            (point.y - self.bounds.min.y) / y,
        )
    }

    /// The page's pixels per unit of the client's.
    fn scale(&self) -> (f64, f64) {
        let Bounds { min, max } = self.bounds;
        ((max.x - min.x) / self.size.0, (max.y - min.y) / self.size.1)
    }

    fn holds(&self, point: Point) -> bool {
        let Bounds { min, max } = self.bounds;
        (min.x..max.x).contains(&point.x) && (min.y..max.y).contains(&point.y)
    }

    fn area(&self) -> f64 {
        let Bounds { min, max } = self.bounds;
        (max.x - min.x) * (max.y - min.y)
    }
}

/// The window under `point`.
///
/// The page knows the stacking and does not say it. Where two windows of a
/// layer overlap, the one with the keyboard wins, then the smaller.
fn under(windows: &[Placed], point: Point) -> Option<&Placed> {
    windows
        .iter()
        .filter(|window| window.holds(point))
        .min_by(|a, b| {
            a.layer
                .cmp(&b.layer)
                .then(b.focused.cmp(&a.focused))
                .then(a.area().total_cmp(&b.area()))
        })
}

impl ClientDndGrabHandler for DomicileCompositor {
    /// A finger's drag stays in its window, and an agent's goes where the
    /// agent points.
    fn started(
        &mut self,
        _source: Option<WlDataSource>,
        _icon: Option<WlSurface>,
        seat: Seat<Self>,
    ) {
        let pressed = seat.get_pointer().is_some_and(|it| it.is_grabbed());
        if seat == self.seat && pressed {
            debug!(from = ?self.pointer.app, "a window started a drag");
            self.window_drag.from = self.pointer.app.clone();
        }
    }

    fn dropped(&mut self, _target: Option<WlSurface>, _validated: bool, seat: Seat<Self>) {
        if seat == self.seat {
            self.window_drag.from = None;
        }
    }
}

impl DomicileCompositor {
    /// The window the pointer is over, and where in it, when the page says it
    /// is `at` in `app_id`. That is another window, or none, only while
    /// `app_id` drags something.
    pub fn pointed_at(&self, app_id: String, at: (f64, f64)) -> Option<(String, (f64, f64))> {
        if self.window_drag.from.as_ref() != Some(&app_id) {
            return Some((app_id, at));
        }
        let windows = self.placed_windows();
        // A shell that does not say where its windows are keeps the drag in
        // the one that was pressed.
        let Some(from) = windows.iter().find(|window| window.app_id == app_id) else {
            return Some((app_id, at));
        };
        let point = from.on_the_page(at);
        under(&windows, point).map(|over| (over.app_id.clone(), over.within(point)))
    }

    /// Every window and menu the page shows, where it last put it.
    fn placed_windows(&self) -> Vec<Placed> {
        let focused = self.seat.get_keyboard().unwrap().current_focus();
        let host = self.hub.host.lock().unwrap();
        let windows = self
            .held_frames
            .shown(&self.app_bounds)
            .filter_map(|(app_id, bounds)| {
                let toplevel = self.toplevel_for(app_id)?;
                Some(Placed {
                    app_id: app_id.clone(),
                    bounds: *bounds,
                    size: host.windows.app(app_id)?.size?,
                    layer: if is_held(&toplevel) {
                        Layer::Tiled
                    } else {
                        Layer::Floating
                    },
                    focused: focused.as_ref() == Some(toplevel.wl_surface()),
                })
            });
        let menus = self.popups.iter().filter_map(|(app_id, popup)| {
            let size = popup.with_pending_state(|state| state.geometry.size);
            Some(Placed {
                app_id: app_id.clone(),
                bounds: self.popup_bounds(popup)?,
                size: (f64::from(size.w), f64::from(size.h)),
                layer: Layer::Menu,
                focused: focused.as_ref() == Some(popup.wl_surface()),
            })
        });
        windows.chain(menus).collect()
    }
}

#[cfg(test)]
mod tests {
    use domicile_scene::{Bounds, Point};

    use super::{under, Layer, Placed};

    fn placed(app_id: &str, layer: Layer, focused: bool, corner: f64, size: f64) -> Placed {
        Placed {
            app_id: app_id.to_string(),
            bounds: Bounds {
                min: Point::new(corner, corner),
                max: Point::new(corner + size, corner + size),
            },
            size: (size, size),
            layer,
            focused,
        }
    }

    #[test]
    fn where_windows_overlap_the_one_on_top_is_under_the_pointer() {
        let windows = [
            placed("tile", Layer::Tiled, true, 0.0, 100.0),
            placed("float", Layer::Floating, false, 20.0, 60.0),
            placed("dialog", Layer::Floating, false, 40.0, 20.0),
            placed("menu", Layer::Menu, false, 55.0, 50.0),
        ];
        let at = |at: f64| under(&windows, Point::new(at, at)).map(|window| window.app_id.as_str());

        assert_eq!(at(10.0), Some("tile"));
        assert_eq!(at(30.0), Some("float"));
        assert_eq!(at(45.0), Some("dialog"));
        assert_eq!(at(58.0), Some("menu"));
        // Past the tile's edge.
        assert_eq!(at(104.0), Some("menu"));
        assert_eq!(at(110.0), None);
    }

    #[test]
    fn a_float_with_the_keyboard_is_over_a_smaller_one() {
        let windows = [
            placed("small", Layer::Floating, false, 0.0, 50.0),
            placed("raised", Layer::Floating, true, 0.0, 100.0),
        ];

        let over = under(&windows, Point::new(10.0, 10.0));

        assert_eq!(over.map(|window| window.app_id.as_str()), Some("raised"));
    }
}
