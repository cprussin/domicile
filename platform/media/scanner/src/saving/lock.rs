//! Locks a PDF with a password: AES-256, as PDF 2.0 does it (ISO 32000-2,
//! 7.6.4, revision 6).

use aes::cipher::{BlockCipherEncrypt, KeyInit as _};
use aes::{Aes128, Aes256};
use sha2::{Digest as _, Sha256, Sha384, Sha512};

/// The random bytes a lock is made of.
pub struct Chance {
    pub key: [u8; 32],
    pub salts: [[u8; 8]; 4],
    pub padding: [u8; 4],
}

/// A file's key, and what a reader needs to find it from the password.
pub struct Lock {
    key: [u8; 32],
    /// The PDF's `U`, `UE`, `O`, `OE` and `Perms`.
    pub user: Vec<u8>,
    pub user_key: Vec<u8>,
    pub owner: Vec<u8>,
    pub owner_key: Vec<u8>,
    pub permissions: Vec<u8>,
}

/// Allows everything to whoever opens it, as the PDF's `P`.
pub const PERMISSIONS: i32 = -4;

/// The longest a password can be. A reader ignores the rest too.
const LONGEST: usize = 127;

impl Lock {
    pub fn new(password: &str, chance: &Chance) -> Self {
        let password = &password.as_bytes()[..password.len().min(LONGEST)];
        let [user_check, user_salt, owner_check, owner_salt] = &chance.salts;
        // The hash that checks the password, then its two salts.
        let made = |check: &[u8; 8], salt: &[u8; 8], user: &[u8]| {
            let mut proof = hash(password, check, user).to_vec();
            proof.extend(check);
            proof.extend(salt);
            let key = cbc(
                &Aes256::new(&hash(password, salt, user).into()),
                [0; 16],
                &chance.key,
            );
            (proof, key)
        };
        let (user, user_key) = made(user_check, user_salt, &[]);
        let (owner, owner_key) = made(owner_check, owner_salt, &user);

        let mut permissions = PERMISSIONS.to_le_bytes().to_vec();
        permissions.extend([0xff; 4]);
        // Its metadata is locked too.
        permissions.extend(b"Tadb");
        permissions.extend(chance.padding);
        Self {
            key: chance.key,
            user,
            user_key,
            owner,
            owner_key,
            permissions: cbc(&Aes256::new(&chance.key.into()), [0; 16], &permissions),
        }
    }

    /// `bytes` locked, after the 16 random ones they start from.
    pub fn locked(&self, bytes: &[u8], start: [u8; 16]) -> Vec<u8> {
        let padding = 16 - bytes.len() % 16;
        let mut padded = bytes.to_vec();
        padded.resize(
            bytes.len() + padding,
            u8::try_from(padding).expect("at most 16"),
        );
        let mut locked = start.to_vec();
        locked.extend(cbc(&Aes256::new(&self.key.into()), start, &padded));
        locked
    }
}

/// The standard's algorithm 2.B.
fn hash(password: &[u8], salt: &[u8], user: &[u8]) -> [u8; 32] {
    let mut digest = Sha256::digest([password, salt, user].concat()).to_vec();
    let mut round = 0;
    loop {
        let text = [password, &digest, user].concat().repeat(64);
        let start = <[u8; 16]>::try_from(&digest[16..32]).expect("16 bytes");
        let key = <[u8; 16]>::try_from(&digest[..16]).expect("16 bytes");
        let mixed = cbc(&Aes128::new(&key.into()), start, &text);
        let sum: u32 = mixed[..16].iter().map(|byte| u32::from(*byte)).sum();
        digest = match sum % 3 {
            0 => Sha256::digest(&mixed).to_vec(),
            1 => Sha384::digest(&mixed).to_vec(),
            _ => Sha512::digest(&mixed).to_vec(),
        };
        round += 1;
        let last = u32::from(*mixed.last().expect("it is not empty"));
        if round >= 64 && last <= round - 32 {
            break;
        }
    }
    <[u8; 32]>::try_from(&digest[..32]).expect("at least 32 bytes")
}

/// Encrypts whole blocks, each mixed with the one before.
fn cbc(
    cipher: &impl BlockCipherEncrypt<BlockSize = aes::cipher::consts::U16>,
    start: [u8; 16],
    bytes: &[u8],
) -> Vec<u8> {
    let mut before = start;
    let mut made = Vec::with_capacity(bytes.len());
    for block in bytes.as_chunks::<16>().0 {
        let mut mixed: [u8; 16] = std::array::from_fn(|at| block[at] ^ before[at]);
        cipher.encrypt_block((&mut mixed).into());
        made.extend(mixed);
        before = mixed;
    }
    made
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::saving::objects::hex;

    #[test]
    fn a_lock_opens_with_its_password() {
        let chance = Chance {
            key: std::array::from_fn(|at| at as u8),
            salts: [[1; 8], [2; 8], [3; 8], [4; 8]],
            padding: [5; 4],
        };
        let lock = Lock::new("s\u{e9}same", &chance);
        // The checks a reader makes, then the salts. The first is as another
        // program made it.
        assert_eq!(
            hex(&lock.user[..32]),
            "<be9b6d6ab5c94ce857ba04aebdea7b504ba29b9490b4f8acd1b9b264466202f3>"
        );
        assert_eq!(lock.user[32..], [[1; 8], [2; 8]].concat());
        assert_eq!(
            lock.owner[..32],
            hash("s\u{e9}same".as_bytes(), &[3; 8], &lock.user)
        );
        assert_eq!((lock.user_key.len(), lock.permissions.len()), (32, 16));
        // Whole blocks of padding, after what the lock starts from.
        assert_eq!(lock.locked(&[0; 16], [7; 16]).len(), 48);
    }
}
