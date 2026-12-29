//! MD5 (RFC 1321), which names the thumbnails file managers share. It keeps
//! no secret.

/// The MD5 of `message`, in hex.
pub fn md5_hex(message: &[u8]) -> String {
    let mut padded = message.to_vec();
    padded.push(0x80);
    padded.resize(padded.len().next_multiple_of(BLOCK), 0);
    if padded.len() - message.len() <= LENGTH {
        padded.resize(padded.len() + BLOCK, 0);
    }
    let length = padded.len() - LENGTH;
    padded[length..].copy_from_slice(&(message.len() as u64 * 8).to_le_bytes());

    let words = padded.as_chunks::<BLOCK>().0.iter().fold(START, digested);
    words
        .into_iter()
        .flat_map(u32::to_le_bytes)
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// Bytes hashed at a time.
const BLOCK: usize = 64;

/// Bytes of the message's length, at the end of the last block.
const LENGTH: usize = 8;

const START: [u32; 4] = [0x6745_2301, 0xefcd_ab89, 0x98ba_dcfe, 0x1032_5476];

/// How far each step of a round turns its sum, four by four.
const TURNS: [[u32; 4]; 4] = [
    [7, 12, 17, 22],
    [5, 9, 14, 20],
    [4, 11, 16, 23],
    [6, 10, 15, 21],
];

/// `words` with `block` mixed in.
fn digested(words: [u32; 4], block: &[u8; BLOCK]) -> [u32; 4] {
    let read = block.as_chunks::<4>().0;
    let [mut a, mut b, mut c, mut d] = words;
    for step in 0..BLOCK {
        let round = step / 16;
        let (mixed, from) = match round {
            0 => ((b & c) | (!b & d), step),
            1 => ((d & b) | (!d & c), 5 * step + 1),
            2 => (b ^ c ^ d, 3 * step + 5),
            _ => (c ^ (b | !d), 7 * step),
        };
        // RFC 1321's table of sines.
        let sine = (((step + 1) as f64).sin().abs() * 2_f64.powi(32)) as u32;
        let sum = a
            .wrapping_add(mixed)
            .wrapping_add(sine)
            .wrapping_add(u32::from_le_bytes(read[from % 16]))
            .rotate_left(TURNS[round][step % 4]);
        (a, b, c, d) = (d, b.wrapping_add(sum), b, c);
    }
    [a, b, c, d]
        .into_iter()
        .zip(words)
        .map(|(new, old)| new.wrapping_add(old))
        .collect::<Vec<_>>()
        .try_into()
        .expect("four words")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashes_what_the_rfc_does() {
        for (message, hash) in [
            ("", "d41d8cd98f00b204e9800998ecf8427e"),
            ("abc", "900150983cd24fb0d6963f7d28e17f72"),
            ("message digest", "f96b697d7cb7938d525a2f31aaf161d0"),
            (
                "12345678901234567890123456789012345678901234567890123456789012345678901234567890",
                "57edf4a22be3c955ac49da2e2107b67a",
            ),
        ] {
            assert_eq!(md5_hex(message.as_bytes()), hash, "{message}");
        }
    }
}
