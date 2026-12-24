//! The font a scan's searchable text is in: every character the same empty
//! glyph, half as wide as it is tall. It is only ever drawn unseen, over the
//! picture of the same words.

/// Units in the height of a line.
const EM: u16 = 1000;
/// How wide each character is.
pub const ADVANCE: u16 = 500;

/// The font as a TrueType file, with only the tables a PDF needs.
pub fn truetype() -> Vec<u8> {
    let mut head = Vec::new();
    // Version 1.0, revision 1.0.
    head.extend([0, 1, 0, 0, 0, 1, 0, 0]);
    // A checksum, filled in below, and the magic number.
    head.extend([0; 4]);
    head.extend([0x5f, 0x0f, 0x3c, 0xf5]);
    head.extend(words(&[0, EM]));
    // Made and changed at the start of time, and an empty box.
    head.extend([0; 16]);
    head.extend([0; 8]);
    // Plain style, readable at 8 pixels, left to right, short offsets.
    head.extend(words(&[0, 8, 2, 0, 0]));

    let mut hhea = vec![0, 1, 0, 0];
    // Ascent, no descent or gap, the widest advance, then nothing until the
    // count of widths.
    hhea.extend(words(&[EM, 0, 0, ADVANCE]));
    hhea.extend([0; 22]);
    hhea.extend(words(&[1]));

    let mut maxp = vec![0, 1, 0, 0];
    // Two glyphs: the missing one and the empty one.
    maxp.extend(words(&[2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]));

    let tables: [(&[u8; 4], Vec<u8>); 6] = [
        // Neither glyph has an outline, but a table may not be empty.
        (b"glyf", vec![0; 4]),
        (b"head", head),
        (b"hhea", hhea),
        // One width for both, then the second's left side.
        (b"hmtx", words(&[ADVANCE, 0, 0])),
        (b"loca", words(&[0, 0, 0])),
        (b"maxp", maxp),
    ];

    let mut font = vec![0, 1, 0, 0];
    font.extend(words(&[6, 64, 2, 32]));
    let mut data = Vec::new();
    let start = 12 + tables.len() * 16;
    let mut checksum_at = 0;
    for (name, table) in &tables {
        if *name == b"head" {
            checksum_at = start + data.len() + 8;
        }
        font.extend(*name);
        font.extend(checksum(table).to_be_bytes());
        font.extend(long(start + data.len()));
        font.extend(long(table.len()));
        data.extend(table);
        data.resize(data.len().next_multiple_of(4), 0);
    }
    font.extend(data);
    let whole = 0xb1b0_afba_u32.wrapping_sub(checksum(&font));
    font[checksum_at..checksum_at + 4].copy_from_slice(&whole.to_be_bytes());
    font
}

fn words(values: &[u16]) -> Vec<u8> {
    values
        .iter()
        .flat_map(|value| value.to_be_bytes())
        .collect()
}

fn long(value: usize) -> [u8; 4] {
    u32::try_from(value)
        .expect("the font is short")
        .to_be_bytes()
}

fn checksum(bytes: &[u8]) -> u32 {
    bytes.chunks(4).fold(0, |sum: u32, chunk| {
        let mut word = [0; 4];
        word[..chunk.len()].copy_from_slice(chunk);
        sum.wrapping_add(u32::from_be_bytes(word))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_whole_font_sums_as_truetype_asks() {
        let font = truetype();
        assert_eq!(checksum(&font), 0xb1b0_afba);
        assert_eq!(font.len() % 4, 0);
    }
}
