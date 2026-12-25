//! Which mounts in the home are walked apart from it.

use std::fs;
use std::path::Path;

use domicile_host::home_drives::{drive_of, drives_under, WithoutDrives};
use domicile_host::home_walk::{walk, RealDirectory};

const MOUNTINFO: &str = "\
25 1 0:22 / / rw,relatime shared:1 - ext4 /dev/sda1 rw
30 25 0:40 / /home rw,relatime shared:2 - btrfs /dev/sda2 rw
41 30 0:51 / /home/ada/NAS rw,relatime shared:3 - nfs4 nas:/export rw
42 30 0:52 / /home/ada/My\\040server rw,nosuid shared:4 master:1 - fuse.sshfs ada@srv:/ rw
43 30 0:53 / /home/ada/Windows rw shared:5 - fuseblk /dev/sdb1 rw
44 30 0:54 / /home/ada/Games rw shared:6 - ext4 /dev/sdc1 rw
45 30 0:55 / /home/ada/.cache/doc rw shared:7 - fuse.portal portal rw
46 30 0:56 / /home/ada/.config rw shared:8 - tmpfs none rw
47 30 0:57 / /home/bob/NAS rw shared:9 - cifs //nas/bob rw
48 30 0:58 / /home/ada/Auto rw shared:10 - autofs systemd-1 rw
49 48 0:59 / /home/ada/Auto rw shared:11 - nfs nas:/auto rw
";

#[test]
fn a_drive_that_a_server_or_a_program_answers_for_is_found() {
    let found = drives_under(MOUNTINFO, Path::new("/home/ada"), &|path: &str| {
        path == ".cache"
    });

    assert_eq!(
        found,
        ["Auto", "My server", "NAS"],
        "local disks, other homes and omitted directories are not"
    );
}

#[test]
fn a_home_that_is_itself_on_a_drive_is_not_walked_apart() {
    assert_eq!(
        drives_under(MOUNTINFO, Path::new("/home/ada/NAS"), &|_: &str| false),
        Vec::<String>::new()
    );
}

#[test]
fn a_path_belongs_to_the_innermost_drive_that_holds_it() {
    let drives = ["NAS", "NAS/old"].map(str::to_string);

    assert_eq!(drive_of("NAS/film.mkv", &drives), Some(&drives[0]));
    assert_eq!(drive_of("NAS/old/film.mkv", &drives), Some(&drives[1]));
    // The walk that reads a drive's parent offers the drive itself.
    assert_eq!(drive_of("NAS/old", &drives), Some(&drives[0]));
    assert_eq!(drive_of("NAS", &drives), None);
    assert_eq!(drive_of("NAS-notes.txt", &drives), None);
}

#[test]
fn a_walk_without_drives_offers_them_and_does_not_read_them() {
    let home = tempfile::tempdir().expect("a home to lay out");
    fs::create_dir_all(home.path().join("NAS/films")).expect("the directory");
    fs::create_dir_all(home.path().join("Notes/films")).expect("the directory");
    let without = WithoutDrives {
        directory: &RealDirectory,
        drives: &["NAS".to_string()],
        home: home.path(),
    };

    let found: Vec<String> = walk(home.path(), &without, &|_: &str| false)
        .expect("home reads")
        .collect();

    assert_eq!(found, ["NAS", "Notes", "Notes/films"]);
}
