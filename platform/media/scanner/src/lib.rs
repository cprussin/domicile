//! The scanner service the Scanner app spawns, `domicile-scanner`: finds
//! scanners, reads and sets every option their drivers report, and scans
//! pages to PNG files, through SANE.
//!
//! The app and the service exchange [`domicile_control::framed_json`]
//! messages over the service's stdin and stdout, as with
//! `domicile-app-host`. [`wire`] is what they say, and [`service`] answers
//! it from [`sane`], from [`picture`] for the pages it has scanned, from [`card`]
//! for a scanned color card, and from [`saving`] for the files made of pages.

pub mod adding;
pub mod card;
pub mod folder;
mod icc;
mod matrix;
pub mod picture;
pub mod raster;
pub mod sane;
pub mod saving;
pub mod service;
mod srgb;
pub mod wire;
