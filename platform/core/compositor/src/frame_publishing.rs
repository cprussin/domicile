//! Handing a committed app frame to the engine: its dmabuf, or a copy of its shm
//! buffer (see `crate::uploads`), on the GPU or in memory for an engine on the
//! CPU (see `crate::memory_frames`).

use std::os::fd::OwnedFd;
use std::time::Instant;

use smithay::backend::allocator::dmabuf::Dmabuf;
use smithay::backend::allocator::Buffer as _;
use smithay::backend::renderer::gles::{GlesError, GlesRenderer, GlesTexture};
use smithay::reexports::wayland_server::protocol::{wl_buffer, wl_surface::WlSurface};
use smithay::utils::Rectangle;
use smithay::wayland::compositor::with_states;
use smithay::wayland::dmabuf::get_dmabuf;
use smithay::wayland::shm::with_buffer_contents;
use tracing::{error, info};

use crate::buffer_transform::Sampled;
use crate::dmabuf_descriptor::descriptor_from;
use crate::engine::NEWEST_BOX;
use crate::engine_session::{EngineSession, Refused, Remapped, Submission, Submitted};
use crate::frame_descriptor::FrameDescriptor;
use crate::frame_pacing::Paced;
use crate::memory_frames::{MemoryError, MemoryFrame};
use crate::shm_upload::{render_modifiers, shm_shape, upload_fourcc, CopyError};
use crate::single_pixel::SinglePixel;
use crate::surface_commit::{committed_buffer, CommittedBuffer, Mapping};
use crate::uploads::{Area, Shape, Stale, UploadId, Uploads};
use crate::window_geometry::Configured;
use crate::DomicileCompositor;
use crate::{advertise_dmabuf, casting, engine_damage, gbm, shm_upload};

/// What became of a committed app frame. See
/// [`DomicileCompositor::publish_frame`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Published {
    /// The engine did not take it; the window keeps its previous frame.
    NotShown,
    /// The engine samples the client's dmabuf directly, so viz owns it until
    /// released.
    Held,
    /// The engine took a copy, so the client's buffer is already free.
    /// `texture` is the format the surface's shm texture holds it in: `None`
    /// for a copy that did not go through it, a single pixel's.
    Copied { texture: Option<u32> },
    /// The frame waits for a page to embed the window (see `engine_waiting`)
    /// or for its buffer's import (see `engine_imports`). `held` is as in
    /// [`Published::Held`].
    Waiting { held: bool },
}

/// An app's commit with a buffer, as [`DomicileCompositor::publish_frame`]
/// shows it.
pub struct Commit<'a> {
    pub surface: &'a WlSurface,
    pub buffer: &'a wl_buffer::WlBuffer,
    pub sampled: Sampled,
    /// See [`Mapping::pixels_a_point`].
    pub pixels_a_point: (f64, f64),
    /// The box to show it at. See [`crate::configure_answers`].
    pub at_box: u64,
    /// That box's size in device pixels, if the compositor knows it.
    pub box_size: Option<(u32, u32)>,
    /// The client's damage in buffer pixels, `(x, y, width, height)`. `None`
    /// when unknown or not exact.
    pub damage: Option<(i32, i32, i32, i32)>,
}

/// A compositor buffer an shm frame is copied into.
#[derive(Debug)]
pub enum Upload {
    /// On the GPU, for an engine that composites there.
    Gpu(Dmabuf),
    /// In memory, for an engine on the CPU.
    Memory(MemoryFrame),
}

impl Upload {
    /// The buffer for the engine. Borrows its fds.
    pub fn describe(&self) -> FrameDescriptor {
        match self {
            Upload::Gpu(dmabuf) => FrameDescriptor::Dmabuf(descriptor_from(dmabuf)),
            Upload::Memory(frame) => FrameDescriptor::Shm(frame.describe()),
        }
    }

    fn size(&self) -> (u32, u32) {
        match self {
            Upload::Gpu(dmabuf) => (dmabuf.width(), dmabuf.height()),
            Upload::Memory(frame) => frame.size(),
        }
    }

    fn dmabuf(&self) -> Option<&Dmabuf> {
        match self {
            Upload::Gpu(dmabuf) => Some(dmabuf),
            Upload::Memory(_) => None,
        }
    }
}

/// An shm or single-pixel frame in one of the compositor's buffers, ready to
/// submit.
struct CopiedFrame {
    id: UploadId,
    descriptor: FrameDescriptor,
    /// See [`Published::Copied`].
    texture: Option<u32>,
    /// Signals when the copy lands. `None` when the copy was waited for.
    fence: Option<OwnedFd>,
}

/// A copy of a window's newest frame that the engine did not take, kept in
/// memory until it does. See [`DomicileCompositor::show_the_kept_frame`].
///
/// - The engine composites on the GPU and this compositor cannot copy frames
///   to it. The frame shows if the engine falls back to the CPU.
/// - The frame was copied for an engine on the CPU, and one that restarted
///   onto the GPU refused it. It shows once copied to the GPU.
///
/// A client that drew once may not draw again, so without it the window stays
/// blank.
pub struct KeptFrame {
    /// An [`Upload::Memory`], out of [`Uploads`] while kept.
    id: UploadId,
    sampled: Sampled,
    at_box: u64,
}

/// Why an shm client's frame could not be shown. Logged once per client.
#[derive(Debug, thiserror::Error)]
enum ShmRefused {
    #[error(
        "this client drew into shared memory, and there is no EGL renderer to copy its \
         frames to the GPU with"
    )]
    NoRenderer,
    #[error(
        "this client drew into shared memory, and there is no libgbm device to allocate the \
         GPU buffers its frames are copied into — the startup log says why"
    )]
    NoAllocator,
    #[error(
        "this client's shared-memory buffer could not be read, or is in a format with no DRM \
         equivalent"
    )]
    Unreadable,
    #[error("could not allocate a GPU buffer to copy this client's frame into: {0}")]
    Allocation(#[from] gbm::AllocationError),
    #[error("could not copy this client's frame to the GPU: {0}")]
    Copy(#[from] CopyError),
    #[error(
        "this client drew into shared memory, the engine composites on the CPU, and this \
         engine is too old to take a window in memory"
    )]
    NoMemoryImport,
    #[error("could not put this client's frame in memory for the engine: {0}")]
    Memory(#[from] MemoryError),
}

impl ShmRefused {
    /// Whether an engine on the CPU could take the frame: the copy failed
    /// only because it was to the GPU.
    fn is_the_gpu_copy(&self) -> bool {
        matches!(self, ShmRefused::NoRenderer | ShmRefused::NoAllocator)
    }
}

impl DomicileCompositor {
    /// Show this app's frame and report what happened to the client's buffer.
    ///
    /// [`Published::Held`] means viz is sampling the client's dmabuf and the
    /// caller must not release it. Otherwise the caller releases it.
    ///
    /// A dmabuf reaches the engine as it is; shm frames are copied first (see
    /// [`crate::uploads`]).
    pub fn publish_frame(&mut self, app_id: &str, commit: &Commit) -> Published {
        let Some(committed) = committed_buffer(commit.buffer) else {
            return Published::NotShown;
        };
        let Some(session) = self.engine.as_mut() else {
            return Published::NotShown;
        };
        session.describe(
            app_id,
            crate::color_management::committed_color(commit.surface),
        );
        // This frame is newer.
        if let Some(kept) = self.kept_frames.remove(app_id) {
            self.uploads.give_back(kept.id);
        }
        let damage = self.shown.damage(
            app_id,
            engine_damage::Next {
                damage: commit.damage,
                at_box: commit.at_box,
                box_size: commit.box_size,
                crop: commit.sampled.crop,
                buffer: committed.size(),
            },
        );
        let published = match &committed {
            CommittedBuffer::Gpu(dmabuf) => {
                let published = self.submit_to_the_engine(
                    app_id,
                    Submitted::Client(commit.buffer.clone()),
                    &FrameDescriptor::Dmabuf(descriptor_from(dmabuf)),
                    None,
                    commit.sampled,
                    commit.at_box,
                    damage,
                    Published::Held,
                );
                if published != Published::NotShown {
                    self.casting.shown(
                        app_id,
                        casting::Shown {
                            dmabuf: dmabuf.clone(),
                            sampled: commit.sampled,
                            pixels_a_point: commit.pixels_a_point,
                        },
                    );
                }
                published
            }
            CommittedBuffer::Pixels { .. } | CommittedBuffer::SinglePixel => {
                self.publish_shm_frame(app_id, commit, damage)
            }
        };
        if matches!(published, Published::Held | Published::Copied { .. }) {
            self.frame_shown(app_id);
        }
        published
    }

    /// Show `app_id`'s frame again as `mapping` maps its buffer, at the box
    /// `at_box` names, for a commit that attached no buffer and answers
    /// `configured`. See [`EngineSession::remap`].
    ///
    /// Returns the frame the engine will report, or `None` if the engine shows
    /// nothing new.
    pub fn remap_frame(
        &mut self,
        app_id: &str,
        mapping: &Mapping,
        configured: Configured,
        at_box: u64,
    ) -> Option<Paced> {
        // A kept frame goes up later, as its client last mapped it.
        if let Some(kept) = self.kept_frames.get_mut(app_id) {
            let size = self
                .uploads
                .get(kept.id)
                .expect("a kept frame is one of the uploads")
                .size();
            kept.sampled = mapping.sampled(size, configured);
            kept.at_box = at_box;
        }
        let session = self.engine.as_mut()?;
        let uploads = &self.uploads;
        let sample = |buffer: &Submitted| {
            size_of(buffer, uploads).map(|size| mapping.sampled(size, configured))
        };
        // Before the submit, which numbers this commit's frame.
        let last = session.frame_of(app_id);
        let (buffer, paced) = match session.remap(app_id, &sample, at_box, Instant::now()) {
            Remapped::Taken { buffer, frame } => {
                (buffer, Paced::Submitted(app_id.to_owned(), frame))
            }
            Remapped::Waiting { buffer } => (buffer, Paced::Held(app_id.to_owned())),
            Remapped::Unchanged => return None,
        };
        self.presentations.committed(app_id, at_box, last);
        // The client's next damage is relative to a frame mapped otherwise.
        self.shown.missed(app_id);
        let size = size_of(&buffer, &self.uploads).expect("the engine holds what it shows");
        let sampled = mapping.sampled(size, configured);
        // A cast reads dmabufs, so it misses a window in memory.
        if let Some(dmabuf) = dmabuf_of(&buffer, &self.uploads) {
            self.casting.shown(
                app_id,
                casting::Shown {
                    dmabuf,
                    sampled,
                    pixels_a_point: mapping.pixels_a_point(size),
                },
            );
        }
        Some(paced)
    }

    /// Submit `submitted` as `app_id`'s frame, damaging `damage` (see
    /// [`crate::engine_damage`]). Returns `shown` if the engine took it,
    /// [`Published::NotShown`] if not.
    #[allow(clippy::too_many_arguments)] // One frame's worth.
    fn submit_to_the_engine(
        &mut self,
        app_id: &str,
        submitted: Submitted,
        descriptor: &FrameDescriptor,
        fence: Option<OwnedFd>,
        sampled: Sampled,
        at_box: u64,
        damage: (i32, i32, i32, i32),
        shown: Published,
    ) -> Published {
        let Some(session) = self.engine.as_mut() else {
            return Published::NotShown;
        };
        let submission = session.submit(
            app_id,
            submitted,
            descriptor,
            sampled,
            damage,
            at_box,
            fence,
            Instant::now(),
        );
        self.arm_the_hold_deadline();
        match submission {
            Submission::Taken { replaced } => {
                if let Some(buffer) = replaced {
                    self.returned(buffer);
                }
                shown
            }
            Submission::Waiting { replaced } => {
                if let Some(buffer) = replaced {
                    self.returned(buffer);
                }
                Published::Waiting {
                    held: shown == Published::Held,
                }
            }
            Submission::Refused => Published::NotShown,
        }
    }

    /// Copy an shm client's frame into a compositor buffer and submit that.
    ///
    /// Never [`Published::Held`]: the client's buffer is free once copied. A
    /// failed copy is logged once per client, so a blank window always has an
    /// explanation.
    fn publish_shm_frame(
        &mut self,
        app_id: &str,
        commit: &Commit,
        damage: (i32, i32, i32, i32),
    ) -> Published {
        let copied = match self.copy_shm_frame(app_id, commit) {
            Ok(copied) => copied,
            Err(why) if why.is_the_gpu_copy() => {
                if self.shm_refused.first(app_id) {
                    error!(
                        app_id,
                        %why,
                        "this client's window is blank until the engine composites on the CPU"
                    );
                }
                self.keep_for_the_cpu(app_id, commit);
                return Published::NotShown;
            }
            Err(why) => {
                if self.shm_refused.first(app_id) {
                    error!(app_id, %why, "this client's window will be blank");
                }
                return Published::NotShown;
            }
        };
        let published = self.submit_to_the_engine(
            app_id,
            Submitted::Upload(copied.id),
            &copied.descriptor,
            copied.fence,
            commit.sampled,
            commit.at_box,
            damage,
            Published::Copied {
                texture: copied.texture,
            },
        );
        if published == Published::NotShown {
            // Never reached viz, so nothing will release it.
            self.keep_or_give_back(
                app_id,
                KeptFrame {
                    id: copied.id,
                    sampled: commit.sampled,
                    at_box: commit.at_box,
                },
            );
        } else if let Some(dmabuf) = self
            .uploads
            .get(copied.id)
            .expect("a buffer the engine holds is there")
            .dmabuf()
        {
            // A cast reads dmabufs, so it misses a window in memory.
            self.casting.shown(
                app_id,
                casting::Shown {
                    dmabuf: dmabuf.clone(),
                    sampled: commit.sampled,
                    pixels_a_point: commit.pixels_a_point,
                },
            );
        }
        published
    }

    /// Follows how the engine composites: windows go to it in memory while it
    /// composites in software, as after its GPU process falls back.
    ///
    /// Going to memory withdraws `zwp_linux_dmabuf_v1`, so clients that
    /// connect later draw in memory too. A client already drawing in dmabufs
    /// stays blank. Falling back is a bug, so it is logged as an error and the
    /// person is told. Chromium never returns to GPU compositing, but an engine
    /// that restarts after falling back starts on the GPU, so the global is
    /// advertised again for it.
    pub fn engine_composites(&mut self, in_memory: bool) {
        if in_memory == self.software_compositing {
            // A restarted engine can refuse a frame before it says this.
            self.show_the_kept_frames();
            return;
        }
        if in_memory {
            error!(
                "the engine's GPU process fell back to software compositing, a bug in Domicile, \
                 Chromium or the graphics driver; windows already drawing on the GPU stay blank"
            );
            self.hub
                .notifications
                .get()
                .expect("the notification server is handed to the hub before the engine starts")
                .warn_that_graphics_failed();
        } else {
            info!("a restarted engine composites on the GPU again");
        }
        self.software_compositing = in_memory;
        match dmabuf_change(in_memory, self.dmabuf_global.is_some()) {
            Some(DmabufChange::Withdraw) => {
                let global = self.dmabuf_global.as_ref().expect("it is advertised");
                self.dmabuf_state
                    .disable_global::<DomicileCompositor>(&self.display_handle, global);
            }
            Some(DmabufChange::Advertise) => {
                let graphics = self
                    .graphics
                    .as_ref()
                    .expect("the dmabuf global is only advertised alongside a renderer");
                self.dmabuf_global = Some(advertise_dmabuf(
                    &mut self.dmabuf_state,
                    &self.display_handle,
                    graphics.abilities(),
                ));
            }
            None => {}
        }
        self.show_the_kept_frames();
    }

    /// Copy a frame the engine on the GPU could not take into memory, for when
    /// it falls back to the CPU. An engine that takes no frames in memory
    /// gets nothing kept.
    fn keep_for_the_cpu(&mut self, app_id: &str, commit: &Commit) {
        let copied = match self.copy_shm_frame_to_memory(app_id, commit) {
            Ok(copied) => copied,
            Err(why) => {
                error!(app_id, %why, "could not keep this client's frame for the CPU");
                return;
            }
        };
        self.kept_frames.insert(
            app_id.to_owned(),
            KeptFrame {
                id: copied.id,
                sampled: commit.sampled,
                at_box: commit.at_box,
            },
        );
    }

    /// Takes back the frame that waited for `app_id`'s window, which the
    /// engine refused. One in memory shows once the engine takes it.
    pub fn waiting_frame_refused(&mut self, app_id: &str, refused: Refused) {
        let id = match refused.buffer {
            Submitted::Upload(id) if self.is_in_memory(id) => id,
            buffer => {
                error!(
                    app_id,
                    "the engine would not take the frame that waited for this window"
                );
                self.returned(buffer);
                return;
            }
        };
        self.keep_or_give_back(
            app_id,
            KeptFrame {
                id,
                sampled: refused.sampled,
                at_box: refused.at_box,
            },
        );
        // The engine said it is on the GPU before it refused this.
        if !self.software_compositing {
            self.show_the_kept_frame(app_id);
        }
    }

    fn is_in_memory(&self, id: UploadId) -> bool {
        matches!(self.uploads.get(id), Some(Upload::Memory(_)))
    }

    /// Keeps an upload the engine refused if it is in memory, or gives it
    /// back.
    ///
    /// A frame already kept is newer: the refused one was put back on a
    /// restarted engine, and a commit since would have replaced the kept one.
    fn keep_or_give_back(&mut self, app_id: &str, refused: KeptFrame) {
        if self.is_in_memory(refused.id) && !self.kept_frames.contains_key(app_id) {
            self.kept_frames.insert(app_id.to_owned(), refused);
        } else {
            self.uploads.give_back(refused.id);
        }
    }

    /// The engine was replaced, and the new one numbers its boxes afresh.
    pub fn kept_frames_outlive_the_engine(&mut self) {
        for kept in self.kept_frames.values_mut() {
            kept.at_box = NEWEST_BOX;
        }
    }

    /// Submit each kept frame, now that the engine said how it composites.
    fn show_the_kept_frames(&mut self) {
        let app_ids: Vec<String> = self.kept_frames.keys().cloned().collect();
        for app_id in app_ids {
            self.show_the_kept_frame(&app_id);
        }
    }

    /// Submit `app_id`'s kept frame, if it has one: as it is to an engine on
    /// the CPU, or copied to the GPU for one there. Its client need not draw
    /// again. It stays kept if it cannot be copied or the engine refuses it.
    fn show_the_kept_frame(&mut self, app_id: &str) {
        let Some(kept) = self.kept_frames.remove(app_id) else {
            return;
        };
        let copied = match self.copy_the_kept_frame(app_id, &kept) {
            Ok(copied) => copied,
            Err(why) => {
                if self.shm_refused.first(app_id) {
                    error!(
                        app_id,
                        %why,
                        "this client's window is blank until it draws again or the engine \
                         composites on the CPU"
                    );
                }
                self.kept_frames.insert(app_id.to_owned(), kept);
                return;
            }
        };
        // It is older: a commit since would have replaced the kept one.
        let older = self
            .engine
            .as_mut()
            .and_then(|session| session.take_what_was_waiting(app_id));
        if let Some(older) = older {
            self.returned(older);
        }
        let published = self.submit_to_the_engine(
            app_id,
            Submitted::Upload(copied.id),
            &copied.descriptor,
            copied.fence,
            kept.sampled,
            kept.at_box,
            (0, 0, 0, 0),
            Published::Copied {
                texture: copied.texture,
            },
        );
        if published == Published::NotShown {
            error!(
                app_id,
                "the engine refused this window's kept frame, so it is blank until it draws again"
            );
            if copied.id != kept.id {
                self.uploads.give_back(copied.id);
            }
            self.kept_frames.insert(app_id.to_owned(), kept);
            return;
        }
        info!(
            app_id,
            in_memory = self.software_compositing,
            "the engine took this window's kept frame"
        );
        if copied.id != kept.id {
            self.uploads.give_back(kept.id);
        }
        // A cast reads dmabufs, so it misses a window in memory. A hidden
        // subsurface has no last buffer.
        if let (Some(dmabuf), Some(last)) = (
            self.uploads.get(copied.id).and_then(Upload::dmabuf),
            self.last_buffers.get(app_id),
        ) {
            self.casting.shown(
                app_id,
                casting::Shown {
                    dmabuf: dmabuf.clone(),
                    sampled: kept.sampled,
                    pixels_a_point: last.pixels_a_point(),
                },
            );
        }
        if matches!(published, Published::Copied { .. }) {
            self.frame_shown(app_id);
            let frame = self
                .engine
                .as_ref()
                .and_then(|session| session.frame_of(app_id))
                .expect("the engine took a frame of this window's");
            self.frame_pacing.callbacks.submitted(app_id, frame);
        }
    }

    /// The kept frame as the engine takes it: its own memory on the CPU, or a
    /// copy on the GPU.
    fn copy_the_kept_frame(
        &mut self,
        app_id: &str,
        kept: &KeptFrame,
    ) -> Result<CopiedFrame, ShmRefused> {
        let Some(Upload::Memory(frame)) = self.uploads.get(kept.id) else {
            unreachable!("a kept frame is in memory")
        };
        if self.software_compositing {
            return Ok(CopiedFrame {
                id: kept.id,
                descriptor: FrameDescriptor::Shm(frame.describe()),
                texture: None,
                fence: None,
            });
        }
        let shape = frame.shape();
        self.need_the_gpu();
        let graphics = self.graphics.as_mut().ok_or(ShmRefused::NoRenderer)?;
        let gpu = graphics.gpu().ok_or(ShmRefused::NoRenderer)?;
        let Some(Upload::Memory(frame)) = self.uploads.get(kept.id) else {
            unreachable!("a kept frame is in memory")
        };
        let texture = frame.import(&mut gpu.renderer).map_err(CopyError::from)?;
        self.draw_on_the_gpu(app_id, shape, None, |_| Ok(texture))
    }

    /// Copy the commit's buffer into a free buffer of `app_id`'s: on the GPU,
    /// or in memory for an engine on the CPU.
    ///
    /// The buffer comes back taken; the caller gives it back if the engine
    /// does not take it.
    fn copy_shm_frame(&mut self, app_id: &str, commit: &Commit) -> Result<CopiedFrame, ShmRefused> {
        match self.software_compositing {
            true => self.copy_shm_frame_to_memory(app_id, commit),
            false => self.copy_shm_frame_to_the_gpu(app_id, commit),
        }
    }

    /// Copy the commit's buffer into one of `app_id`'s memfds, whole. See
    /// [`crate::memory_frames`].
    fn copy_shm_frame_to_memory(
        &mut self,
        app_id: &str,
        commit: &Commit,
    ) -> Result<CopiedFrame, ShmRefused> {
        if !self.engine.as_ref().is_some_and(EngineSession::imports_shm) {
            return Err(ShmRefused::NoMemoryImport);
        }
        let source = Source::of(commit.buffer).ok_or(ShmRefused::Unreadable)?;
        let shape = source.shape();
        let taken = self.uploads.take(
            app_id,
            shape,
            |upload| matches!(upload, Upload::Memory(_)),
            |shape| MemoryFrame::allocate(shape).map(Upload::Memory),
        )?;
        they_were_dropped(self.engine.as_mut(), &taken.dropped);
        let Some(Upload::Memory(target)) = self.uploads.get_mut(taken.id) else {
            unreachable!("an engine on the CPU has only memory frames")
        };
        let copied = match source {
            Source::Shm(_) => with_buffer_contents(commit.buffer, |pool, length, data| {
                // SAFETY: Smithay maps the client's pool, `length` bytes, for
                // the call.
                let pool = unsafe { std::slice::from_raw_parts(pool, length) };
                target.copy_from(pool, data.offset as usize, data.stride as usize)
            }),
            Source::SinglePixel(pixel) => {
                let row = pixel.bytes().len();
                Ok(target.copy_from(pixel.bytes(), 0, row))
            }
        };
        let descriptor = FrameDescriptor::Shm(target.describe());
        let refused = match copied {
            Ok(Ok(())) => {
                return Ok(CopiedFrame {
                    id: taken.id,
                    descriptor,
                    texture: source.texture(),
                    fence: None,
                })
            }
            Ok(Err(err)) => ShmRefused::Memory(err),
            Err(_) => ShmRefused::Unreadable,
        };
        self.uploads.give_back(taken.id);
        Err(refused)
    }

    /// Copy the commit's buffer into a free GPU buffer of `app_id`'s.
    ///
    /// The client's pixels reach the GPU through a texture kept on the
    /// surface, so only the damage is uploaded while it holds the previous
    /// commit.
    ///
    /// An engine that takes fences gets the copy's, so this thread does not
    /// wait for the GPU.
    fn copy_shm_frame_to_the_gpu(
        &mut self,
        app_id: &str,
        commit: &Commit,
    ) -> Result<CopiedFrame, ShmRefused> {
        let source = Source::of(commit.buffer).ok_or(ShmRefused::Unreadable)?;
        let shape = source.shape();
        // A single pixel is uploaded whole, not through the surface's texture.
        let current =
            matches!(source, Source::Shm(_)) && self.shown.texture_is_current(app_id, shape.fourcc);
        let damage = shm_upload::uploaded(commit.damage, current, (shape.width, shape.height));
        // What changed since the frame before, if the texture held it; the
        // buffer then needs only that and what it missed since it was drawn.
        let changed = commit.damage.filter(|_| current);
        let copied = self.draw_on_the_gpu(app_id, shape, changed, |renderer| match source {
            Source::Shm(_) => with_states(commit.surface, |states| {
                shm_upload::import(renderer, commit.buffer, states, shape, &damage)
            }),
            Source::SinglePixel(pixel) => pixel.import(renderer),
        })?;
        Ok(CopiedFrame {
            texture: source.texture(),
            ..copied
        })
    }

    /// Draw the texture `import` makes, a `shape` frame that `changed` since
    /// the window's last one, into a free GPU buffer of `app_id`'s. `None`
    /// changed the whole frame.
    fn draw_on_the_gpu(
        &mut self,
        app_id: &str,
        shape: Shape,
        changed: Option<Area>,
        import: impl FnOnce(&mut GlesRenderer) -> Result<GlesTexture, GlesError>,
    ) -> Result<CopiedFrame, ShmRefused> {
        let fenced = self
            .engine
            .as_ref()
            .is_some_and(EngineSession::takes_fences);
        self.need_the_gpu();
        let graphics = self.graphics.as_mut().ok_or(ShmRefused::NoRenderer)?;
        let formats = graphics.abilities().drawn();
        let gpu = graphics.gpu().ok_or(ShmRefused::NoRenderer)?;
        let gbm = gpu.gbm.as_ref().ok_or(ShmRefused::NoAllocator)?;
        let drawn = Shape {
            fourcc: upload_fourcc(&formats, shape.fourcc),
            ..shape
        };
        let modifiers = render_modifiers(&formats, drawn.fourcc);
        let taken = self.uploads.take(
            app_id,
            drawn,
            |upload| matches!(upload, Upload::Gpu(_)),
            |shape| gbm.allocate(shape, &modifiers).map(Upload::Gpu),
        )?;
        they_were_dropped(self.engine.as_mut(), &taken.dropped);
        let size = (shape.width as i32, shape.height as i32).into();
        let area = match self.uploads.to_draw(taken.id, changed) {
            Stale::Whole => None,
            Stale::Nothing => Some(Rectangle::default()),
            Stale::Area((x, y, width, height)) => {
                Some(Rectangle::new((x, y).into(), (width, height).into()))
            }
        };
        let Some(Upload::Gpu(target)) = self.uploads.get_mut(taken.id) else {
            unreachable!("only GPU buffers fit")
        };
        let copied = import(&mut gpu.renderer)
            .map_err(CopyError::from)
            .and_then(|texture| {
                shm_upload::copy(&mut gpu.renderer, &texture, target, size, area, fenced)
            });
        match copied {
            Ok(fence) => {
                self.uploads.drew(taken.id, changed);
                let Some(Upload::Gpu(target)) = self.uploads.get(taken.id) else {
                    unreachable!("only GPU buffers fit")
                };
                Ok(CopiedFrame {
                    id: taken.id,
                    descriptor: FrameDescriptor::Dmabuf(descriptor_from(target)),
                    texture: None,
                    fence,
                })
            }
            Err(err) => {
                // A draw that failed may have cleared part of it.
                self.uploads.spoil(taken.id);
                self.uploads.give_back(taken.id);
                Err(ShmRefused::Copy(err))
            }
        }
    }
}

/// What a copied frame is copied from.
#[derive(Clone, Copy)]
enum Source {
    /// The client's shm pool, its frame this shape.
    Shm(Shape),
    SinglePixel(SinglePixel),
}

impl Source {
    /// `buffer`'s source. `None` for a buffer that is neither, or shm in a
    /// format with no DRM fourcc.
    fn of(buffer: &wl_buffer::WlBuffer) -> Option<Source> {
        shm_shape(buffer)
            .map(Source::Shm)
            .or_else(|| SinglePixel::of(buffer).map(Source::SinglePixel))
    }

    /// The frame's shape.
    fn shape(&self) -> Shape {
        match self {
            Source::Shm(shape) => *shape,
            Source::SinglePixel(_) => SinglePixel::SHAPE,
        }
    }

    /// See [`Published::Copied`].
    fn texture(&self) -> Option<u32> {
        match self {
            Source::Shm(shape) => Some(shape.fourcc),
            Source::SinglePixel(_) => None,
        }
    }
}

/// Tells the engine to forget buffers [`Uploads::take`] dropped.
fn they_were_dropped(engine: Option<&mut EngineSession>, dropped: &[UploadId]) {
    if let Some(session) = engine {
        for dropped in dropped {
            session.upload_dropped(*dropped);
        }
    }
}

/// The dmabuf behind a submitted buffer: the client's, or the compositor's
/// copy of its shm frame on the GPU. `None` for a frame in memory.
fn dmabuf_of(buffer: &Submitted, uploads: &Uploads<Upload>) -> Option<Dmabuf> {
    match buffer {
        Submitted::Client(buffer) => get_dmabuf(buffer).ok().cloned(),
        Submitted::Upload(id) => uploads.get(*id).and_then(Upload::dmabuf).cloned(),
    }
}

/// The size of a submitted buffer.
fn size_of(buffer: &Submitted, uploads: &Uploads<Upload>) -> Option<(u32, u32)> {
    match buffer {
        Submitted::Client(buffer) => get_dmabuf(buffer)
            .ok()
            .map(|dmabuf| (dmabuf.width(), dmabuf.height())),
        Submitted::Upload(id) => uploads.get(*id).map(Upload::size),
    }
}

/// What a change in how the engine composites does to `zwp_linux_dmabuf_v1`.
#[derive(Debug, PartialEq)]
enum DmabufChange {
    /// An engine on the CPU shows no dmabuf.
    Withdraw,
    /// A restarted engine is on the GPU again.
    Advertise,
}

/// The change as the engine goes to the CPU, or to the GPU. `advertised` is
/// whether the desktop came up offering dmabufs.
fn dmabuf_change(in_memory: bool, advertised: bool) -> Option<DmabufChange> {
    advertised.then_some(if in_memory {
        DmabufChange::Withdraw
    } else {
        DmabufChange::Advertise
    })
}

#[cfg(test)]
mod tests {
    use super::{dmabuf_change, DmabufChange};

    #[test]
    fn dmabufs_go_with_the_gpu_and_come_back_with_it() {
        assert_eq!(dmabuf_change(true, true), Some(DmabufChange::Withdraw));
        assert_eq!(dmabuf_change(false, true), Some(DmabufChange::Advertise));
    }

    #[test]
    fn a_desktop_that_never_offered_dmabufs_still_offers_none() {
        assert_eq!(dmabuf_change(true, false), None);
        assert_eq!(dmabuf_change(false, false), None);
    }
}
