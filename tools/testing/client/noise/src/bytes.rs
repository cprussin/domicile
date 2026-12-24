use crate::Random;

/// `whole` with a few of the things wrong that a broken or hostile sender
/// gets wrong: bits flipped, parts cut, repeated or swapped, and numbers,
/// written in digits or in bytes, at the edge of what they hold.
pub fn damaged(random: &mut Random, whole: &[u8]) -> Vec<u8> {
    let mut bytes = whole.to_vec();
    for _ in 0..random.of(&[0usize, 1, 1, 1, 2, 3, 8]) {
        damage(random, &mut bytes);
    }
    bytes
}

fn damage(random: &mut Random, bytes: &mut Vec<u8>) {
    let (from, to) = part(random, bytes.len());
    match random.below(10) {
        0 | 1 if from < bytes.len() => bytes[from] ^= 1 << random.below(8),
        2 if from < bytes.len() => bytes[from] = random.of(&[0, 1, 0x7f, 0x80, 0xff, b'\n', b' ']),
        3 => bytes.truncate(from),
        4 => {
            bytes.drain(from..to);
        }
        5 => {
            let again = bytes[from..to].repeat(random.of(&[1usize, 2, 50]));
            bytes.splice(to..to, again);
        }
        6 => {
            let moved: Vec<u8> = bytes.drain(from..to).collect();
            let at = random.below(bytes.len() + 1);
            bytes.splice(at..at, moved);
        }
        7 => {
            let noise: Vec<u8> = (0..random.below(9))
                .map(|_| random.bits().to_le_bytes()[0])
                .collect();
            bytes.splice(from..from, noise);
        }
        8 => {
            let wide = random.of(&[1usize, 2, 4, 8]);
            if let Some(field) = bytes.get_mut(from..from + wide) {
                let number = random.whole();
                if random.chance(50) {
                    field.copy_from_slice(&number.to_be_bytes()[8 - wide..]);
                } else {
                    field.copy_from_slice(&number.to_le_bytes()[..wide]);
                }
            }
        }
        _ => {
            let digits = |byte: &u8| byte.is_ascii_digit();
            if let Some(first) = bytes[from..].iter().position(digits) {
                let first = from + first;
                let count = bytes[first..]
                    .iter()
                    .take_while(|byte| digits(byte))
                    .count();
                let number = random.of(&[
                    "0",
                    "1",
                    "-1",
                    "255",
                    "65536",
                    "2147483648",
                    "4294967295",
                    "4294967296",
                    "9223372036854775807",
                    "18446744073709551615",
                    "18446744073709551616",
                    "1e999",
                    "0.0000001",
                ]);
                bytes.splice(first..first + count, number.bytes());
            }
        }
    }
}

/// A part of something `length` long, usually short.
fn part(random: &mut Random, length: usize) -> (usize, usize) {
    let from = random.below(length + 1);
    let most = random.of(&[1usize, 4, 16, 300, length]);
    let to = from + random.below(most.min(length - from) + 1);
    (from, to)
}
