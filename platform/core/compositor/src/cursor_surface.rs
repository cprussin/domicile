//! A cursor a client draws on its own surface (`wl_pointer.set_cursor` with a
//! surface), as games, image editors and VM viewers do.
//!
//! The engine draws the pointer, so each committed image goes to the chrome as
//! a PNG on [`HostMessage::AppCursor`], for the app's element. The image is
//! kept on the surface: a client may commit it before or after it sets it.
//! Each commit's buffer is released at once, since nothing waits on the engine
//! for it, and its frame callbacks go out at the next refresh (see
//! [`crate::refresh`]).

use std::cell::RefCell;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use smithay::input::pointer::CursorImageSurfaceData;
use smithay::reexports::wayland_server::protocol::{wl_shm, wl_surface::WlSurface};
use smithay::wayland::compositor::{get_role, with_states, BufferAssignment, SurfaceAttributes};
use smithay::wayland::seat::CURSOR_IMAGE_ROLE;
use smithay::wayland::shm::with_buffer_contents;
use smithay::wayland::viewporter::ViewportCachedState;
use tracing::debug;

use domicile_protocol::{AppCursorImage, CursorShape, HostMessage};

use crate::viewport::{source_pixels, surface_size, Viewport};
use crate::DomicileCompositor;

/// The longest side, in pixels, a cursor is stretched to. Past any real
/// cursor, and short of a client making the compositor fill its memory.
const LONGEST_SIDE: u32 = 1024;

/// The image last committed to a cursor surface, if it could be read.
type Kept = RefCell<Option<Image>>;

/// A cursor surface's image, as read from its buffer.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Image {
    /// The part of the buffer shown as a PNG, base64.
    png: String,
    scale: i32,
}

impl DomicileCompositor {
    /// A client set `surface` as its cursor over `app_id`: show its image, or
    /// the arrow until it commits one.
    pub(crate) fn show_a_cursor_surface(&mut self, app_id: String, surface: &WlSurface) {
        self.pointer.cursor_surface = Some(surface.clone());
        let image = image_of(surface);
        self.tell_the_cursor(app_id, image);
    }

    /// Takes a cursor surface's commit. Returns whether `surface` is one, for
    /// the commit to go no further.
    pub(crate) fn take_a_cursor_commit(&mut self, surface: &WlSurface) -> bool {
        if get_role(surface) != Some(CURSOR_IMAGE_ROLE) {
            return false;
        }
        let (attached, callbacks, scale, viewport) = with_states(surface, |states| {
            let viewport =
                Viewport::from(&*states.cached_state.get::<ViewportCachedState>().current());
            let mut guard = states.cached_state.get::<SurfaceAttributes>();
            let attrs = guard.current();
            let attached = attrs.buffer.take();
            let callbacks = std::mem::take(&mut attrs.frame_callbacks);
            (attached, callbacks, attrs.buffer_scale, viewport)
        });
        let changed = match attached {
            Some(BufferAssignment::NewBuffer(buffer)) => {
                let read = with_buffer_contents(&buffer, |ptr, len, data| {
                    // SAFETY: Smithay maps the pool for the closure's length.
                    let pool = unsafe { std::slice::from_raw_parts(ptr, len) };
                    picture_of(
                        pool,
                        data.offset,
                        data.width,
                        data.height,
                        data.stride,
                        data.format,
                    )
                })
                .ok()
                .flatten();
                buffer.release();
                if read.is_none() {
                    debug!("a cursor surface's buffer is not 32-bit shm -> the arrow");
                }
                let image = read.and_then(|picture| {
                    let (shown, scale) = picture.shown(scale, viewport);
                    let png = shown.png()?;
                    Some(Image { png, scale })
                });
                keep(surface, image)
            }
            Some(BufferAssignment::Removed) => keep(surface, None),
            None => false,
        };
        self.answer_at_the_next_refresh(callbacks);
        if changed && self.pointer.cursor_surface.as_ref() == Some(surface) {
            if let Some(app_id) = self.pointer.app.clone() {
                self.tell_the_cursor(app_id, image_of(surface));
            }
        }
        true
    }

    fn tell_the_cursor(&self, app_id: String, image: Option<AppCursorImage>) {
        self.hub.broadcast(HostMessage::AppCursor {
            app_id,
            cursor: CursorShape::Default,
            image,
        });
    }
}

/// Keeps `image` as `surface`'s, returning whether it changed.
fn keep(surface: &WlSurface, image: Option<Image>) -> bool {
    with_states(surface, |states| {
        states.data_map.insert_if_missing(Kept::default);
        let kept = states.data_map.get::<Kept>().expect("inserted above");
        let changed = *kept.borrow() != image;
        *kept.borrow_mut() = image;
        changed
    })
}

/// `surface`'s kept image with its current hotspot, or `None` for the arrow.
fn image_of(surface: &WlSurface) -> Option<AppCursorImage> {
    with_states(surface, |states| {
        let image = states.data_map.get::<Kept>()?.borrow().clone()?;
        let hotspot = states
            .data_map
            .get::<CursorImageSurfaceData>()
            .map(|data| data.lock().unwrap().hotspot)
            .unwrap_or_default();
        Some(AppCursorImage {
            png: image.png,
            hotspot: (hotspot.x, hotspot.y),
            scale: image.scale,
        })
    })
}

/// A cursor's pixels: premultiplied little-endian ARGB, rows top to bottom.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Picture {
    width: u32,
    height: u32,
    pixels: Vec<[u8; 4]>,
}

impl Picture {
    /// What a surface with this buffer at `buffer_scale` shows through
    /// `viewport`, and its pixels per logical pixel.
    ///
    /// The chrome takes whole-number scales only. An SDL or Wine cursor at
    /// 150% is 48 pixels for 32 logical ones, so it is stretched to 64, at 2.
    fn shown(self, buffer_scale: i32, viewport: Viewport) -> (Picture, i32) {
        let buffer = (self.width, self.height);
        if viewport == Viewport::default() {
            return (self, buffer_scale);
        }
        let (width, height) = surface_size(buffer, buffer_scale, viewport.size);
        let source = source_pixels(buffer, buffer_scale, viewport.source).unwrap_or((
            0.0,
            0.0,
            f64::from(self.width),
            f64::from(self.height),
        ));
        let scale = (source.2 / f64::from(width))
            .max(source.3 / f64::from(height))
            .ceil() as u32;
        let size = (width.saturating_mul(scale), height.saturating_mul(scale));
        if size.0.max(size.1) > LONGEST_SIDE {
            (self, buffer_scale)
        } else {
            (self.stretched(source, size), scale as i32)
        }
    }

    /// `source`, as `(x, y, width, height)` in pixels, stretched to `size`,
    /// each pixel mixed from the four around it.
    fn stretched(&self, source: (f64, f64, f64, f64), size: (u32, u32)) -> Picture {
        let across = samples(source.0, source.2, size.0);
        let down = samples(source.1, source.3, size.1);
        let pixels = down
            .iter()
            .flat_map(|down| across.iter().map(|across| self.mixed(*across, *down)))
            .collect();
        Picture {
            width: size.0,
            height: size.1,
            pixels,
        }
    }

    fn mixed(&self, across: Sample, down: Sample) -> [u8; 4] {
        let at = |x: usize, y: usize| self.pixels[y * self.width as usize + x];
        let corners = [
            (
                at(across.first, down.first),
                (1.0 - across.toward_second) * (1.0 - down.toward_second),
            ),
            (
                at(across.second, down.first),
                across.toward_second * (1.0 - down.toward_second),
            ),
            (
                at(across.first, down.second),
                (1.0 - across.toward_second) * down.toward_second,
            ),
            (
                at(across.second, down.second),
                across.toward_second * down.toward_second,
            ),
        ];
        std::array::from_fn(|channel| {
            corners
                .iter()
                .map(|(pixel, weight)| f64::from(pixel[channel]) * weight)
                .sum::<f64>()
                .round() as u8
        })
    }

    /// It as a base64 PNG, unpremultiplied.
    fn png(&self) -> Option<String> {
        let rgba: Vec<u8> = self.pixels.iter().copied().flat_map(rgba_of).collect();
        let mut png = Vec::new();
        let mut encoder = png::Encoder::new(&mut png, self.width, self.height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder
            .write_header()
            .and_then(|mut writer| writer.write_image_data(&rgba))
            .ok()?;
        Some(STANDARD.encode(&png))
    }
}

/// The two pixels a stretched one is mixed from along one axis, and how much
/// of it is the second.
#[derive(Debug, Clone, Copy)]
struct Sample {
    first: usize,
    second: usize,
    toward_second: f64,
}

/// Where each of `count` pixels falls on the `length` pixels from `start`.
fn samples(start: f64, length: f64, count: u32) -> Vec<Sample> {
    let (low, high) = (start.floor(), (start + length).ceil() - 1.0);
    (0..count)
        .map(|index| {
            // Between pixels' centers, half a pixel in from their edges.
            let center = start + (f64::from(index) + 0.5) * length / f64::from(count) - 0.5;
            let at = center.clamp(low, high);
            Sample {
                first: at.floor() as usize,
                second: at.ceil() as usize,
                toward_second: at.fract(),
            }
        })
        .collect()
}

/// A 32-bit shm buffer's pixels, or `None` for a format or shape it cannot be.
fn picture_of(
    pool: &[u8],
    offset: i32,
    width: i32,
    height: i32,
    stride: i32,
    format: wl_shm::Format,
) -> Option<Picture> {
    let opaque = match format {
        wl_shm::Format::Argb8888 => false,
        wl_shm::Format::Xrgb8888 => true,
        _ => return None,
    };
    let (width, height, stride) = (
        u32::try_from(width).ok()?,
        u32::try_from(height).ok()?,
        usize::try_from(stride).ok()?,
    );
    let offset = usize::try_from(offset).ok()?;
    let row = width as usize * 4;
    if width == 0 || height == 0 || stride < row {
        return None;
    }
    let last = offset + stride * (height as usize - 1) + row;
    let bytes = pool.get(offset..last)?;
    let pixels = (0..height as usize)
        .flat_map(|y| bytes[y * stride..y * stride + row].as_chunks::<4>().0)
        .map(|&[b, g, r, a]| [b, g, r, if opaque { 255 } else { a }])
        .collect();
    Some(Picture {
        width,
        height,
        pixels,
    })
}

/// A premultiplied little-endian ARGB pixel as straight RGBA.
fn rgba_of([b, g, r, a]: [u8; 4]) -> [u8; 4] {
    if a == 0 {
        [0, 0, 0, 0]
    } else {
        let straight =
            |c: u8| ((u32::from(c) * 255 + u32::from(a) / 2) / u32::from(a)).min(255) as u8;
        [straight(r), straight(g), straight(b), a]
    }
}

#[cfg(test)]
mod tests {
    use smithay::reexports::wayland_server::protocol::wl_shm;

    use crate::viewport::Viewport;

    use super::{picture_of, rgba_of, Engine, Picture, STANDARD};

    #[test]
    fn a_premultiplied_pixel_is_made_straight() {
        assert_eq!(rgba_of([0, 0, 128, 128]), [255, 0, 0, 128]);
        assert_eq!(rgba_of([0, 0, 0, 0]), [0, 0, 0, 0]);
    }

    #[test]
    fn a_buffer_reads_as_a_png_of_its_rows_with_the_padding_left_out() {
        // Two pixels a row, with four bytes of padding, after an 8-byte offset.
        let mut pool = vec![0u8; 8];
        pool.extend([0, 0, 255, 255, 0, 255, 0, 255, 9, 9, 9, 9]);
        pool.extend([255, 0, 0, 255, 0, 0, 0, 0, 9, 9, 9, 9]);
        let png = picture_of(&pool, 8, 2, 2, 12, wl_shm::Format::Argb8888)
            .and_then(|picture| picture.png())
            .expect("a 32-bit buffer reads");
        let bytes = STANDARD.decode(&png).unwrap();
        let mut reader = png::Decoder::new(std::io::Cursor::new(bytes))
            .read_info()
            .unwrap();
        let mut rgba = vec![0; reader.output_buffer_size().unwrap()];
        reader.next_frame(&mut rgba).unwrap();
        assert_eq!(
            rgba,
            [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0]
        );
    }

    #[test]
    fn a_buffer_of_another_format_or_past_its_pool_is_not_read() {
        let pool = vec![0u8; 16];
        assert_eq!(picture_of(&pool, 0, 2, 2, 8, wl_shm::Format::Rgb565), None);
        assert_eq!(
            picture_of(&pool, 4, 2, 2, 8, wl_shm::Format::Argb8888),
            None
        );
    }
    #[test]
    fn a_buffer_without_transparency_reads_as_opaque() {
        let picture = picture_of(&[10, 20, 30, 0], 0, 1, 1, 4, wl_shm::Format::Xrgb8888);

        assert_eq!(picture.unwrap().pixels, [[10, 20, 30, 255]]);
    }

    /// A row of gray pixels.
    fn row(grays: &[u8]) -> Picture {
        Picture {
            width: grays.len() as u32,
            height: 1,
            pixels: grays.iter().map(|&gray| [gray, gray, gray, 255]).collect(),
        }
    }

    fn square(side: u32) -> Picture {
        Picture {
            width: side,
            height: side,
            pixels: vec![[9, 9, 9, 255]; (side * side) as usize],
        }
    }

    #[test]
    fn a_cursor_with_no_viewport_shows_as_it_is() {
        assert_eq!(square(48).shown(2, Viewport::default()), (square(48), 2));
    }

    #[test]
    fn a_cursor_drawn_for_a_fractional_scale_is_its_viewports_size() {
        let viewport = Viewport {
            size: Some((32, 32)),
            source: None,
        };

        assert_eq!(square(48).shown(1, viewport), (square(64), 2));
        assert_eq!(square(32).shown(1, viewport), (square(32), 1));
        assert_eq!(square(64).shown(1, viewport), (square(64), 2));
    }

    #[test]
    fn a_stretched_cursor_mixes_the_pixels_it_falls_between() {
        let viewport = Viewport {
            size: Some((4, 1)),
            source: None,
        };

        assert_eq!(
            row(&[0, 100]).shown(1, viewport),
            (row(&[0, 25, 75, 100]), 1)
        );
    }

    #[test]
    fn a_cropped_cursor_shows_its_source_alone() {
        let viewport = Viewport {
            size: Some((2, 1)),
            source: Some((1.0, 0.0, 2.0, 1.0)),
        };

        assert_eq!(row(&[9, 50, 70, 9]).shown(1, viewport), (row(&[50, 70]), 1));
    }

    #[test]
    fn a_cursor_stretched_past_any_real_one_shows_as_it_is() {
        let viewport = Viewport {
            size: Some((i32::MAX, 1)),
            source: None,
        };

        assert_eq!(square(4).shown(1, viewport), (square(4), 1));
    }
}
