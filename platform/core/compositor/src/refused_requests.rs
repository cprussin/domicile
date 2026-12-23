//! Requests a client can make that Smithay or a library under it does not
//! survive, refused before they reach it. Any app can make them, and the
//! desktop must outlive any app.

use std::fs::File;
use std::io::Write as _;
use std::os::fd::OwnedFd;

use smithay::reexports::rustix::fs::{memfd_create, MemfdFlags};
use smithay::reexports::wayland_protocols::wp::linux_dmabuf::zv1::server::zwp_linux_buffer_params_v1::{
    self, ZwpLinuxBufferParamsV1,
};
use smithay::reexports::wayland_server::{
    backend::ClientId,
    protocol::{
        wl_subcompositor::{self, WlSubcompositor},
        wl_subsurface::{self, WlSubsurface},
        wl_surface::WlSurface,
    },
    Client, DataInit, Dispatch, DisplayHandle, Resource as _,
};
use smithay::wayland::compositor::{
    get_children, get_parent, CompositorState, SubsurfaceUserData,
};
use smithay::wayland::dmabuf::{DmabufParamsData, DmabufState};

use crate::DomicileCompositor;

/// `DRM_FORMAT_BIG_ENDIAN`: a flag, not a format.
const NO_FORMAT: u32 = 1 << 31;

/// Far more than any keymap: a full one is under 100 KiB.
const LARGEST_KEYMAP: u32 = 1 << 20;

/// How deep a client may nest surfaces, or menus. No app comes near it, and
/// every step in is a call inside the last one, and a walk back out.
pub const DEEPEST: usize = 64;

/// How many surfaces a client may nest in one window. A commit compares each
/// with every other.
const MOST_NESTED: usize = 1024;

/// How many surfaces are nested in `surface`, at any level.
fn count_under(surface: &WlSurface) -> usize {
    get_children(surface)
        .iter()
        .map(|child| 1 + count_under(child))
        .sum()
}

/// The surface `surface` is nested in at the top, or itself.
fn root_of(surface: &WlSurface) -> WlSurface {
    std::iter::successors(Some(surface.clone()), get_parent)
        .last()
        .expect("a surface is in its own tree")
}

/// How many levels of surfaces are nested in `surface`.
fn levels_under(surface: &WlSurface) -> usize {
    get_children(surface)
        .iter()
        .map(|child| 1 + levels_under(child))
        .max()
        .unwrap_or(0)
}

/// How many levels nest `surface`.
fn levels_over(surface: &WlSurface) -> usize {
    std::iter::successors(get_parent(surface), get_parent).count()
}

impl Dispatch<WlSubcompositor, ()> for DomicileCompositor {
    /// Refuses surfaces nested past [`DEEPEST`] or [`MOST_NESTED`].
    fn request(
        state: &mut Self,
        client: &Client,
        subcompositor: &WlSubcompositor,
        request: wl_subcompositor::Request,
        data: &(),
        display: &DisplayHandle,
        init: &mut DataInit<'_, Self>,
    ) {
        match &request {
            wl_subcompositor::Request::GetSubsurface {
                surface, parent, ..
            } if levels_over(parent) + 1 + levels_under(surface) > DEEPEST => {
                subcompositor.post_error(
                    wl_subcompositor::Error::BadSurface,
                    "The surfaces are nested too deep.",
                );
            }
            wl_subcompositor::Request::GetSubsurface {
                surface, parent, ..
            } if count_under(&root_of(parent)) + 1 + count_under(surface) > MOST_NESTED => {
                subcompositor.post_error(
                    wl_subcompositor::Error::BadSurface,
                    "The window has too many surfaces.",
                );
            }
            _ => <CompositorState as Dispatch<WlSubcompositor, _, Self>>::request(
                state,
                client,
                subcompositor,
                request,
                data,
                display,
                init,
            ),
        }
    }
}

impl Dispatch<WlSubsurface, SubsurfaceUserData> for DomicileCompositor {
    /// Refuses a subsurface placed next to itself. Smithay takes it out of its
    /// parent's stack, then puts it back past the end.
    fn request(
        state: &mut Self,
        client: &Client,
        subsurface: &WlSubsurface,
        request: wl_subsurface::Request,
        data: &SubsurfaceUserData,
        display: &DisplayHandle,
        init: &mut DataInit<'_, Self>,
    ) {
        match &request {
            wl_subsurface::Request::PlaceAbove { sibling }
            | wl_subsurface::Request::PlaceBelow { sibling }
                if sibling == data.surface() =>
            {
                subsurface.post_error(
                    wl_subsurface::Error::BadSurface,
                    "A subsurface is not a sibling of its own.",
                );
            }
            _ => <CompositorState as Dispatch<WlSubsurface, _, Self>>::request(
                state, client, subsurface, request, data, display, init,
            ),
        }
    }

    fn destroyed(
        state: &mut Self,
        client: ClientId,
        subsurface: &WlSubsurface,
        data: &SubsurfaceUserData,
    ) {
        <CompositorState as Dispatch<WlSubsurface, _, Self>>::destroyed(
            state, client, subsurface, data,
        );
    }
}

impl Dispatch<ZwpLinuxBufferParamsV1, DmabufParamsData> for DomicileCompositor {
    /// Refuses [`NO_FORMAT`]. Smithay names the format in its error, and the
    /// crate that names formats panics on this one.
    fn request(
        state: &mut Self,
        client: &Client,
        params: &ZwpLinuxBufferParamsV1,
        request: zwp_linux_buffer_params_v1::Request,
        data: &DmabufParamsData,
        display: &DisplayHandle,
        init: &mut DataInit<'_, Self>,
    ) {
        match request {
            zwp_linux_buffer_params_v1::Request::Create {
                format: NO_FORMAT, ..
            }
            | zwp_linux_buffer_params_v1::Request::CreateImmed {
                format: NO_FORMAT, ..
            } => params.post_error(
                zwp_linux_buffer_params_v1::Error::InvalidFormat,
                "DRM_FORMAT_BIG_ENDIAN is not a format.",
            ),
            request => <DmabufState as Dispatch<ZwpLinuxBufferParamsV1, _, Self>>::request(
                state, client, params, request, data, display, init,
            ),
        }
    }

    fn destroyed(
        state: &mut Self,
        client: ClientId,
        params: &ZwpLinuxBufferParamsV1,
        data: &DmabufParamsData,
    ) {
        <DmabufState as Dispatch<ZwpLinuxBufferParamsV1, _, Self>>::destroyed(
            state, client, params, data,
        );
    }
}

/// A copy of the first `size` bytes of a client's `keymap`, or `None` if it
/// has fewer or they can't be a keymap.
///
/// Smithay maps the file it is given into memory, and reading past its end, or
/// where its client then cut it short, ends the process with `SIGBUS`.
pub fn copied_keymap(keymap: OwnedFd, size: u32) -> Option<OwnedFd> {
    let keymap = File::from(keymap);
    // Not a pipe, whose client could keep the read waiting.
    let is_a_file = keymap.metadata().is_ok_and(|about| about.is_file());
    if !is_a_file || !(1..=LARGEST_KEYMAP).contains(&size) {
        return None;
    }
    let mut text = vec![0; size as usize];
    let mut at = 0;
    while at < text.len() {
        match std::os::unix::fs::FileExt::read_at(&keymap, &mut text[at..], at as u64) {
            Ok(read) if read > 0 => at += read,
            _ => return None,
        }
    }
    let mut copy = File::from(memfd_create("keymap", MemfdFlags::CLOEXEC).ok()?);
    copy.write_all(&text).ok()?;
    Some(copy.into())
}

#[cfg(test)]
mod tests {
    use std::fs::File;
    use std::io::{Read as _, Seek as _, Write as _};
    use std::os::fd::OwnedFd;

    use super::{copied_keymap, LARGEST_KEYMAP};

    fn holding(text: &[u8]) -> OwnedFd {
        let mut file = tempfile::tempfile().expect("a file");
        file.write_all(text).expect("the file takes the text");
        file.into()
    }

    #[test]
    fn a_keymap_is_copied_up_to_its_size() {
        let copy = copied_keymap(holding(b"xkb_keymap\0 and more"), 11).expect("a copy");
        let mut copy = File::from(copy);
        let mut text = String::new();
        copy.rewind().expect("the copy can be read");
        copy.read_to_string(&mut text).expect("the copy is text");
        assert_eq!(text, "xkb_keymap\0");
    }

    #[test]
    fn a_keymap_shorter_than_its_size_is_refused() {
        assert!(copied_keymap(holding(b"xkb"), 4).is_none());
    }

    #[test]
    fn an_empty_or_huge_keymap_is_refused() {
        assert!(copied_keymap(holding(b"xkb"), 0).is_none());
        let huge = tempfile::tempfile().expect("a file");
        huge.set_len(u64::from(LARGEST_KEYMAP) + 1)
            .expect("the file grows");
        assert!(copied_keymap(huge.into(), LARGEST_KEYMAP + 1).is_none());
    }

    #[test]
    fn a_pipe_is_refused_unread() {
        let (reader, _writer) = std::io::pipe().expect("a pipe");
        assert!(copied_keymap(reader.into(), 4).is_none());
    }
}
