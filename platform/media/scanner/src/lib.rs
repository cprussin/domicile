//! The scanner service the Scanner app spawns, `domicile-scanner`: finds
//! scanners, reads and sets every option their drivers report, and scans
//! pages to PNG files, through SANE.
//!
//! The app and the service exchange [`domicile_control::framed_json`]
//! messages over the service's stdin and stdout, as with
//! `domicile-app-host`. [`wire`] is what they say, and [`service`] answers
//! it from [`sane`].

pub mod folder;
pub mod raster;
pub mod sane;
pub mod service;
pub mod wire;
