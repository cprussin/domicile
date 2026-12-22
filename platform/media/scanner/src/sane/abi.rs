//! SANE's C ABI, from `sane/sane.h`.
//!
//! The library is loaded at run time, so building needs no SANE. The ABI has
//! been version 1 since 1997.

use std::ffi::{c_char, c_int, c_uint, c_void};

use libloading::{Library, Symbol};

pub type Status = c_uint;
pub type Handle = *mut c_void;
/// `SANE_Word`: an integer, a 16.16 fixed-point number or a boolean.
pub type Word = c_int;

pub const GOOD: Status = 0;
pub const BUSY: Status = 3;
pub const INVALID: Status = 4;
pub const END_OF_FILE: Status = 5;
pub const JAMMED: Status = 6;
pub const NO_DOCUMENTS: Status = 7;
pub const COVER_OPEN: Status = 8;
pub const IO_ERROR: Status = 9;
pub const ACCESS_DENIED: Status = 11;
pub const UNSUPPORTED: Status = 1;

pub const TYPE_BOOL: c_uint = 0;
pub const TYPE_INT: c_uint = 1;
pub const TYPE_FIXED: c_uint = 2;
pub const TYPE_STRING: c_uint = 3;
pub const TYPE_BUTTON: c_uint = 4;
pub const TYPE_GROUP: c_uint = 5;

pub const CAP_SOFT_SELECT: c_int = 1;
pub const CAP_SOFT_DETECT: c_int = 1 << 2;
pub const CAP_AUTOMATIC: c_int = 1 << 4;
pub const CAP_INACTIVE: c_int = 1 << 5;
pub const CAP_ADVANCED: c_int = 1 << 6;

pub const CONSTRAINT_RANGE: c_uint = 1;
pub const CONSTRAINT_WORD_LIST: c_uint = 2;
pub const CONSTRAINT_STRING_LIST: c_uint = 3;

pub const ACTION_GET_VALUE: c_uint = 0;
pub const ACTION_SET_VALUE: c_uint = 1;
pub const ACTION_SET_AUTO: c_uint = 2;

pub const FRAME_GRAY: c_uint = 0;
pub const FRAME_RGB: c_uint = 1;
pub const FRAME_RED: c_uint = 2;
pub const FRAME_GREEN: c_uint = 3;
pub const FRAME_BLUE: c_uint = 4;

#[repr(C)]
pub struct DeviceEntry {
    pub name: *const c_char,
    pub vendor: *const c_char,
    pub model: *const c_char,
    pub kind: *const c_char,
}

#[repr(C)]
pub struct Range {
    pub min: Word,
    pub max: Word,
    pub quant: Word,
}

#[repr(C)]
pub union Constraint {
    /// Ends with a null pointer.
    pub string_list: *const *const c_char,
    /// The first word is the list's length.
    pub word_list: *const Word,
    pub range: *const Range,
}

#[repr(C)]
pub struct OptionDescriptor {
    pub name: *const c_char,
    pub title: *const c_char,
    pub description: *const c_char,
    pub kind: c_uint,
    pub unit: c_uint,
    /// The value's length in bytes.
    pub size: c_int,
    pub capabilities: c_int,
    pub constraint_kind: c_uint,
    pub constraint: Constraint,
}

/// A frame's shape. `lines` is -1 when the scanner does not know.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct Parameters {
    pub format: c_uint,
    pub last_frame: c_int,
    pub bytes_per_line: c_int,
    pub pixels_per_line: c_int,
    pub lines: c_int,
    pub depth: c_int,
}

/// libsane's functions. Holds the library open for as long as they may be
/// called.
pub struct Functions {
    pub init: unsafe extern "C" fn(*mut c_int, *const c_void) -> Status,
    pub exit: unsafe extern "C" fn(),
    pub get_devices: unsafe extern "C" fn(*mut *const *const DeviceEntry, c_int) -> Status,
    pub open: unsafe extern "C" fn(*const c_char, *mut Handle) -> Status,
    pub close: unsafe extern "C" fn(Handle),
    pub get_option_descriptor: unsafe extern "C" fn(Handle, c_int) -> *const OptionDescriptor,
    pub control_option:
        unsafe extern "C" fn(Handle, c_int, c_uint, *mut c_void, *mut c_int) -> Status,
    pub get_parameters: unsafe extern "C" fn(Handle, *mut Parameters) -> Status,
    pub start: unsafe extern "C" fn(Handle) -> Status,
    pub read: unsafe extern "C" fn(Handle, *mut u8, c_int, *mut c_int) -> Status,
    pub cancel: unsafe extern "C" fn(Handle),
    pub strstatus: unsafe extern "C" fn(Status) -> *const c_char,
    _library: Library,
}

impl Functions {
    /// Loads libsane.
    pub fn load() -> Result<Self, libloading::Error> {
        // SAFETY: libsane's initializers have no preconditions, and each
        // symbol is given the type `sane.h` declares for it.
        unsafe {
            let library = Library::new("libsane.so.1")?;
            Ok(Self {
                init: *symbol(&library, "sane_init")?,
                exit: *symbol(&library, "sane_exit")?,
                get_devices: *symbol(&library, "sane_get_devices")?,
                open: *symbol(&library, "sane_open")?,
                close: *symbol(&library, "sane_close")?,
                get_option_descriptor: *symbol(&library, "sane_get_option_descriptor")?,
                control_option: *symbol(&library, "sane_control_option")?,
                get_parameters: *symbol(&library, "sane_get_parameters")?,
                start: *symbol(&library, "sane_start")?,
                read: *symbol(&library, "sane_read")?,
                cancel: *symbol(&library, "sane_cancel")?,
                strstatus: *symbol(&library, "sane_strstatus")?,
                _library: library,
            })
        }
    }
}

/// # Safety
///
/// `T` is the type of the symbol `name`.
unsafe fn symbol<'a, T>(
    library: &'a Library,
    name: &str,
) -> Result<Symbol<'a, T>, libloading::Error> {
    // SAFETY: the caller's promise.
    unsafe { library.get(name.as_bytes()) }
}
