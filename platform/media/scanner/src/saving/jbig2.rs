//! JBIG2 (ITU T.88), which packs a page of text into half of what fax's group
//! 4 does: one generic region, coded by how its neighbors predict each pixel.

use super::bitmap::Bitmap;

/// The segments a PDF's `JBIG2Decode` takes: the page, then its one region.
pub fn encoded(bitmap: &Bitmap) -> Vec<u8> {
    let (width, height) = (side(bitmap.width), side(bitmap.height));
    let mut page = Vec::new();
    page.extend(width);
    page.extend(height);
    // No resolution, white by default, not striped.
    page.extend([0; 8]);
    page.extend([0, 0, 0]);

    let mut region = Vec::new();
    region.extend(width);
    region.extend(height);
    // At the page's corner, laid over it.
    region.extend([0; 8]);
    region.push(0);
    // Arithmetic coding, template 0, a row like the one above in one bit.
    region.push(0b1000);
    region.extend(ADAPTIVE);
    region.extend(coded(bitmap));

    let mut segments = Vec::new();
    segments.extend(header(0, PAGE_INFORMATION, page.len()));
    segments.extend(page);
    segments.extend(header(1, IMMEDIATE_GENERIC_REGION, region.len()));
    segments.extend(region);
    segments
}

const PAGE_INFORMATION: u8 = 48;
const IMMEDIATE_GENERIC_REGION: u8 = 38;

/// The usual places of template 0's four adaptive pixels.
const ADAPTIVE: [u8; 8] = [3, 0xff, 0xfd, 0xff, 2, 0xfe, 0xfe, 0xfe];

/// The context that says whether a row is the one above again.
const SAME_ROW: usize = 0x9b25;

fn side(length: usize) -> [u8; 4] {
    u32::try_from(length)
        .expect("a page has fewer than 2^32 pixels a side")
        .to_be_bytes()
}

fn header(number: u32, kind: u8, length: usize) -> Vec<u8> {
    let mut header = number.to_be_bytes().to_vec();
    // Refers to no other segment, and is of page 1.
    header.extend([kind, 0, 1]);
    header.extend(side(length));
    header
}

fn coded(bitmap: &Bitmap) -> Vec<u8> {
    let black = |x: i64, y: i64| {
        let (Ok(x), Ok(y)) = (usize::try_from(x), usize::try_from(y)) else {
            return 0;
        };
        usize::from(x < bitmap.width && bitmap.is_black(x, y))
    };
    let mut coder = Coder::new(1 << 16);
    let mut same_before = false;
    let row = bitmap.width.div_ceil(8);
    let rows: Vec<&[u8]> = bitmap.bytes().chunks(row.max(1)).collect();
    for y in 0..bitmap.height {
        let same = match y {
            0 => rows[0].iter().all(|byte| *byte == 0),
            _ => rows[y] == rows[y - 1],
        };
        coder.code(SAME_ROW, same != same_before);
        same_before = same;
        if !same {
            let y = i64::try_from(y).expect("fits");
            // The pixels before this one, by row: two above, above, and its
            // own.
            let mut far = (black(0, y - 2) << 1) | black(1, y - 2);
            let mut near = (black(0, y - 1) << 2) | (black(1, y - 1) << 1) | black(2, y - 1);
            let mut own = 0;
            for x in 0..i64::try_from(bitmap.width).expect("fits") {
                let context = own
                    | (black(x + 3, y - 1) << 4)
                    | (near << 5)
                    | (black(x - 3, y - 1) << 10)
                    | (black(x + 2, y - 2) << 11)
                    | (far << 12)
                    | (black(x - 2, y - 2) << 15);
                let pixel = black(x, y);
                coder.code(context, pixel == 1);
                own = ((own << 1) | pixel) & 0b1111;
                near = ((near << 1) | black(x + 3, y - 1)) & 0b1_1111;
                far = ((far << 1) | black(x + 2, y - 2)) & 0b111;
            }
        }
    }
    coder.finish()
}

/// The MQ arithmetic coder of T.88's annex E.
struct Coder {
    /// Each context's state and likelier pixel.
    contexts: Vec<(usize, bool)>,
    interval: u32,
    code: u32,
    shifts: u32,
    /// The byte not yet written, as a carry may still change it.
    held: Option<u8>,
    bytes: Vec<u8>,
}

impl Coder {
    fn new(contexts: usize) -> Self {
        Self {
            contexts: vec![(0, false); contexts],
            interval: 0x8000,
            code: 0,
            shifts: 12,
            held: None,
            bytes: Vec::new(),
        }
    }

    fn code(&mut self, context: usize, bit: bool) {
        let (state, likelier) = self.contexts[context];
        let State {
            unlikely,
            after_likely,
            after_unlikely,
            switches,
        } = STATES[state];
        self.interval -= unlikely;
        if bit == likelier {
            if self.interval & 0x8000 == 0 {
                if self.interval < unlikely {
                    self.interval = unlikely;
                } else {
                    self.code += unlikely;
                }
                self.contexts[context].0 = after_likely;
                self.renormalize();
            } else {
                self.code += unlikely;
            }
        } else {
            if self.interval < unlikely {
                self.code += unlikely;
            } else {
                self.interval = unlikely;
            }
            self.contexts[context] = (after_unlikely, likelier != switches);
            self.renormalize();
        }
    }

    fn renormalize(&mut self) {
        loop {
            self.interval <<= 1;
            self.code <<= 1;
            self.shifts -= 1;
            if self.shifts == 0 {
                self.byte_out();
            }
            if self.interval & 0x8000 != 0 {
                break;
            }
        }
    }

    fn byte_out(&mut self) {
        // A byte after 0xff holds only seven bits, so a carry never passes it.
        if self.held != Some(0xff) && self.code >= 0x800_0000 {
            self.held = self.held.map(|byte| byte + 1);
            self.code &= 0x7ff_ffff;
        }
        self.bytes.extend(self.held);
        if self.held == Some(0xff) {
            self.held = Some(u8::try_from(self.code >> 20).expect("eight bits"));
            self.code &= 0xf_ffff;
            self.shifts = 7;
        } else {
            self.held = Some(u8::try_from(self.code >> 19).expect("eight bits"));
            self.code &= 0x7_ffff;
            self.shifts = 8;
        }
    }

    fn finish(mut self) -> Vec<u8> {
        let most = self.code + self.interval;
        self.code |= 0xffff;
        if self.code >= most {
            self.code -= 0x8000;
        }
        self.code <<= self.shifts;
        self.byte_out();
        self.code <<= self.shifts;
        self.byte_out();
        self.bytes.extend(self.held.filter(|byte| *byte != 0xff));
        self.bytes.extend([0xff, 0xac]);
        self.bytes
    }
}

/// How likely the unlikely pixel is, and the state after each.
struct State {
    unlikely: u32,
    after_likely: usize,
    after_unlikely: usize,
    /// Whether the likelier pixel changes after an unlikely one.
    switches: bool,
}

const fn state(unlikely: u32, after_likely: usize, after_unlikely: usize, switches: bool) -> State {
    State {
        unlikely,
        after_likely,
        after_unlikely,
        switches,
    }
}

/// T.88's table E.1.
const STATES: [State; 47] = [
    state(0x5601, 1, 1, true),
    state(0x3401, 2, 6, false),
    state(0x1801, 3, 9, false),
    state(0x0ac1, 4, 12, false),
    state(0x0521, 5, 29, false),
    state(0x0221, 38, 33, false),
    state(0x5601, 7, 6, true),
    state(0x5401, 8, 14, false),
    state(0x4801, 9, 14, false),
    state(0x3801, 10, 14, false),
    state(0x3001, 11, 17, false),
    state(0x2401, 12, 18, false),
    state(0x1c01, 13, 20, false),
    state(0x1601, 29, 21, false),
    state(0x5601, 15, 14, true),
    state(0x5401, 16, 14, false),
    state(0x5101, 17, 15, false),
    state(0x4801, 18, 16, false),
    state(0x3801, 19, 17, false),
    state(0x3401, 20, 18, false),
    state(0x3001, 21, 19, false),
    state(0x2801, 22, 19, false),
    state(0x2401, 23, 20, false),
    state(0x2201, 24, 21, false),
    state(0x1c01, 25, 22, false),
    state(0x1801, 26, 23, false),
    state(0x1601, 27, 24, false),
    state(0x1401, 28, 25, false),
    state(0x1201, 29, 26, false),
    state(0x1101, 30, 27, false),
    state(0x0ac1, 31, 28, false),
    state(0x09c1, 32, 29, false),
    state(0x08a1, 33, 30, false),
    state(0x0521, 34, 31, false),
    state(0x0441, 35, 32, false),
    state(0x02a1, 36, 33, false),
    state(0x0221, 37, 34, false),
    state(0x0141, 38, 35, false),
    state(0x0111, 39, 36, false),
    state(0x0085, 40, 37, false),
    state(0x0049, 41, 38, false),
    state(0x0025, 42, 39, false),
    state(0x0015, 43, 40, false),
    state(0x0009, 44, 41, false),
    state(0x0005, 45, 42, false),
    state(0x0001, 45, 43, false),
    state(0x5601, 46, 46, false),
];

#[cfg(test)]
mod tests {
    use super::*;

    /// T.88's own test sequence, annex H.2.
    #[test]
    fn the_coder_codes_the_standards_example() {
        let bits = [
            0x00, 0x02, 0x00, 0x51, 0x00, 0x00, 0x00, 0xc0, 0x03, 0x52, 0x87, 0x2a, 0xaa, 0xaa,
            0xaa, 0xaa, 0x82, 0xc0, 0x20, 0x00, 0xfc, 0xd7, 0x9e, 0xf6, 0xbf, 0x7f, 0xed, 0x90,
            0x4f, 0x46, 0xa3, 0xbf_u8,
        ];
        let mut coder = Coder::new(1);
        for byte in bits {
            for bit in (0..8).rev() {
                coder.code(0, byte >> bit & 1 == 1);
            }
        }
        assert_eq!(
            coder.finish(),
            [
                0x84, 0xc7, 0x3b, 0xfc, 0xe1, 0xa1, 0x43, 0x04, 0x02, 0x20, 0x00, 0x00, 0x41, 0x0d,
                0xbb, 0x86, 0xf4, 0x31, 0x7f, 0xff, 0x88, 0xff, 0x37, 0x47, 0x1a, 0xdb, 0x6a, 0xdf,
                0xff, 0xac,
            ]
        );
    }

    #[test]
    fn a_page_is_its_size_and_one_region() {
        let segments = encoded(&Bitmap::new(300, 200, |_, _| false));
        // The page's segment, then its width and height.
        assert_eq!(segments[..11], [0, 0, 0, 0, 48, 0, 1, 0, 0, 0, 19]);
        assert_eq!(segments[11..19], [0, 0, 1, 44, 0, 0, 0, 200]);
        assert_eq!(segments[30..35], [0, 0, 0, 1, 38]);
        // Nothing on it takes next to nothing.
        assert!(segments.len() < 90, "{}", segments.len());
    }
}
