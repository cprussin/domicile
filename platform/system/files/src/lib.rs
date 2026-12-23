//! The files service the Files app spawns, `domicile-files`: it lists folders
//! and changes what is in them, never replacing a file. It speaks [`wire`]'s
//! messages, framed as `domicile_control::framed_json`, over stdin and
//! stdout.

pub mod copying;
pub mod free_name;
pub mod listing;
pub mod mounts;
pub mod removing;
pub mod rename;
pub mod service;
pub mod transfer;
pub mod trash;
pub mod trouble;
pub mod wire;
