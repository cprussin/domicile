//! Why the service did not do as asked.

use std::io::ErrorKind;
use std::path::PathBuf;

use rustix::io::Errno;
use thiserror::Error;
use zip::result::ZipError;

use crate::wire::{Failure, Trouble};

#[derive(Debug, Error)]
pub enum FilesError {
    #[error("{0:?} is no name for a file")]
    BadName(String),
    #[error("the request could not be read: {0}")]
    Unread(String),
    #[error("the drive has no trash this user can use: {0}")]
    NoTrash(std::io::Error),
    #[error("it holds a mounted drive or the trash")]
    InUse,
    #[error("an item cannot go into itself, or in place of what holds it")]
    IntoItself,
    #[error("it would go outside the folder it is unpacked to")]
    Outside,
    #[error("it has a password")]
    Locked,
    #[error("a device, pipe or socket is no file to copy")]
    NoFile,
    #[error("it changed while it was copied")]
    Changed,
    #[error("the app canceled it")]
    Canceled,
    #[error("it is not in the trash, or the trash does not say where it was")]
    NotTrashed,
    #[error("not a small PNG: {0}")]
    BadPicture(String),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

impl From<ZipError> for FilesError {
    fn from(why: ZipError) -> Self {
        match why {
            ZipError::Io(why) if why.kind() != ErrorKind::UnexpectedEof => Self::Io(why),
            ZipError::UnsupportedArchive(ZipError::PASSWORD_REQUIRED) => Self::Locked,
            why => Self::Io(std::io::Error::new(ErrorKind::InvalidData, why)),
        }
    }
}

impl FilesError {
    /// This, as what kept the item at `path` from being done.
    pub fn about(self, path: PathBuf) -> Failure {
        Failure {
            path,
            trouble: self.trouble(),
            why: self.to_string(),
        }
    }

    /// What the app tells the user.
    pub fn trouble(&self) -> Trouble {
        match self {
            Self::BadName(_) => Trouble::BadName,
            Self::Unread(_)
            | Self::NoFile
            | Self::BadPicture(_)
            | Self::Outside
            | Self::Changed => Trouble::Other,
            Self::Locked => Trouble::Locked,
            Self::IntoItself => Trouble::IntoItself,
            Self::Canceled => Trouble::Canceled,
            // Nothing on it can be deleted without a trash either.
            Self::NoTrash(why) if why.kind() == ErrorKind::ReadOnlyFilesystem => {
                Trouble::NotAllowed
            }
            Self::NoTrash(_) => Trouble::NoTrash,
            Self::InUse => Trouble::InUse,
            Self::NotTrashed => Trouble::Missing,
            Self::Io(why) if drive_failed(why) => Trouble::NoAnswer,
            Self::Io(why) => match why.kind() {
                ErrorKind::AlreadyExists | ErrorKind::DirectoryNotEmpty => Trouble::Taken,
                ErrorKind::NotFound => Trouble::Missing,
                ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem => Trouble::NotAllowed,
                ErrorKind::StorageFull | ErrorKind::QuotaExceeded => Trouble::NoRoom,
                ErrorKind::FileTooLarge => Trouble::TooBig,
                ErrorKind::InvalidData => Trouble::Damaged,
                ErrorKind::InvalidFilename => Trouble::BadName,
                _ => Trouble::Other,
            },
        }
    }
}

/// Whether a drive failed, or went away.
fn drive_failed(why: &std::io::Error) -> bool {
    matches!(
        Errno::from_io_error(why),
        Some(
            Errno::IO
                | Errno::NODEV
                | Errno::NXIO
                | Errno::NOTCONN
                | Errno::STALE
                | Errno::TIMEDOUT
                | Errno::HOSTDOWN
                | Errno::HOSTUNREACH
                | Errno::NETUNREACH
                | Errno::CONNRESET
                | Errno::CONNABORTED
        )
    )
}

#[cfg(test)]
mod tests {
    use std::io::Error;

    use super::*;

    #[test]
    fn the_app_hears_what_the_user_can_act_on() {
        let told = |errno: Errno| {
            FilesError::from(Error::from_raw_os_error(errno.raw_os_error())).trouble()
        };
        assert_eq!(told(Errno::EXIST), Trouble::Taken);
        assert_eq!(told(Errno::NOTEMPTY), Trouble::Taken);
        assert_eq!(told(Errno::NOENT), Trouble::Missing);
        assert_eq!(told(Errno::ACCESS), Trouble::NotAllowed);
        assert_eq!(told(Errno::PERM), Trouble::NotAllowed);
        assert_eq!(told(Errno::ROFS), Trouble::NotAllowed);
        assert_eq!(told(Errno::NAMETOOLONG), Trouble::BadName);
        assert_eq!(told(Errno::NOSPC), Trouble::NoRoom);
        assert_eq!(told(Errno::DQUOT), Trouble::NoRoom);
        assert_eq!(told(Errno::FBIG), Trouble::TooBig);
        assert_eq!(told(Errno::NOTCONN), Trouble::NoAnswer);
        assert_eq!(told(Errno::BUSY), Trouble::Other);
        assert_eq!(told(Errno::IO), Trouble::NoAnswer);
        assert_eq!(
            FilesError::NoTrash(Error::from_raw_os_error(
                rustix::io::Errno::ROFS.raw_os_error()
            ))
            .trouble(),
            Trouble::NotAllowed
        );
        assert_eq!(FilesError::BadName("..".into()).trouble(), Trouble::BadName);
        assert_eq!(FilesError::Unread("no".into()).trouble(), Trouble::Other);
    }
}
