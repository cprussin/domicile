//! Why the service did not do as asked.

use std::io::ErrorKind;

use thiserror::Error;

use crate::wire::Trouble;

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
    #[error("it is not in the trash, or the trash does not say where it was")]
    NotTrashed,
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

impl FilesError {
    /// What the app tells the user.
    pub fn trouble(&self) -> Trouble {
        match self {
            Self::BadName(_) => Trouble::BadName,
            Self::Unread(_) => Trouble::Other,
            Self::NoTrash(_) => Trouble::NoTrash,
            Self::InUse => Trouble::InUse,
            Self::NotTrashed => Trouble::Missing,
            Self::Io(why) => match why.kind() {
                ErrorKind::AlreadyExists | ErrorKind::DirectoryNotEmpty => Trouble::Taken,
                ErrorKind::NotFound => Trouble::Missing,
                ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem => Trouble::NotAllowed,
                ErrorKind::InvalidFilename => Trouble::BadName,
                _ => Trouble::Other,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::Error;

    use super::*;

    #[test]
    fn the_app_hears_what_the_user_can_act_on() {
        let told = |errno: rustix::io::Errno| {
            FilesError::from(Error::from_raw_os_error(errno.raw_os_error())).trouble()
        };
        assert_eq!(told(rustix::io::Errno::EXIST), Trouble::Taken);
        assert_eq!(told(rustix::io::Errno::NOTEMPTY), Trouble::Taken);
        assert_eq!(told(rustix::io::Errno::NOENT), Trouble::Missing);
        assert_eq!(told(rustix::io::Errno::ACCESS), Trouble::NotAllowed);
        assert_eq!(told(rustix::io::Errno::PERM), Trouble::NotAllowed);
        assert_eq!(told(rustix::io::Errno::ROFS), Trouble::NotAllowed);
        assert_eq!(told(rustix::io::Errno::NAMETOOLONG), Trouble::BadName);
        assert_eq!(told(rustix::io::Errno::IO), Trouble::Other);
        assert_eq!(FilesError::BadName("..".into()).trouble(), Trouble::BadName);
        assert_eq!(FilesError::Unread("no".into()).trouble(), Trouble::Other);
    }
}
