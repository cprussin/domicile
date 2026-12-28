//! The thumbnails every file manager shares, by freedesktop's [thumbnail
//! specification][spec]: a PNG named by its file's URI, which says when the
//! file had changed. The app makes them; this keeps and finds them.
//!
//! [spec]: https://specifications.freedesktop.org/thumbnail-spec/latest/

use std::fs::{metadata, read, remove_file, rename, DirBuilder, OpenOptions};
use std::io::{BufWriter, Cursor};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

use domicile_host::uri::{percent_encoded, GLIB_PATH};

use crate::md5::md5_hex;
use crate::trouble::FilesError;

/// Longest side of a kept thumbnail, in pixels: the specification's `large`.
const LONGEST_SIDE: u32 = 256;

/// The specification's folders of thumbnails large enough, best first.
const FOLDERS: [&str; 3] = [LARGE, "x-large", "xx-large"];
const LARGE: &str = "large";

const URI: &str = "Thumb::URI";
const CHANGED: &str = "Thumb::MTime";

/// The thumbnails in one folder.
#[derive(Clone, Copy)]
pub struct Thumbnails<'a> {
    root: &'a Path,
}

impl<'a> Thumbnails<'a> {
    /// Those in `root`, which need not exist.
    pub fn kept_in(root: &'a Path) -> Self {
        Self { root }
    }

    /// What is kept for the file at `path`.
    pub fn of(self, path: &Path) -> Result<Found, FilesError> {
        let changed = metadata(path)?.mtime();
        let name = name_of(&uri_of(path));
        let picture = FOLDERS
            .iter()
            .filter(|_| !path.starts_with(self.root))
            .filter_map(|folder| read(self.root.join(folder).join(&name)).ok())
            .find(|picture| says_changed(picture, &changed.to_string()));
        Ok(Found { changed, picture })
    }

    /// Keeps `picture`, a PNG, as the thumbnail of the file at `path`,
    /// drawn of it as it was when it said `changed`: it can have changed since.
    pub fn keep(self, path: &Path, picture: &[u8], changed: i64) -> Result<(), FilesError> {
        let small = small_png(picture)?;
        if path.starts_with(self.root) {
            return Ok(());
        }
        let uri = uri_of(path);
        let folder = self.root.join(LARGE);
        DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&folder)?;
        let name = name_of(&uri);
        let half = folder.join(format!(
            ".{name}.{}.{}",
            std::process::id(),
            HALF_WRITTEN.fetch_add(1, Ordering::Relaxed)
        ));
        let kept = small
            .written(&half, &uri, &changed.to_string())
            .and_then(|()| Ok(rename(&half, folder.join(name))?));
        if kept.is_err() {
            // Gone already when it could not be made.
            remove_file(&half).ok();
        }
        kept
    }
}

/// What is kept for a file.
#[derive(Debug, PartialEq)]
pub struct Found {
    /// When the file changed, in seconds since 1970.
    pub changed: i64,
    /// Its PNG, if the file has not changed since.
    pub picture: Option<Vec<u8>>,
}

/// Counts the thumbnails written, so no two are written in one place.
static HALF_WRITTEN: AtomicU64 = AtomicU64::new(0);

fn uri_of(path: &Path) -> String {
    format!(
        "file://{}",
        percent_encoded(&path.to_string_lossy(), GLIB_PATH)
    )
}

fn name_of(uri: &str) -> String {
    format!("{}.png", md5_hex(uri.as_bytes()))
}

/// Whether `picture` says its file changed at `changed`.
fn says_changed(picture: &[u8], changed: &str) -> bool {
    png::Decoder::new(Cursor::new(picture))
        .read_info()
        .is_ok_and(|reader| {
            reader
                .info()
                .uncompressed_latin1_text
                .iter()
                .any(|text| text.keyword == CHANGED && text.text == changed)
        })
}

/// A decoded PNG.
struct Small {
    width: u32,
    height: u32,
    color: png::ColorType,
    pixels: Vec<u8>,
}

/// `picture` decoded, if it is a PNG no larger than a thumbnail.
fn small_png(picture: &[u8]) -> Result<Small, FilesError> {
    let bad = |why: String| FilesError::BadPicture(why);
    let mut decoder = png::Decoder::new(Cursor::new(picture));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().map_err(|why| bad(why.to_string()))?;
    let (width, height) = reader.info().size();
    if width.max(height) > LONGEST_SIDE {
        return Err(bad(format!("it is {width} by {height}")));
    }
    let mut pixels = vec![0; reader.output_buffer_size().expect("a small picture fits")];
    let frame = reader
        .next_frame(&mut pixels)
        .map_err(|why| bad(why.to_string()))?;
    pixels.truncate(frame.buffer_size());
    Ok(Small {
        width,
        height,
        color: frame.color_type,
        pixels,
    })
}

impl Small {
    /// Writes this to a new file at `path`, saying what it is a thumbnail of.
    fn written(&self, path: &Path, uri: &str, changed: &str) -> Result<(), FilesError> {
        let file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(path)?;
        let mut encoder = png::Encoder::new(BufWriter::new(file), self.width, self.height);
        encoder.set_color(self.color);
        let write = || -> Result<(), png::EncodingError> {
            for (keyword, text) in [(URI, uri), (CHANGED, changed)] {
                encoder.add_text_chunk(keyword.to_owned(), text.to_owned())?;
            }
            let mut writer = encoder.write_header()?;
            writer.write_image_data(&self.pixels)?;
            writer.finish()
        };
        write().map_err(|why| match why {
            png::EncodingError::IoError(why) => why.into(),
            why => FilesError::BadPicture(why.to_string()),
        })
    }
}

#[cfg(test)]
mod tests {
    use std::fs::{read_dir, write, File};
    use std::os::unix::fs::PermissionsExt;
    use std::time::{Duration, SystemTime};

    use tempfile::{tempdir, TempDir};

    use super::*;

    /// A red PNG `side` pixels a side.
    fn png(side: u32) -> Vec<u8> {
        let mut bytes = Vec::new();
        let mut encoder = png::Encoder::new(&mut bytes, side, side);
        encoder.set_color(png::ColorType::Rgb);
        let mut writer = encoder.write_header().expect("a header");
        writer
            .write_image_data(&[255, 0, 0].repeat((side * side) as usize))
            .expect("pixels");
        writer.finish().expect("an end");
        bytes
    }

    /// A folder with a file `a photo.jpg` in it.
    fn desk() -> TempDir {
        let desk = tempdir().expect("a folder");
        write(desk.path().join("a photo.jpg"), "").expect("a file");
        desk
    }

    fn change(path: &Path, at: u64) {
        File::options()
            .write(true)
            .open(path)
            .and_then(|file| file.set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(at)))
            .expect("a time");
    }

    #[test]
    fn a_kept_thumbnail_is_found_until_its_file_changes() {
        let desk = desk();
        let (root, photo) = (desk.path().join("kept"), desk.path().join("a photo.jpg"));
        let thumbnails = Thumbnails::kept_in(&root);
        change(&photo, 1000);
        let none = Found {
            changed: 1000,
            picture: None,
        };
        assert_eq!(thumbnails.of(&photo).expect("an answer"), none);

        thumbnails.keep(&photo, &png(2), 1000).expect("kept");
        let found = thumbnails.of(&photo).expect("an answer");
        let kept = found.picture.expect("one");
        let info = png::Decoder::new(Cursor::new(kept))
            .read_info()
            .expect("a PNG")
            .info()
            .clone();
        assert_eq!((info.width, info.height), (2, 2));

        change(&photo, 1001);
        assert_eq!(thumbnails.of(&photo).expect("an answer").picture, None);
        // One drawn of the file as it was before.
        thumbnails.keep(&photo, &png(2), 1000).expect("kept");
        assert_eq!(thumbnails.of(&photo).expect("an answer").picture, None);
    }

    #[test]
    fn a_thumbnail_is_where_and_as_other_file_managers_keep_it() {
        let desk = desk();
        let (root, photo) = (desk.path().join("kept"), desk.path().join("a photo.jpg"));
        change(&photo, 1000);
        Thumbnails::kept_in(&root)
            .keep(&photo, &png(2), 1000)
            .expect("kept");

        let uri = format!("file://{}/a%20photo.jpg", desk.path().display());
        let kept = root
            .join("large")
            .join(format!("{}.png", md5_hex(uri.as_bytes())));
        let reader = png::Decoder::new(Cursor::new(read(&kept).expect("a file")))
            .read_info()
            .expect("a PNG");
        let said: Vec<_> = reader
            .info()
            .uncompressed_latin1_text
            .iter()
            .map(|text| (text.keyword.clone(), text.text.clone()))
            .collect();
        assert_eq!(
            said,
            [(URI.into(), uri), (CHANGED.into(), "1000".to_owned())]
        );
        let mode = |path: &Path| metadata(path).expect("it").permissions().mode() & 0o777;
        assert_eq!(mode(&kept), 0o600);
        assert_eq!(mode(&root), 0o700);
        // Nothing half-written is left beside it.
        assert_eq!(read_dir(root.join("large")).expect("it").count(), 1);
    }

    #[test]
    fn what_is_no_small_png_is_not_kept() {
        let desk = desk();
        let (root, photo) = (desk.path().join("kept"), desk.path().join("a photo.jpg"));
        for picture in [b"GIF89a".to_vec(), png(257)] {
            assert!(matches!(
                Thumbnails::kept_in(&root).keep(&photo, &picture, 1000),
                Err(FilesError::BadPicture(_))
            ));
        }
        assert!(!root.exists());
    }

    /// The specification's own example.
    #[test]
    fn a_thumbnail_is_named_by_its_files_uri() {
        assert_eq!(
            name_of(&uri_of(Path::new("/home/jens/photos/me.png"))),
            "c6ee772d9e49320e97ec29a7eb5b1697.png"
        );
    }

    /// Keeping one of a thumbnail changes the folder, which asks for more.
    #[test]
    fn a_thumbnail_has_no_thumbnail() {
        let root = tempdir().expect("a folder");
        let thumbnail = root.path().join("large.png");
        write(&thumbnail, png(2)).expect("a file");
        let thumbnails = Thumbnails::kept_in(root.path());
        thumbnails
            .keep(&thumbnail, &png(2), 1000)
            .expect("an answer");
        assert_eq!(thumbnails.of(&thumbnail).expect("an answer").picture, None);
        assert_eq!(read_dir(root.path()).expect("it").count(), 1);
    }
}
