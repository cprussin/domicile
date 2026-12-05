//! Keeps a monitor's captured frame for the streams that show it.
//!
//! A shared memory frame is copied out, so its buffer goes back to the engine
//! at once. A dmabuf frame is sampled where it is, so its buffer is held until
//! the next frame replaces it.

use std::os::fd::AsRawFd as _;

use smithay::backend::allocator::dmabuf::{Dmabuf, DmabufFlags};
use smithay::backend::allocator::{Fourcc, Modifier};
use smithay::backend::renderer::gles::GlesRenderer;
use smithay::backend::renderer::ImportDma as _;

use crate::casting::gpu::{FillError, Snapshot};
use crate::casting::negotiation::BYTES_PER_PIXEL;
use crate::engine::{CapturedFrame, CapturedPixels};

/// DRM fourccs of the engine's captures.
const ARGB8888: u32 = 0x3432_5241;
const XRGB8888: u32 = 0x3432_5258;
const ABGR8888: u32 = 0x3432_4241;
const XBGR8888: u32 = 0x3432_4258;

/// Whether a frame's buffer must stay with the compositor.
#[derive(Debug, PartialEq, Eq)]
pub enum Kept {
    /// Copied out: give the buffer back now.
    Copied,
    /// Sampled in place: hold the buffer until the next frame.
    Sampled,
}

/// Keeps `frame`'s pixels.
pub fn snapshot(
    frame: &CapturedFrame,
    renderer: Option<&mut GlesRenderer>,
) -> Result<(Snapshot, Kept), FillError> {
    match &frame.pixels {
        CapturedPixels::Shm { fd, stride } => {
            let stride = *stride as usize;
            let length = stride * frame.size.1 as usize;
            // SAFETY: maps `length` bytes of the engine's frame for reading;
            // unmapped below.
            let mapped = unsafe {
                libc::mmap(
                    std::ptr::null_mut(),
                    length,
                    libc::PROT_READ,
                    libc::MAP_SHARED,
                    fd.0.as_raw_fd(),
                    0,
                )
            };
            if mapped == libc::MAP_FAILED {
                return Err(FillError::Map(std::io::Error::last_os_error()));
            }
            // SAFETY: the mapping is `length` readable bytes until unmapped.
            let bytes = unsafe { std::slice::from_raw_parts(mapped.cast::<u8>(), length) };
            let kept = pixels(bytes, stride, frame.size, frame.fourcc);
            // SAFETY: the mapping made above, no longer borrowed.
            unsafe { libc::munmap(mapped, length) };
            Ok((kept?, Kept::Copied))
        }
        CapturedPixels::Dmabuf { modifier, planes } => {
            let fourcc =
                Fourcc::try_from(frame.fourcc).map_err(|_| FillError::Format(frame.fourcc))?;
            let mut builder = Dmabuf::builder(
                (frame.size.0 as i32, frame.size.1 as i32),
                fourcc,
                Modifier::from(*modifier),
                DmabufFlags::empty(),
            );
            for (index, plane) in planes.iter().enumerate() {
                let fd = plane.fd.0.try_clone().map_err(FillError::Map)?;
                builder.add_plane(fd, index as u32, plane.offset, plane.stride);
            }
            let dmabuf = builder.build().ok_or(FillError::Dmabuf)?;
            if let Some(plane) = planes.first() {
                let mut stat: libc::stat = unsafe { std::mem::zeroed() };
                // SAFETY: a valid fd and stat buffer.
                if unsafe { libc::fstat(plane.fd.0.as_raw_fd(), &mut stat) } == 0 {
                    tracing::info!(ino = stat.st_ino, t = super::streams::mono_us(), "EXP capture buffer");
                }
            }
            if let Some(plane) = planes.first() {
                if let Ok(fd) = plane.fd.0.try_clone() {
                    LAST.with(|last| {
                        *last.borrow_mut() = Some((
                            fd,
                            plane.offset as usize,
                            plane.stride as usize,
                            frame.size,
                            frame.fourcc,
                        ))
                    });
                }
            }
            if std::env::var_os("DOMICILE_CAPTURE_WAIT").is_some() {
                let started = std::time::Instant::now();
                for plane in planes {
                    let mut poll = libc::pollfd {
                        fd: plane.fd.0.as_raw_fd(),
                        events: libc::POLLIN,
                        revents: 0,
                    };
                    // SAFETY: one valid pollfd.
                    unsafe { libc::poll(&mut poll, 1, 200) };
                }
                let waited = started.elapsed();
                if waited > std::time::Duration::from_micros(500) {
                    tracing::info!(?waited, "capture wait: WAITED for the capture's write");
                } else {
                    tracing::info!("capture wait: ready");
                }
            }
            if std::env::var_os("DOMICILE_CAPTURE_CHECK").is_some() {
                if let Some(plane) = planes.first() {
                    if let Ok(fd) = plane.fd.0.try_clone() {
                        let (offset, stride, height) = (
                            plane.offset as usize,
                            plane.stride as usize,
                            frame.size.1 as usize,
                        );
                        let modifier = *modifier;
                        std::thread::spawn(move || {
                            capture_check(fd, offset, stride, height, modifier)
                        });
                    }
                }
            }
            let texture = renderer
                .ok_or(FillError::NoGpu)?
                .import_dmabuf(&dmabuf, None)?;
            Ok((Snapshot::Texture(texture), Kept::Sampled))
        }
    }
}

/// A `Bgra` copy of a frame in shared memory, rows packed.
fn pixels(
    bytes: &[u8],
    stride: usize,
    size: (u32, u32),
    fourcc: u32,
) -> Result<Snapshot, FillError> {
    let (alpha, swap) = match fourcc {
        ARGB8888 => (true, false),
        XRGB8888 => (false, false),
        ABGR8888 => (true, true),
        XBGR8888 => (false, true),
        other => return Err(FillError::Format(other)),
    };
    let row = size.0 as usize * BYTES_PER_PIXEL as usize;
    let mut packed: Vec<u8> = (0..size.1 as usize)
        .flat_map(|y| &bytes[y * stride..y * stride + row])
        .copied()
        .collect();
    if swap {
        packed
            .as_chunks_mut::<{ BYTES_PER_PIXEL as usize }>()
            .0
            .iter_mut()
            .for_each(|pixel| pixel.swap(0, 2));
    }
    Ok(Snapshot::Pixels {
        bytes: packed,
        stride: row,
        alpha,
        size,
    })
}

#[cfg(test)]
mod tests {
    use super::{pixels, ABGR8888, ARGB8888, XBGR8888};
    use crate::casting::gpu::{FillError, Snapshot};

    /// A 2x1 frame with a padding byte pair a row: red, then green, in the
    /// byte order of `fourcc`'s `R G B A` positions.
    fn frame(red_first: bool) -> Vec<u8> {
        let (red, green) = if red_first {
            ([255, 0, 0, 200], [0, 255, 0, 200])
        } else {
            ([0, 0, 255, 200], [0, 255, 0, 200])
        };
        [red.as_slice(), green.as_slice(), &[0xee, 0xee]].concat()
    }

    fn kept(snapshot: Snapshot) -> (Vec<u8>, usize, bool, (u32, u32)) {
        let Snapshot::Pixels {
            bytes,
            stride,
            alpha,
            size,
        } = snapshot
        else {
            panic!("a shared memory frame is kept on the CPU");
        };
        (bytes, stride, alpha, size)
    }

    #[test]
    fn a_bgra_frame_is_kept_as_it_is_less_its_padding() {
        let snapshot = pixels(&frame(false), 10, (2, 1), ARGB8888).expect("kept");

        assert_eq!(
            kept(snapshot),
            ([0, 0, 255, 200, 0, 255, 0, 200].to_vec(), 8, true, (2, 1))
        );
    }

    #[test]
    fn an_rgba_frame_is_turned_to_bgra() {
        let snapshot = pixels(&frame(true), 10, (2, 1), ABGR8888).expect("kept");

        assert_eq!(kept(snapshot).0, [0, 0, 255, 200, 0, 255, 0, 200]);
    }

    #[test]
    fn a_frame_without_alpha_says_so() {
        let snapshot = pixels(&frame(true), 10, (2, 1), XBGR8888).expect("kept");

        assert!(!kept(snapshot).2);
    }

    #[test]
    fn a_format_the_engine_does_not_capture_in_is_refused() {
        assert!(matches!(
            pixels(&frame(true), 10, (2, 1), 0x3231_564e),
            Err(FillError::Format(0x3231_564e))
        ));
    }
}

/// EXPERIMENT: whether a captured dmabuf still changes after delivery.
fn capture_check(
    fd: std::os::fd::OwnedFd,
    offset: usize,
    stride: usize,
    height: usize,
    modifier: u64,
) {
    let length = offset + stride * height;
    // SAFETY: maps the frame read-only; unmapped below.
    let mapped = unsafe {
        libc::mmap(
            std::ptr::null_mut(),
            length,
            libc::PROT_READ,
            libc::MAP_SHARED,
            fd.as_raw_fd(),
            0,
        )
    };
    if mapped == libc::MAP_FAILED {
        tracing::info!(modifier, error = %std::io::Error::last_os_error(), "capture check: cannot map");
        return;
    }
    const SYNC: libc::c_ulong = 0x4008_6200;
    let sync = |flags: u64| {
        // SAFETY: DMA_BUF_IOCTL_SYNC with a valid struct dma_buf_sync.
        unsafe { libc::ioctl(fd.as_raw_fd(), SYNC as _, &flags as *const u64) };
    };
    let sample = || -> Vec<(u32, u32)> {
        sync(1);
        let rows = (0..height)
            .map(|y| {
                let row = offset + y * stride;
                // SAFETY: both pixels lie inside the mapping.
                unsafe {
                    let at = |x: usize| {
                        std::ptr::read_volatile(mapped.cast::<u8>().add(row + x * 4).cast::<u32>())
                    };
                    (at(40), at(240))
                }
            })
            .collect();
        sync(1 | 4);
        rows
    };
    let first = sample();
    std::thread::sleep(std::time::Duration::from_millis(4));
    let second = sample();
    std::thread::sleep(std::time::Duration::from_millis(6));
    let third = sample();
    // SAFETY: the mapping made above.
    unsafe { libc::munmap(mapped, length) };
    let changed = |a: &[(u32, u32)], b: &[(u32, u32)]| {
        a.iter()
            .zip(b)
            .enumerate()
            .filter(|(_, (x, y))| x != y)
            .map(|(i, _)| i)
            .collect::<Vec<_>>()
    };
    let early = changed(&first, &second);
    let late = changed(&second, &third);
    if early.is_empty() && late.is_empty() {
        tracing::info!("capture check: same");
    } else {
        tracing::info!(
            modifier,
            early_rows = early.len(),
            early_first = early.first().copied(),
            late_rows = late.len(),
            late_first = late.first().copied(),
            "capture check: CHANGED after delivery"
        );
    }
}

type LastCapture = (std::os::fd::OwnedFd, usize, usize, (u32, u32), u32);

thread_local! {
    static LAST: std::cell::RefCell<Option<LastCapture>> = const { std::cell::RefCell::new(None) };
}

/// EXPERIMENT: 0 other, 1 bubble, 2 stripe.
fn class(r: u8, g: u8, b: u8) -> u8 {
    let near =
        |c: (u8, u8, u8)| r.abs_diff(c.0) < 24 && g.abs_diff(c.1) < 24 && b.abs_diff(c.2) < 24;
    if near((0xC0, 0x40, 0x20)) {
        1
    } else if near((0x33, 0x99, 0x66)) {
        2
    } else {
        0
    }
}

/// EXPERIMENT: whether a filled Bgrx/Bgra cast buffer shows what the newest
/// capture holds, by columns x=40 and x=240.
pub fn fill_check(target: &[u8], stride: usize, size: (u32, u32)) {
    if std::env::var_os("DOMICILE_FILL_CHECK").is_none() {
        return;
    }
    LAST.with(|last| {
        let last = last.borrow();
        let Some((fd, offset, cstride, csize, fourcc)) = last.as_ref() else {
            return;
        };
        if *csize != size {
            tracing::info!(?csize, ?size, "fill check: sizes differ");
            return;
        }
        let height = size.1 as usize;
        let length = offset + cstride * height;
        // SAFETY: maps the capture read-only; unmapped below.
        let mapped = unsafe {
            libc::mmap(
                std::ptr::null_mut(),
                length,
                libc::PROT_READ,
                libc::MAP_SHARED,
                fd.as_raw_fd(),
                0,
            )
        };
        if mapped == libc::MAP_FAILED {
            tracing::info!("fill check: cannot map");
            return;
        }
        const SYNC: libc::c_ulong = 0x4008_6200;
        let start: u64 = 1;
        let end: u64 = 1 | 4;
        // SAFETY: DMA_BUF_IOCTL_SYNC with a valid struct dma_buf_sync.
        unsafe { libc::ioctl(fd.as_raw_fd(), SYNC as _, &start as *const u64) };
        // SAFETY: the mapping is `length` readable bytes until unmapped.
        let capture = unsafe { std::slice::from_raw_parts(mapped.cast::<u8>(), length) };
        let rgba_first = *fourcc == ABGR8888 || *fourcc == XBGR8888;
        let mut differ = [0usize; 2];
        let mut first = [None, None];
        for (flip, (count, first)) in differ.iter_mut().zip(first.iter_mut()).enumerate() {
            for y in 0..height {
                let cy = if flip == 1 { height - 1 - y } else { y };
                for x in [40usize, 240] {
                    let t = &target[y * stride + x * 4..][..4];
                    let c = &capture[offset + cy * cstride + x * 4..][..4];
                    let tc = class(t[2], t[1], t[0]);
                    let cc = if rgba_first {
                        class(c[0], c[1], c[2])
                    } else {
                        class(c[2], c[1], c[0])
                    };
                    if tc != cc {
                        *count += 1;
                        first.get_or_insert((y, x, tc, cc));
                    }
                }
            }
        }
        let flipped = differ[1] < differ[0];
        let (differ, first) = if flipped {
            (differ[1], first[1])
        } else {
            (differ[0], first[0])
        };
        // SAFETY: as above.
        unsafe { libc::ioctl(fd.as_raw_fd(), SYNC as _, &end as *const u64) };
        // SAFETY: the mapping made above.
        unsafe { libc::munmap(mapped, length) };
        if differ == 0 {
            tracing::info!(flipped, "fill check: same");
        } else {
            tracing::info!(
                differ,
                flipped,
                ?first,
                "fill check: DIFFERS from the capture"
            );
        }
    });
}
