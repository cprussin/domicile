//! PWG Raster (PWG 5102.4), which the engine turns a PDF into: a page list,
//! and each page as a PNG.
//!
//! Only what Chromium's encoder writes: 8 bits a channel, one or three
//! channels to a pixel. Anything else is [`Malformed`].

use domicile_host::png::rgb_png;
use domicile_protocol::PrintedPage;

/// What every file starts with.
const SYNC: &[u8] = b"RaS2";

const HEADER: usize = 1796;

/// Where a page's header holds these, each a big-endian `u32`.
const WIDTH: usize = 372;
const HEIGHT: usize = 376;
const BITS_PER_COLOR: usize = 384;
const COLORS: usize = 420;

/// The most pixels a page has: A3 at 300 dots an inch, twice over.
const MOST_PIXELS: u64 = 35_000_000;

/// Not the PWG Raster the engine writes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
#[error("the engine's page pictures are malformed")]
pub struct Malformed;

/// A document's pages, still encoded.
#[derive(Debug)]
pub struct Raster {
    data: Vec<u8>,
    pages: Vec<Page>,
}

#[derive(Debug, Clone, Copy)]
struct Page {
    size: PrintedPage,
    /// Bytes to a pixel: 1 for gray, 3 for RGB.
    channels: usize,
    /// Where its rows start in `data`.
    rows: usize,
}

impl Raster {
    /// Find the pages in `data`, checking every row.
    pub fn read(data: Vec<u8>) -> Result<Raster, Malformed> {
        let mut pages = Vec::new();
        let mut at = SYNC.len();
        if !data.starts_with(SYNC) {
            return Err(Malformed);
        }
        while at < data.len() {
            let page = Page::at(&data, at)?;
            at = page.each_row(&data, |_, _| ())?;
            pages.push(page);
        }
        Ok(Raster { data, pages })
    }

    /// Each page's size, in order.
    pub fn pages(&self) -> Vec<PrintedPage> {
        self.pages.iter().map(|page| page.size).collect()
    }

    /// Page `number`, counted from 1, as a PNG. `None` past the last.
    pub fn png(&self, number: u32) -> Option<Vec<u8>> {
        let index = usize::try_from(number).ok()?.checked_sub(1)?;
        let page = self.pages.get(index)?;
        let mut pixels = Vec::new();
        page.each_row(&self.data, |row, times| {
            for _ in 0..times {
                pixels.extend_from_slice(row);
            }
        })
        .expect("`read` checked every row");
        let rgb = if page.channels == 1 {
            pixels.iter().flat_map(|gray| [*gray; 3]).collect()
        } else {
            pixels
        };
        Some(rgb_png(page.size.width, page.size.height, &rgb))
    }
}

impl Page {
    /// The page whose header starts at `at`.
    fn at(data: &[u8], at: usize) -> Result<Page, Malformed> {
        let header = data.get(at..at + HEADER).ok_or(Malformed)?;
        let field = |offset: usize| {
            let bytes = header[offset..offset + 4].try_into().expect("four bytes");
            u32::from_be_bytes(bytes)
        };
        let (width, height) = (field(WIDTH), field(HEIGHT));
        let pixels = u64::from(width) * u64::from(height);
        let channels = match (field(BITS_PER_COLOR), field(COLORS)) {
            (8, 1) => 1,
            (8, 3) => 3,
            _ => return Err(Malformed),
        };
        if pixels == 0 || pixels > MOST_PIXELS {
            return Err(Malformed);
        }
        Ok(Page {
            size: PrintedPage { width, height },
            channels,
            rows: at + HEADER,
        })
    }

    /// Hand `row` each different row's pixels, and how many times it repeats.
    /// Returns where the page ends in `data`.
    fn each_row(&self, data: &[u8], mut row: impl FnMut(&[u8], usize)) -> Result<usize, Malformed> {
        let length = self.size.width as usize * self.channels;
        let height = self.size.height as usize;
        let mut pixels = Vec::with_capacity(length);
        let mut at = self.rows;
        let mut done = 0;
        while done < height {
            let times = usize::from(*data.get(at).ok_or(Malformed)?) + 1;
            at += 1;
            pixels.clear();
            while pixels.len() < length {
                let count = *data.get(at).ok_or(Malformed)?;
                at += 1;
                // Up to 127 is one pixel, repeated; from 128 on, that many
                // different ones, counted back from 257.
                let (written, repeated) = if count < 128 {
                    (1, usize::from(count) + 1)
                } else {
                    (257 - usize::from(count), 1)
                };
                let end = at + written * self.channels;
                let run = data.get(at..end).ok_or(Malformed)?;
                at = end;
                for _ in 0..repeated {
                    pixels.extend_from_slice(run);
                }
            }
            done += times;
            if pixels.len() != length || done > height {
                return Err(Malformed);
            }
            row(&pixels, times);
        }
        Ok(at)
    }
}

/// Rasters for tests, as the engine encodes them.
#[cfg(test)]
pub(crate) mod testing {
    use super::*;

    /// A page's header.
    pub fn header(width: u32, height: u32, colors: u32) -> Vec<u8> {
        let mut header = vec![0; HEADER];
        for (at, value) in [
            (WIDTH, width),
            (HEIGHT, height),
            (BITS_PER_COLOR, 8),
            (COLORS, colors),
        ] {
            header[at..at + 4].copy_from_slice(&value.to_be_bytes());
        }
        header
    }

    /// `pages` white pages of `width` by `height`, each at most 128 wide.
    pub fn blank(pages: usize, width: u8, height: u8) -> Vec<u8> {
        let mut data = SYNC.to_vec();
        for _ in 0..pages {
            data.extend(header(width.into(), height.into(), 3));
            data.extend([height - 1, width - 1, 255, 255, 255]);
        }
        data
    }
}

#[cfg(test)]
mod tests {
    use super::testing::{blank, header};
    use super::*;

    fn file(pages: &[(Vec<u8>, &[u8])]) -> Vec<u8> {
        let mut data = SYNC.to_vec();
        for (header, rows) in pages {
            data.extend(header);
            data.extend(*rows);
        }
        data
    }

    #[test]
    fn a_page_of_repeated_and_different_pixels_reads_back() {
        let raster = Raster::read(file(&[(
            header(3, 3, 3),
            &[
                // Two rows of one red pixel three times.
                1, 2, 255, 0, 0, // Then green and blue, then white.
                0, 255, 0, 255, 0, 0, 0, 255, 0, 255, 255, 255,
            ],
        )]));

        // 255 is two different pixels.
        let png = raster.expect("a raster").png(1).expect("page 1");
        let red = [255, 0, 0];
        let last = [0, 255, 0, 0, 0, 255, 255, 255, 255];
        let expected: Vec<u8> = red.repeat(6).into_iter().chain(last).collect();
        assert_eq!(png, rgb_png(3, 3, &expected));
    }

    #[test]
    fn a_gray_page_is_drawn_in_gray() {
        let raster = Raster::read(file(&[(header(2, 1, 1), &[0, 1, 7])])).expect("a raster");

        assert_eq!(raster.png(1), Some(rgb_png(2, 1, &[7; 6])));
    }

    #[test]
    fn every_page_is_listed_and_none_past_the_last() {
        let raster = Raster::read(blank(2, 4, 5)).expect("a raster");

        assert_eq!(
            raster.pages(),
            [PrintedPage {
                width: 4,
                height: 5
            }; 2]
        );
        assert!(raster.png(2).is_some());
        assert_eq!(raster.png(3), None);
        assert_eq!(raster.png(0), None);
    }

    #[test]
    fn what_the_engine_would_not_write_is_malformed() {
        let row: &[u8] = &[0, 1, 0, 0, 0];
        for (what, data) in [
            ("another file", b"%PDF-1.7".to_vec()),
            ("a header cut short", file(&[(vec![0; 90], &[])])),
            ("a page of nothing", file(&[(header(0, 1, 3), &[])])),
            (
                "a page past any paper",
                file(&[(header(90_000, 90_000, 3), row)]),
            ),
            ("four channels", file(&[(header(2, 1, 4), row)])),
            ("rows cut short", file(&[(header(2, 1, 3), &row[..3])])),
            ("a row too long", file(&[(header(1, 1, 3), row)])),
            (
                "too many rows",
                file(&[(header(2, 1, 3), &[1, 1, 0, 0, 0])]),
            ),
        ] {
            assert_eq!(Raster::read(data).err(), Some(Malformed), "{what}");
        }
    }
}
