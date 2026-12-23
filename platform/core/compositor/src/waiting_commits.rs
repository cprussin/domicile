//! Shared-memory frames wait until every client's requests are read, so only
//! the newest of each surface is copied.
//!
//! A copy takes longer than a client takes to queue the next frame, so a
//! client that ignores its frame callbacks would otherwise queue faster than
//! the compositor copies, and make a new buffer for each frame.
//!
//! The commit stays in the surface's state meanwhile. Smithay merges the next
//! one into it: it releases the buffer replaced, adds up the damage and the
//! frame callbacks, and discards the presentation feedback.

use smithay::reexports::wayland_server::protocol::wl_surface::WlSurface;
use smithay::reexports::wayland_server::Resource as _;
use smithay::wayland::compositor::{with_states, BufferAssignment, SurfaceAttributes};

use crate::surface_commit::{committed_buffer, CommittedBuffer};
use crate::DomicileCompositor;

/// The surfaces whose commits wait, in the order they last committed.
#[derive(Default)]
pub struct WaitingCommits {
    surfaces: Vec<WlSurface>,
}

impl WaitingCommits {
    /// Last, even if it waited already: a subsurface's commit comes before its
    /// parent's.
    fn wait(&mut self, surface: &WlSurface) {
        self.forget(surface);
        self.surfaces.push(surface.clone());
    }

    fn forget(&mut self, surface: &WlSurface) {
        self.surfaces.retain(|waiting| waiting != surface);
    }

    fn any_of_the_client_of(&self, surface: &WlSurface) -> bool {
        self.surfaces
            .iter()
            .any(|waiting| same_client(waiting, surface))
    }

    /// Takes the ones of `surface`'s client.
    fn take_of_the_client_of(&mut self, surface: &WlSurface) -> Vec<WlSurface> {
        self.surfaces
            .extract_if(.., |waiting| same_client(waiting, surface))
            .collect()
    }

    fn take(&mut self) -> Vec<WlSurface> {
        std::mem::take(&mut self.surfaces)
    }
}

impl DomicileCompositor {
    /// Applies `surface`'s commit, or has it wait if it may.
    pub fn apply_or_wait(&mut self, surface: &WlSurface) {
        if self.may_wait(surface) {
            self.waiting_commits.wait(surface);
        } else {
            // What waits of this surface is part of this commit.
            self.waiting_commits.forget(surface);
            let earlier = self.waiting_commits.take_of_the_client_of(surface);
            self.apply_in_order(earlier);
            self.apply(surface);
        }
    }

    /// Applies every waiting commit.
    pub fn apply_the_waiting_commits(&mut self) {
        let waiting = self.waiting_commits.take();
        self.apply_in_order(waiting);
    }

    fn apply_in_order(&mut self, surfaces: Vec<WlSurface>) {
        for surface in surfaces.iter().filter(|surface| surface.is_alive()) {
            self.apply(surface);
        }
    }

    fn apply(&mut self, surface: &WlSurface) {
        self.apply_the_commit(surface);
        self.tell_the_held_moves(surface);
    }

    /// Whether `surface`'s commit draws a window already shown from shared
    /// memory, or has no buffer and follows one that waits. Mapping and hiding
    /// a window never wait.
    fn may_wait(&self, surface: &WlSurface) -> bool {
        with_states(surface, |states| {
            let mut attributes = states.cached_state.get::<SurfaceAttributes>();
            match &attributes.current().buffer {
                Some(BufferAssignment::NewBuffer(buffer)) => {
                    self.shows_a_buffer(surface)
                        && matches!(
                            committed_buffer(buffer),
                            Some(CommittedBuffer::Pixels { .. })
                        )
                }
                Some(BufferAssignment::Removed) => false,
                None => self.waiting_commits.any_of_the_client_of(surface),
            }
        })
    }
}

fn same_client(one: &WlSurface, other: &WlSurface) -> bool {
    one.id().same_client_as(&other.id())
}
