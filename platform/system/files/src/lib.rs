//! The files service the Files app spawns, `domicile-files`: it lists, searches
//! and changes folders, and keeps the trash and thumbnails. It speaks [`wire`]'s
//! messages, framed as `domicile_control::framed_json`, over stdin and
//! stdout.

pub mod archive;
pub mod copying;
pub mod free_name;
pub mod listing;
pub mod md5;
pub mod mounts;
pub mod office;
pub mod partial;
pub mod patience;
pub mod pdf;
pub mod removing;
pub mod rename;
pub mod saving;
pub mod search;
pub mod service;
#[cfg(test)]
mod test_folder;
pub mod thumbnails;
pub mod transfer;
pub mod trash;
pub mod trouble;
pub mod wire;
