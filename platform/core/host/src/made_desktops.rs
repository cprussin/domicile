//! Where the desktops the assistant writes are, for what writes them and for
//! Settings, which lists them.

use std::io;
use std::path::{Path, PathBuf};

/// What a desktop's build starts from, in its project.
pub const ENTRY: &str = "src/index.tsx";

/// How a desktop looked when it was last shown, in its project.
pub const PICTURE: &str = "picture.png";

/// Their projects' folder, in the user's data home.
pub fn directory(data_home: &Path) -> PathBuf {
    data_home.join("domicile/desktops")
}

/// The names of those in `directory`, in order, or none without a folder.
pub fn names(directory: &Path) -> io::Result<Vec<String>> {
    let entries = match std::fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(why) if why.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(why) => return Err(why),
    };
    let mut names = Vec::new();
    for entry in entries {
        let entry = entry?;
        if let (true, Ok(name)) = (
            entry.path().join("package.json").is_file(),
            entry.file_name().into_string(),
        ) {
            names.push(name);
        }
    }
    names.sort();
    Ok(names)
}
