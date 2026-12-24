//! Makes a file of bytes the app was given, such as a picture dragged from a
//! web page.

use std::fs::{remove_file, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use crate::rename::file_name;
use crate::transfer::{keep_both, partial_in};
use crate::trouble::FilesError;

/// Makes a file called `name` of `bytes` in the folder `into`, by another name
/// when something there has it, and says where it is.
pub fn save(into: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, FilesError> {
    let name = file_name(name)?;
    // Hidden until it is whole.
    let partial = partial_in(into);
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&partial)?;
    let saved = file
        .write_all(bytes)
        .map_err(FilesError::from)
        .and_then(|()| keep_both(&partial, into, name));
    if saved.is_err() {
        remove_file(&partial)?;
    }
    saved
}

/// Adds `bytes` to the end of the file at `path`.
pub fn append(path: &Path, bytes: &[u8]) -> Result<(), FilesError> {
    OpenOptions::new()
        .append(true)
        .open(path)?
        .write_all(bytes)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;
    use crate::wire::Trouble;

    #[test]
    fn a_file_is_saved_beside_one_with_its_name() {
        let folder = Folder::new();
        for (name, bytes) in [("cat.png", b"one"), ("cat (2).png", b"two")] {
            let saved = save(folder.path(), "cat.png", bytes).expect("there is room");
            assert_eq!(saved, folder.at(name));
            assert_eq!(folder.says(name).expect("text").as_bytes(), bytes);
        }
        assert_eq!(folder.names(""), ["cat (2).png", "cat.png"]);
    }

    #[test]
    fn a_name_that_is_no_name_leaves_nothing() {
        let folder = Folder::new();
        for name in ["", "..", "../cat.png", &"a".repeat(300)] {
            let refused = save(folder.path(), name, b"one").expect_err("no such name");
            assert_eq!(refused.trouble(), Trouble::BadName, "{name:?}");
        }
        assert_eq!(folder.names(""), [""; 0]);
    }
}
