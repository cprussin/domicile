//! Makes zips, and unpacks them.

use std::collections::HashSet;
use std::ffi::{OsStr, OsString};
use std::fs::{self, DirBuilder, File, Metadata, OpenOptions};
use std::io::{self, BufReader, BufWriter, ErrorKind, Read, Seek, Write};
use std::os::unix::ffi::OsStringExt as _;
use std::os::unix::fs::{symlink, DirBuilderExt as _, OpenOptionsExt as _, PermissionsExt as _};
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rustix::fs::statvfs;
use zip::read::ZipFile;
use zip::write::{FullFileOptions, SimpleFileOptions};
use zip::{DateTime, ZipArchive, ZipWriter};

use crate::copying::{copy_bytes, ends_it, measure, Going};
use crate::free_name::names;
use crate::partial::{sweep, Partial};
use crate::transfer::{keep_both, Transferred};
use crate::trouble::FilesError;
use crate::wire::{Move, Trouble};

/// The most of a link's target that is read.
const LONGEST_TARGET: u64 = 4096;

/// The extra field with a date in seconds since 1970, by its id.
const TIMESTAMP: u16 = 0x5455;

/// Bytes from which a file is written as a large one, which a plain zip's 32
/// bits can't tell the size of from 4 GiB. Less, as it may grow meanwhile, and
/// what doesn't pack takes more.
const LARGE: u64 = 2 * 1024 * 1024 * 1024;

/// Makes a zip called `name` of `paths`, beside the first of them.
///
/// Links stay links. What cannot be read is left out, and told. `going` hears
/// the bytes read of the total and says whether to go on.
pub fn compress(
    paths: &[PathBuf],
    name: &str,
    going: &mut dyn FnMut(u64, u64) -> bool,
) -> Result<Transferred, FilesError> {
    let first = paths
        .first()
        .ok_or(ErrorKind::NotFound)
        .map_err(io::Error::from)?;
    let into = parent_of(first)?;
    if paths.iter().any(|path| into.starts_with(path)) {
        return Err(FilesError::IntoItself);
    }
    sweep(into);
    let partial = Partial::made_in(into)?;
    let mut failed = Vec::new();
    let zipped = write_zip(&partial.path, paths, &mut failed, going).and_then(|packed| {
        packed
            .then(|| keep_both(&partial.path, into, name))
            .transpose()
    });
    Ok(done(first, zipped?, failed))
}

/// The end of a zip made or unpacked from what is at `from`.
fn done(from: &Path, to: Option<PathBuf>, failed: Vec<(PathBuf, FilesError)>) -> Transferred {
    Transferred {
        moved: to
            .map(|to| Move {
                from: from.to_path_buf(),
                to,
            })
            .into_iter()
            .collect(),
        failed: failed
            .into_iter()
            .map(|(path, why)| why.about(path))
            .collect(),
        ..Transferred::default()
    }
}

/// Writes a zip of `paths` to `to`, where nothing is, and says whether
/// anything is in it.
fn write_zip(
    to: &Path,
    paths: &[PathBuf],
    failed: &mut Vec<(PathBuf, FilesError)>,
    going: &mut dyn FnMut(u64, u64) -> bool,
) -> Result<bool, FilesError> {
    let file = OpenOptions::new().write(true).create_new(true).open(to)?;
    let mut zipping = Zipping {
        zip: ZipWriter::new(BufWriter::new(file)).set_auto_large_file(),
        failed,
        packed: false,
    };
    zipping.pack(paths, going)?;
    zipping.zip.finish()?.flush()?;
    Ok(zipping.packed)
}

struct Zipping<'a> {
    zip: ZipWriter<BufWriter<File>>,
    /// What was left out, and why.
    failed: &'a mut Vec<(PathBuf, FilesError)>,
    /// Whether anything is in it.
    packed: bool,
}

impl Zipping<'_> {
    fn pack(
        &mut self,
        paths: &[PathBuf],
        going: &mut dyn FnMut(u64, u64) -> bool,
    ) -> Result<(), FilesError> {
        let total = paths.iter().map(|path| measure(path)).sum();
        if !going(0, total) {
            return Err(FilesError::Canceled);
        }
        let mut read = 0;
        let mut going = |more| {
            read += more;
            going(read, total)
        };
        let mut taken = HashSet::new();
        for path in paths {
            let name = path.file_name().unwrap_or_default();
            // Those a search found can have one name, which a zip holds once.
            let free = name.to_str().and_then(|name| {
                names(name, path.is_dir()).find(|name| taken.insert(name.clone()))
            });
            let name = free.as_deref().map_or(name, OsStr::new);
            self.add_or_tell(path, name, "", &mut going)?;
        }
        Ok(())
    }

    /// Adds the item at `path` to the zip's folder `under` as `name`. Fails
    /// only when nothing more can be added.
    fn add_or_tell(
        &mut self,
        path: &Path,
        name: &OsStr,
        under: &str,
        going: &mut Going<'_>,
    ) -> Result<(), FilesError> {
        match self.add(path, name, under, going) {
            Err(why) if ends_it(&why) => Err(why),
            Err(why) => {
                self.failed.push((path.to_path_buf(), why));
                Ok(())
            }
            Ok(()) => {
                self.packed = true;
                Ok(())
            }
        }
    }

    fn add(
        &mut self,
        path: &Path,
        name: &OsStr,
        under: &str,
        going: &mut Going<'_>,
    ) -> Result<(), FilesError> {
        let name = format!("{under}{}", utf8(name)?);
        let item = fs::symlink_metadata(path)?;
        let options = options_of(&item)?;
        if item.is_symlink() {
            let target = fs::read_link(path)?;
            self.zip
                .add_symlink(name, utf8(target.as_os_str())?, options)?;
        } else if item.is_dir() {
            let entries = fs::read_dir(path)?;
            let under = format!("{name}/");
            self.zip.add_directory(name, options)?;
            for entry in entries {
                let entry = entry?;
                self.add_or_tell(&entry.path(), &entry.file_name(), &under, going)?;
            }
        } else if item.is_file() {
            let mut file = File::open(path)?;
            self.zip.start_file(name, options)?;
            let read = copy_bytes(&mut file, &mut self.zip, going);
            // The writer gives up a file it can't hold by itself. Once more
            // would take the one before it out of the zip.
            if read.is_err() && self.zip.is_writing_file() {
                self.zip.abort_file()?;
            }
            read?;
        } else {
            return Err(FilesError::NoFile);
        }
        Ok(())
    }
}

/// How `item` is written down: its date, and whether it runs.
fn options_of(item: &Metadata) -> Result<FullFileOptions<'static, 'static>, FilesError> {
    let since = item
        .modified()?
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    Ok(SimpleFileOptions::DEFAULT
        .large_file(item.len() >= LARGE)
        .unix_permissions(item.permissions().mode() & 0o777)
        .last_modified_time(date(since))
        .with_extended_timestamp(u32::try_from(since).ok(), None, None)?)
}

/// `since`, in seconds since 1970, for apps that don't read the timestamp. A
/// zip's own dates have no time zone, and this one is in UTC.
fn date(since: u64) -> DateTime {
    let part = |number: u64| u8::try_from(number).unwrap_or_default();
    let (days, seconds) = (since / 86_400, since % 86_400);
    // Years that start in March, so a leap day is a year's last.
    let from_march = days + 719_468;
    let (era, day) = (from_march / 146_097, from_march % 146_097);
    let year = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let day = day - (365 * year + year / 4 - year / 100);
    let month = (5 * day + 2) / 153;
    let year = era * 400 + year + u64::from(month >= 10);
    DateTime::from_date_and_time(
        u16::try_from(year).unwrap_or(u16::MAX),
        part(if month < 10 { month + 3 } else { month - 9 }),
        part(day - (153 * month + 2) / 5 + 1),
        part(seconds / 3600),
        part(seconds / 60 % 60),
        part(seconds % 60),
    )
    // Before 1980, or after 2107.
    .unwrap_or(DateTime::DEFAULT)
}

/// Unpacks the zip at `path` beside it: one item as it is, more in a folder
/// with the zip's name.
///
/// Nothing in a zip can go outside what is unpacked, by its name or through a
/// link. What would is left out, and told. `going` hears the bytes written of
/// the total and says whether to go on.
pub fn extract(
    path: &Path,
    going: &mut dyn FnMut(u64, u64) -> bool,
) -> Result<Transferred, FilesError> {
    let into = parent_of(path)?;
    let mut zip = ZipArchive::new(BufReader::new(File::open(path)?))?;
    let total = unpacked_size(&zip)?;
    let drive = statvfs(into).map_err(io::Error::from)?;
    if total > drive.f_bavail.saturating_mul(drive.f_frsize) {
        return Err(io::Error::from(ErrorKind::StorageFull).into());
    }

    let name = path.file_stem().unwrap_or_default();
    sweep(into);
    let partial = Partial::made_in(into)?;
    DirBuilder::new().mode(0o700).create(&partial.path)?;
    let folder = partial.path.join(name);
    let mut written = 0;
    let unpacked = fs::create_dir(&folder)
        .map_err(FilesError::from)
        .and_then(|()| {
            unpack(&mut zip, &folder, into, &mut |more| {
                written += more;
                going(written, total)
            })
        })
        .and_then(|(failed, one)| Ok((failed, settle(&folder, into, one)?)));
    let (failed, to) = unpacked?;
    Ok(done(path, Some(to), failed))
}

/// Moves what was unpacked in `folder` to `into`: its item when it holds `one`
/// ([`unpack`]), or itself.
fn settle(folder: &Path, into: &Path, one: bool) -> Result<PathBuf, FilesError> {
    let only = match one {
        true => fs::read_dir(folder)?.next().transpose()?,
        false => None,
    }
    .map(|only| only.path());
    let item = only.as_deref().unwrap_or(folder);
    keep_both(
        item,
        into,
        &item.file_name().unwrap_or_default().to_string_lossy(),
    )
}

/// The bytes in `zip` once unpacked, as it says.
fn unpacked_size<R: Read + Seek>(zip: &ZipArchive<R>) -> Result<u64, FilesError> {
    (0..zip.len()).try_fold(0_u64, |total, index| {
        Ok(total.saturating_add(zip.by_index_data(index)?.size()))
    })
}

/// Unpacks everything in `zip` into the empty `folder`, and gives what it left
/// out, by where it would be in `into`, and whether the zip is of one item.
/// Its links stay in that item, which can go anywhere. Those of a zip of more
/// stay in `folder`, even if only one could be unpacked.
fn unpack<R: Read + Seek>(
    zip: &mut ZipArchive<R>,
    folder: &Path,
    into: &Path,
    going: &mut Going<'_>,
) -> Result<(Vec<(PathBuf, FilesError)>, bool), FilesError> {
    let mut failed = Vec::new();
    let mut links = Vec::new();
    let mut tops = HashSet::new();
    if !going(0) {
        return Err(FilesError::Canceled);
    }
    for index in 0..zip.len() {
        let mut item = zip.by_index(index)?;
        let shown = into.join(item.name()?.trim_start_matches('/'));
        let name = inside(&item);
        tops.extend(
            name.as_deref()
                .and_then(|name| name.iter().next())
                .map(OsStr::to_os_string),
        );
        let unpacked = match name {
            None => Err(FilesError::Outside),
            Some(name) if item.is_symlink() => {
                let mut target = Vec::new();
                Unpacked(item)
                    .take(LONGEST_TARGET)
                    .read_to_end(&mut target)?;
                links.push((name, PathBuf::from(OsString::from_vec(target)), shown));
                continue;
            }
            Some(name) => unpack_item(&mut item, &folder.join(name), going),
        };
        match unpacked {
            Err(why) if ends_it(&why) || why.trouble() == Trouble::Damaged => return Err(why),
            Err(why) => failed.push((shown, why)),
            Ok(()) => {}
        }
    }
    let one = tops.len() == 1;
    // Last, so nothing is written through one.
    for (name, target, shown) in links {
        if let Err(why) = link(folder, &name, &target, usize::from(one)) {
            failed.push((shown, why));
        }
    }
    Ok((failed, one))
}

/// Where `item` goes in the folder it is unpacked to, if in it.
fn inside<R: Read>(item: &ZipFile<'_, R>) -> Option<PathBuf> {
    let name = item.enclosed_name()?;
    name.components()
        .all(|part| matches!(part, Component::Normal(_)))
        .then_some(name)
}

/// Writes a file or folder of a zip to `to`, where no other file is.
fn unpack_item<R: Read>(
    item: &mut ZipFile<'_, R>,
    to: &Path,
    going: &mut Going<'_>,
) -> Result<(), FilesError> {
    if item.is_dir() {
        return Ok(fs::create_dir_all(to)?);
    }
    if let Some(folder) = to.parent() {
        fs::create_dir_all(folder)?;
    }
    let runs = item.unix_mode().is_some_and(|mode| mode & 0o100 != 0);
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(if runs { 0o777 } else { 0o666 })
        .open(to)?;
    let modified = item.extra_data().as_deref().and_then(timestamp);
    let size = item.size();
    copy_bytes(&mut Unpacked(item.by_ref()).take(size), &mut file, going)?;
    // The end is where the zip's checksum is looked at.
    if Unpacked(item).read(&mut [0])? != 0 {
        return Err(io::Error::new(ErrorKind::InvalidData, "it holds more than it says").into());
    }
    if let Some(modified) = modified {
        // Some drives keep no dates.
        match file.set_modified(modified) {
            Err(why)
                if !matches!(
                    why.kind(),
                    ErrorKind::PermissionDenied | ErrorKind::Unsupported
                ) =>
            {
                return Err(why.into())
            }
            _ => {}
        }
    }
    Ok(())
}

/// The date in a zip item's extra fields, if one is.
fn timestamp(mut fields: &[u8]) -> Option<SystemTime> {
    while let [id, more_id, size, more_size, rest @ ..] = fields {
        let size = usize::from(u16::from_le_bytes([*size, *more_size]));
        let (field, after) = rest.split_at_checked(size)?;
        if u16::from_le_bytes([*id, *more_id]) == TIMESTAMP {
            return match field {
                [flags, a, b, c, d, ..] if flags & 1 == 1 => Some(
                    UNIX_EPOCH + Duration::from_secs(u32::from_le_bytes([*a, *b, *c, *d]).into()),
                ),
                _ => None,
            };
        }
        fields = after;
    }
    None
}

/// Makes the link `name` in `folder`, if what it leads to is in there, `top`
/// folders down, and no other link is in `name`.
fn link(folder: &Path, name: &Path, target: &Path, top: usize) -> Result<(), FilesError> {
    let depth = name.components().count() - 1;
    let ups = target
        .components()
        .take_while(|part| *part == Component::ParentDir)
        .count();
    // After a name, `..` could lead up from wherever another link goes.
    let stays = !through_a_link(folder, name)
        && ups + top <= depth
        && target
            .components()
            .skip(ups)
            .all(|part| matches!(part, Component::Normal(_) | Component::CurDir));
    if stays {
        let to = folder.join(name);
        if let Some(folder) = to.parent() {
            fs::create_dir_all(folder)?;
        }
        Ok(symlink(target, to)?)
    } else {
        Err(FilesError::Outside)
    }
}

/// Whether a folder that `name` names in `folder` is a link: what is in it is
/// not as many folders down as `name` says.
fn through_a_link(folder: &Path, name: &Path) -> bool {
    name.ancestors()
        .skip(1)
        .any(|above| folder.join(above).is_symlink())
}

/// Reads what is in a zip. That it fails is the zip's fault, not the drive's.
struct Unpacked<R>(R);

impl<R: Read> Read for Unpacked<R> {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        self.0
            .read(into)
            .map_err(|why| io::Error::new(ErrorKind::InvalidData, why))
    }
}

fn parent_of(path: &Path) -> Result<&Path, FilesError> {
    Ok(path
        .parent()
        .ok_or(ErrorKind::NotFound)
        .map_err(io::Error::from)?)
}

/// `name` as a zip holds it.
fn utf8(name: &OsStr) -> Result<&str, FilesError> {
    name.to_str()
        .ok_or_else(|| FilesError::BadName(name.to_string_lossy().into_owned()))
}

#[cfg(test)]
mod tests {
    use std::fs::Permissions;
    use std::fs::{create_dir, read_link, set_permissions, write};
    use std::os::unix::net::UnixListener;

    use super::*;
    use crate::test_folder::Folder;

    impl Folder {
        fn compress(&self, paths: &[&str], name: &str) -> Transferred {
            let paths: Vec<_> = paths.iter().map(|path| self.at(path)).collect();
            compress(&paths, name, &mut |_, _| true).expect("it zips")
        }

        fn extract(&self, name: &str) -> Result<Transferred, FilesError> {
            extract(&self.at(name), &mut |_, _| true)
        }

        /// A zip called `name` that `add` fills.
        fn zip(&self, name: &str, add: impl FnOnce(&mut ZipWriter<File>)) {
            let mut zip = ZipWriter::new(File::create(self.at(name)).expect("a file"));
            add(&mut zip);
            zip.finish().expect("a zip");
        }
    }

    fn put(zip: &mut ZipWriter<File>, name: &str, text: &str) {
        zip.start_file(name, SimpleFileOptions::DEFAULT)
            .expect("an entry");
        zip.write_all(text.as_bytes()).expect("its bytes");
    }

    fn put_link(zip: &mut ZipWriter<File>, name: &str, target: &str) {
        zip.add_symlink(name, target, SimpleFileOptions::DEFAULT)
            .expect("a link");
    }

    fn went(done: &Transferred) -> Vec<&Path> {
        done.moved.iter().map(|moved| &*moved.to).collect()
    }

    fn left_out(done: &Transferred) -> Vec<&Path> {
        done.failed.iter().map(|failure| &*failure.path).collect()
    }

    #[test]
    fn a_folder_comes_back_as_it_was() {
        let desk = Folder::new();
        let then = UNIX_EPOCH + Duration::from_secs(1_000_000_001);
        desk.file("trip/deep/run.sh");
        desk.file("trip/photo.jpg");
        create_dir(desk.at("trip/empty")).expect("a folder");
        symlink("../photo.jpg", desk.at("trip/deep/link")).expect("a link");
        set_permissions(desk.at("trip/deep/run.sh"), Permissions::from_mode(0o4755))
            .expect("a mode");
        File::open(desk.at("trip/photo.jpg"))
            .and_then(|file| file.set_modified(then))
            .expect("a date");

        let zipped = desk.compress(&["trip"], "trip.zip");
        assert_eq!(went(&zipped), [desk.at("trip.zip")]);
        assert_eq!(zipped.failed, vec![]);
        // One item keeps its name, beside the one that has it.
        let done = desk.extract("trip.zip").expect("it unpacks");
        assert_eq!(went(&done), [desk.at("trip (2)")]);
        assert_eq!(done.failed, vec![]);

        assert_eq!(desk.names(""), ["trip", "trip (2)", "trip.zip"]);
        assert_eq!(desk.names("trip (2)"), ["deep", "empty", "photo.jpg"]);
        assert_eq!(
            desk.says("trip (2)/deep/link").as_deref(),
            Some("trip/photo.jpg")
        );
        let item = |name: &str| fs::metadata(desk.at(name)).expect("it is there");
        assert_eq!(item("trip (2)/photo.jpg").modified().expect("a date"), then);
        assert_eq!(item("trip (2)/photo.jpg").permissions().mode() & 0o111, 0);
        // Never one that runs as its owner.
        assert_eq!(
            item("trip (2)/deep/run.sh").permissions().mode() & 0o7100,
            0o100
        );
    }

    #[test]
    fn many_items_unpack_into_a_folder_with_the_zips_name() {
        let desk = Folder::new();
        desk.file("a");
        desk.file("b");
        desk.compress(&["a", "b"], "Archive.zip");
        assert_eq!(
            went(&desk.compress(&["a", "b"], "Archive.zip")),
            [desk.at("Archive (2).zip")]
        );
        let done = desk.extract("Archive.zip").expect("it unpacks");
        assert_eq!(went(&done), [desk.at("Archive")]);
        assert_eq!(desk.names("Archive"), ["a", "b"]);
        assert_eq!(
            desk.names(""),
            ["Archive", "Archive (2).zip", "Archive.zip", "a", "b"]
        );
    }

    /// Such as two photos of one name that a search found.
    #[test]
    fn items_of_one_name_are_all_zipped() {
        let desk = Folder::new();
        desk.file("a/x.txt");
        desk.file("b/x.txt");
        let done = desk.compress(&["a/x.txt", "b/x.txt"], "Archive.zip");
        assert_eq!(done.failed, vec![]);
        desk.extract("a/Archive.zip").expect("it unpacks");
        assert_eq!(desk.says("a/Archive/x.txt").as_deref(), Some("a/x.txt"));
        assert_eq!(desk.says("a/Archive/x (2).txt").as_deref(), Some("b/x.txt"));
    }

    #[test]
    fn what_cannot_be_zipped_is_left_out_and_told() {
        let desk = Folder::new();
        desk.file("a/x");
        let _socket = UnixListener::bind(desk.at("a/socket")).expect("a socket");
        let done = desk.compress(&["a", "gone"], "a.zip");
        assert_eq!(left_out(&done), [desk.at("a/socket"), desk.at("gone")]);
        assert_eq!(went(&done), [desk.at("a.zip")]);

        let done = desk.compress(&["a/socket"], "none.zip");
        assert_eq!(done.moved, vec![]);
        assert_eq!(desk.names("a"), ["socket", "x"]);
    }

    #[test]
    fn a_zip_does_not_go_into_what_it_is_of() {
        let desk = Folder::new();
        desk.file("a/x");
        let why = compress(&[desk.at("a/x"), desk.at("a")], "a.zip", &mut |_, _| true)
            .expect_err("it would hold itself");
        assert_eq!(why.trouble(), Trouble::IntoItself);
    }

    #[test]
    fn nothing_unpacks_outside_its_folder() {
        let desk = Folder::new();
        create_dir(desk.at("in")).expect("a folder");
        desk.zip("in/bad.zip", |zip| {
            put(zip, "ok", "ok");
            put(zip, "../up", "bad");
            put(zip, "a/../../up", "bad");
            put(zip, "..\\up", "bad");
            put(zip, "\\\\?\\C:\\../../up", "bad");
            put(zip, "/rooted", "ok");
        });
        let done = desk.extract("in/bad.zip").expect("the rest unpacks");
        assert_eq!(done.failed.len(), 4);
        assert_eq!(desk.names("in/bad"), ["ok", "rooted"]);
        assert_eq!(desk.names(""), ["in"]);
        assert_eq!(desk.names("in"), ["bad", "bad.zip"]);
    }

    #[test]
    fn a_link_leads_nowhere_else_and_nothing_is_written_through_one() {
        let desk = Folder::new();
        create_dir(desk.at("out")).expect("a folder");
        let out = desk.at("out");
        desk.zip("bad.zip", |zip| {
            put_link(zip, "rooted", out.to_str().expect("a UTF-8 path"));
            put_link(zip, "up", "../out");
            put_link(zip, "here", ".");
            // Through `here`, one folder further up than it says.
            put_link(zip, "deep/sly", "../here/../../out");
            put_link(zip, "deep/good", "../file");
            put_link(zip, "through", "deep");
            put(zip, "through/x", "x");
            put(zip, "file", "file");
        });
        let done = desk.extract("bad.zip").expect("the rest unpacks");
        let into = |name: &str| desk.path().join(name);
        assert_eq!(
            left_out(&done),
            [
                into("rooted"),
                into("up"),
                into("deep/sly"),
                into("through")
            ]
        );
        assert_eq!(desk.names("bad"), ["deep", "file", "here", "through"]);
        assert_eq!(desk.says("bad/deep/good").as_deref(), Some("file"));
        assert_eq!(desk.says("bad/through/x").as_deref(), Some("x"));
        assert_eq!(desk.names("out"), Vec::<String>::new());
    }

    /// `a/b/up/out` is less deep than its name says, as `up` leads higher.
    #[test]
    fn no_link_is_made_through_another() {
        let desk = Folder::new();
        desk.zip("bad.zip", |zip| {
            put(zip, "file", "file");
            put_link(zip, "a/b/up", "../..");
            put_link(zip, "a/b/up/out", "../../..");
            put_link(zip, "a/b/up/deep/in", "file");
        });
        let done = desk.extract("bad.zip").expect("the rest unpacks");
        assert_eq!(
            left_out(&done),
            [desk.at("a/b/up/out"), desk.at("a/b/up/deep/in")]
        );
        assert_eq!(desk.names("bad"), ["a", "file"]);
    }

    /// It comes out beside the zip, where `..` is the zip's own folder.
    #[test]
    fn a_link_in_a_zips_one_folder_stays_in_that_folder() {
        let desk = Folder::new();
        desk.zip("a.zip", |zip| {
            put(zip, "a/x", "x");
            put_link(zip, "a/good", "x");
            put_link(zip, "a/bad", "../secret");
        });
        let done = desk.extract("a.zip").expect("the rest unpacks");
        assert_eq!(left_out(&done), [desk.at("a/bad")]);
        assert_eq!(
            read_link(desk.at("a/good")).expect("a link"),
            Path::new("x")
        );
    }

    #[test]
    fn a_zip_whose_other_item_is_left_out_keeps_its_own_folder() {
        let desk = Folder::new();
        desk.zip("two.zip", |zip| {
            put(zip, "a/note", "hi");
            put_link(zip, "a/up", "../beside");
            put_link(zip, "b", "/etc");
        });
        let done = desk.extract("two.zip").expect("it unpacks");
        // Moved out of it, `a/up` would lead beside the zip.
        assert_eq!(went(&done), [desk.at("two")]);
        assert_eq!(left_out(&done), [desk.at("b")]);
        assert_eq!(desk.names("two/a"), ["note", "up"]);
    }

    #[test]
    fn a_damaged_zip_leaves_nothing() {
        let desk = Folder::new();
        desk.zip("a.zip", |zip| {
            zip.start_file(
                "x",
                SimpleFileOptions::DEFAULT.compression_method(zip::CompressionMethod::Stored),
            )
            .expect("an entry");
            zip.write_all(b"needle").expect("its bytes");
        });
        let mut bytes = fs::read(desk.at("a.zip")).expect("a zip");
        let at = bytes
            .windows(6)
            .position(|some| some == b"needle")
            .expect("the bytes");
        bytes[at] = b'N';
        write(desk.at("a.zip"), &bytes).expect("a file");
        write(desk.at("cut.zip"), &bytes[..40]).expect("a file");
        for name in ["a.zip", "cut.zip"] {
            let why = desk.extract(name).expect_err("it is damaged");
            assert_eq!(why.trouble(), Trouble::Damaged, "{name}: {why}");
        }
        assert_eq!(desk.names(""), ["a.zip", "cut.zip"]);
    }

    /// The zip called `name`, whose every item says it is `size` bytes.
    fn lie(desk: &Folder, name: &str, size: u32) {
        let mut bytes = fs::read(desk.at(name)).expect("a zip");
        let items: Vec<_> = bytes
            .windows(4)
            .enumerate()
            .filter_map(|(at, some)| (some == b"PK\x01\x02").then_some(at))
            .collect();
        for at in items {
            bytes[at + 24..at + 28].copy_from_slice(&size.to_le_bytes());
        }
        write(desk.at(name), bytes).expect("a file");
    }

    #[test]
    fn a_zip_too_big_for_the_drive_is_not_begun() {
        let desk = Folder::new();
        let size = u32::MAX - 1;
        let drive = statvfs(desk.path()).expect("a drive");
        let items = drive.f_bavail * drive.f_frsize / u64::from(size) + 2;
        desk.zip("a.zip", |zip| {
            for item in 0..items {
                put(zip, &item.to_string(), "x");
            }
        });
        lie(&desk, "a.zip", size);
        let why = desk.extract("a.zip").expect_err("it does not fit");
        assert_eq!(why.trouble(), Trouble::NoRoom);
        assert_eq!(desk.names(""), ["a.zip"]);
    }

    #[test]
    fn a_zip_unpacks_no_more_than_it_says() {
        let desk = Folder::new();
        desk.zip("a.zip", |zip| put(zip, "x", "needle"));
        lie(&desk, "a.zip", 3);
        let why = desk.extract("a.zip").expect_err("it holds more");
        assert_eq!(why.trouble(), Trouble::Damaged);
        assert_eq!(desk.names(""), ["a.zip"]);
    }

    #[test]
    fn one_told_to_stop_leaves_nothing() {
        let desk = Folder::new();
        desk.file("a");
        desk.file("b");
        let mut told = Vec::new();
        let why = compress(
            &[desk.at("a"), desk.at("b")],
            "z.zip",
            &mut |done, total| {
                told.push((done, total));
                done < 2
            },
        )
        .expect_err("it was told to stop");
        assert_eq!(why.trouble(), Trouble::Canceled);
        assert_eq!(told, vec![(0, 2), (1, 2), (2, 2)]);
        assert_eq!(desk.names(""), ["a", "b"]);

        desk.compress(&["a", "b"], "z.zip");
        let why =
            extract(&desk.at("z.zip"), &mut |done, _| done < 1).expect_err("it was told to stop");
        assert_eq!(why.trouble(), Trouble::Canceled);
        assert_eq!(desk.names(""), ["a", "b", "z.zip"]);
    }

    #[test]
    fn a_file_a_plain_zip_cannot_hold_is_written_as_a_large_one() {
        let desk = Folder::new();
        let big = File::create(desk.at("big")).expect("a file");
        // It takes no room, and is not read: that takes a minute.
        for (size, large) in [(1, false), (5 << 30, true)] {
            big.set_len(size).expect("a size");
            let item = big.metadata().expect("it is there");
            desk.zip("a.zip", |zip| {
                zip.start_file("big", options_of(&item).expect("a date"))
                    .expect("an entry");
            });
            let bytes = fs::read(desk.at("a.zip")).expect("a zip");
            // The extra field with sizes of 64 bits.
            let has = bytes.windows(4).any(|some| some == [1, 0, 16, 0]);
            assert_eq!(has, large, "{size}");
        }
    }

    #[test]
    fn a_date_is_written_for_apps_that_read_no_timestamp() {
        let told = |since| {
            let date = date(since);
            (
                (date.year(), date.month(), date.day()),
                (date.hour(), date.minute(), date.second()),
            )
        };
        assert_eq!(told(1_798_020_610), ((2026, 12, 23), (10, 10, 10)));
        assert_eq!(told(1_709_164_800), ((2024, 2, 29), (0, 0, 0)));
        assert_eq!(told(1_709_251_198), ((2024, 2, 29), (23, 59, 58)));
        assert_eq!(told(0), ((1980, 1, 1), (0, 0, 0)));
    }
}
