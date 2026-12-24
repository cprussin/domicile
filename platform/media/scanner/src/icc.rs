//! ICC color profiles (version 4), written.

use crate::matrix::WHITE;

/// A profile of `class`, such as `mntr` for a display, for colors kept as
/// `space`, with these tags.
pub fn written(class: &[u8; 4], space: &[u8; 4], tags: &[(&[u8; 4], Vec<u8>)]) -> Vec<u8> {
    let mut table = length(tags.len()).to_vec();
    let mut data = Vec::new();
    let start = 128 + 4 + tags.len() * 12;
    for (name, value) in tags {
        table.extend(*name);
        table.extend(length(start + data.len()));
        table.extend(length(value.len()));
        data.extend(value);
        data.resize(data.len().next_multiple_of(4), 0);
    }

    let mut profile = length(start + data.len()).to_vec();
    profile.extend([0; 4]);
    // Version 4.3.
    profile.extend([4, 0x30, 0, 0]);
    profile.extend(class);
    profile.extend(space);
    profile.extend(b"XYZ ");
    // Made at the start of 2026.
    profile.extend([0x07, 0xea, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0]);
    profile.extend(b"acsp");
    // For no platform, maker or model in particular, and to be read as seen.
    profile.resize(68, 0);
    profile.extend(WHITE.iter().flat_map(|value| fixed(*value)));
    profile.resize(128, 0);
    profile.extend(table);
    profile.extend(data);
    profile
}

fn length(value: usize) -> [u8; 4] {
    u32::try_from(value)
        .expect("a profile is short")
        .to_be_bytes()
}

/// ICC's number: 16 bits before the point and 16 after.
fn fixed(value: f64) -> [u8; 4] {
    ((value * 65_536.0).round() as i32).to_be_bytes()
}

pub fn xyz(values: [f64; 3]) -> Vec<u8> {
    let mut tag = b"XYZ \0\0\0\0".to_vec();
    tag.extend(values.iter().flat_map(|value| fixed(*value)));
    tag
}

/// A curve by its formula: a power alone, or one with a straight start.
pub fn parametric(values: &[f64]) -> Vec<u8> {
    let kind = if values.len() == 1 { 0 } else { 3 };
    let mut tag = b"para\0\0\0\0".to_vec();
    tag.extend([0, kind, 0, 0]);
    tag.extend(values.iter().flat_map(|value| fixed(*value)));
    tag
}

pub fn text(value: &str) -> Vec<u8> {
    let mut tag = b"mluc\0\0\0\0".to_vec();
    tag.extend(length(1));
    tag.extend(length(12));
    tag.extend(b"enUS");
    tag.extend(length(value.encode_utf16().count() * 2));
    tag.extend(length(28));
    tag.extend(value.encode_utf16().flat_map(u16::to_be_bytes));
    tag
}

/// A curve by its values, evenly spread from 0 to 1.
pub fn sampled(values: &[f64]) -> Vec<u8> {
    let mut tag = b"curv\0\0\0\0".to_vec();
    tag.extend(length(values.len()));
    tag.extend(
        values
            .iter()
            .flat_map(|value| ((value * 65_535.0).round() as u16).to_be_bytes()),
    );
    tag
}
