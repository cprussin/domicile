//! SANE, the scanner drivers' C library, as safe Rust. All of this crate's
//! `unsafe` is in here and [`abi`].
//!
//! libsane is one per process and not thread-safe, so [`Sane`] and the
//! [`Scanner`]s it opens stay on the thread that loaded it.

mod abi;
mod cancel;
mod options;

use std::ffi::{c_char, c_int, CStr, CString};
use std::ptr;
use std::rc::Rc;

use thiserror::Error;

use crate::raster::Samples;
use crate::wire::{Device, ScannerOption, Trouble, Value};
use abi::{Functions, Handle, Status};

#[derive(Debug, Error)]
pub enum SaneError {
    #[error("SANE is not installed: {0}")]
    Missing(#[from] libloading::Error),
    #[error("SANE could not {doing}: {said}")]
    Refused {
        doing: &'static str,
        status: Status,
        said: String,
    },
    #[error("the scanner has no option {0}")]
    NoOption(u32),
    #[error("{name} does not take {value:?}")]
    Unfit { name: String, value: Value },
    #[error("SANE gave a frame it does not define: {0:?}")]
    Frame(abi::Parameters),
}

impl SaneError {
    /// The user's word for it.
    pub fn trouble(&self) -> Trouble {
        match self {
            Self::Missing(_) => Trouble::NoSane,
            Self::Refused { status, .. } => match *status {
                abi::BUSY => Trouble::Busy,
                abi::JAMMED => Trouble::Jammed,
                abi::COVER_OPEN => Trouble::CoverOpen,
                abi::ACCESS_DENIED => Trouble::AccessDenied,
                abi::IO_ERROR => Trouble::Unreachable,
                abi::INVALID | abi::UNSUPPORTED => Trouble::Unsupported,
                _ => Trouble::Other,
            },
            Self::NoOption(_) | Self::Unfit { .. } => Trouble::Unsupported,
            Self::Frame(_) => Trouble::Other,
        }
    }
}

/// libsane, initialized until dropped.
pub struct Sane {
    functions: Functions,
}

/// The shape of the frame a scan is sending.
#[derive(Clone, Copy, Debug)]
pub struct Shape {
    pub samples: Samples,
    pub width: usize,
    pub depth: usize,
    pub bytes_per_row: usize,
    /// Unset when the scanner does not know the page's length.
    pub height: Option<usize>,
    /// Whether the page has no more frames after this one.
    pub last: bool,
}

/// What starting a frame came to.
pub enum Started {
    Frame(Shape),
    /// The feeder has no more pages.
    FeederEmpty,
}

impl Sane {
    pub fn load() -> Result<Rc<Self>, SaneError> {
        let sane = Self {
            functions: Functions::load()?,
        };
        // SAFETY: both arguments may be null: no version is asked for, and a
        // scanner that wants a password is refused.
        let status = unsafe { (sane.functions.init)(ptr::null_mut(), ptr::null()) };
        sane.checked("start", status)?;
        Ok(Rc::new(sane))
    }

    /// The scanners SANE finds, on this computer and the network.
    pub fn devices(&self) -> Result<Vec<Device>, SaneError> {
        let mut list = ptr::null();
        // SAFETY: `list` outlives the call. Zero asks for network scanners too.
        let status = unsafe { (self.functions.get_devices)(&mut list, 0) };
        self.checked("look for scanners", status)?;
        // SAFETY: on success `list` is a null-terminated list of devices that
        // lasts until the next `sane_get_devices`.
        Ok(unsafe { until_null(list) }
            .map(|device| {
                // SAFETY: as above, and a device's four strings are C strings.
                unsafe {
                    let device = &*device;
                    Device {
                        name: text(device.name),
                        vendor: text(device.vendor),
                        model: text(device.model),
                        kind: text(device.kind),
                    }
                }
            })
            .collect())
    }

    /// Opens the scanner named `name`.
    pub fn open(self: &Rc<Self>, name: &CStr) -> Result<Scanner, SaneError> {
        let mut handle: Handle = ptr::null_mut();
        // SAFETY: `name` is a C string and `handle` outlives the call.
        let status = unsafe { (self.functions.open)(name.as_ptr(), &mut handle) };
        self.checked("open the scanner", status)?;
        Ok(Scanner {
            sane: Rc::clone(self),
            handle,
        })
    }

    fn checked(&self, doing: &'static str, status: Status) -> Result<(), SaneError> {
        if status == abi::GOOD {
            Ok(())
        } else {
            Err(SaneError::Refused {
                doing,
                status,
                // SAFETY: `sane_strstatus` gives a static C string for any
                // status.
                said: unsafe { text((self.functions.strstatus)(status)) },
            })
        }
    }
}

impl Drop for Sane {
    fn drop(&mut self) {
        // SAFETY: every `Scanner` holds this, so none is still open.
        unsafe { (self.functions.exit)() }
    }
}

/// An open scanner, closed when dropped.
pub struct Scanner {
    sane: Rc<Sane>,
    handle: Handle,
}

impl Scanner {
    /// Every option, in the driver's order.
    pub fn options(&self) -> Vec<ScannerOption> {
        let mut group = None;
        // Option 0 is how many there are.
        (1..)
            .map_while(|number| self.descriptor(number).map(|option| (number, option)))
            .filter_map(|(number, option)| match options::described(option) {
                options::Entry::Group(title) => {
                    group = Some(title);
                    None
                }
                options::Entry::Option(described) => {
                    let value =
                        if described.active && option.capabilities & abi::CAP_SOFT_DETECT != 0 {
                            self.value(number, option)
                        } else {
                            None
                        };
                    Some(ScannerOption {
                        option: number,
                        group: group.clone(),
                        value,
                        ..described
                    })
                }
            })
            .collect()
    }

    /// Sets one option. The driver may round the value and change others.
    pub fn set(&self, number: u32, value: &Value) -> Result<(), SaneError> {
        let option = self.descriptor(number).ok_or(SaneError::NoOption(number))?;
        let mut words = options::encoded(option, value).ok_or_else(|| SaneError::Unfit {
            // SAFETY: a descriptor's name is null or a C string.
            name: unsafe { text(option.name) },
            value: value.clone(),
        })?;
        self.control("set an option", number, abi::ACTION_SET_VALUE, &mut words)
    }

    /// Lets the driver choose one option's value.
    pub fn set_automatic(&self, number: u32) -> Result<(), SaneError> {
        self.descriptor(number).ok_or(SaneError::NoOption(number))?;
        self.control("set an option", number, abi::ACTION_SET_AUTO, &mut [])
    }

    /// Presses a button. A button has no value.
    pub fn press(&self, number: u32) -> Result<(), SaneError> {
        let option = self.descriptor(number).ok_or(SaneError::NoOption(number))?;
        if option.kind == abi::TYPE_BUTTON {
            self.control("press a button", number, abi::ACTION_SET_VALUE, &mut [0])
        } else {
            Err(SaneError::NoOption(number))
        }
    }

    /// Starts the next frame: a page's first, or its next.
    pub fn start(&self) -> Result<Started, SaneError> {
        // SAFETY: the handle is open.
        let status = unsafe { (self.sane.functions.start)(self.handle) };
        if status == abi::NO_DOCUMENTS {
            Ok(Started::FeederEmpty)
        } else {
            self.sane.checked("start the scan", status)?;
            let mut parameters = abi::Parameters::default();
            // SAFETY: the handle is open and `parameters` outlives the call.
            let status =
                unsafe { (self.sane.functions.get_parameters)(self.handle, &mut parameters) };
            self.sane.checked("read the page's size", status)?;
            shape(parameters).map(Started::Frame)
        }
    }

    /// Reads the frame's next bytes into the front of `chunk` and says how
    /// many, or `None` once the frame has ended.
    pub fn read(&self, chunk: &mut [u8]) -> Result<Option<usize>, SaneError> {
        let mut got: c_int = 0;
        // SAFETY: the handle is open, and `chunk` holds as many bytes as it
        // says.
        let status = unsafe {
            (self.sane.functions.read)(
                self.handle,
                chunk.as_mut_ptr(),
                c_int::try_from(chunk.len()).unwrap_or(c_int::MAX),
                &mut got,
            )
        };
        if status == abi::END_OF_FILE {
            Ok(None)
        } else {
            self.sane.checked("read the page", status)?;
            Ok(Some(usize::try_from(got).unwrap_or(0).min(chunk.len())))
        }
    }

    /// Ends the scan or the run of them, so options can be set again. Does
    /// nothing when none is running.
    pub fn finish(&self) {
        // SAFETY: the handle is open.
        unsafe { (self.sane.functions.cancel)(self.handle) }
    }

    /// The option `number`'s descriptor, or `None` past the last. It is good
    /// until the next option is set.
    fn descriptor(&self, number: u32) -> Option<&abi::OptionDescriptor> {
        let number = c_int::try_from(number).ok().filter(|number| *number > 0)?;
        // SAFETY: the handle is open. The descriptor is null or lasts while it
        // is, and only `control` changes it.
        unsafe { (self.sane.functions.get_option_descriptor)(self.handle, number).as_ref() }
    }

    fn value(&self, number: u32, option: &abi::OptionDescriptor) -> Option<Value> {
        let mut words = options::room(option)?;
        self.control("read an option", number, abi::ACTION_GET_VALUE, &mut words)
            .ok()?;
        options::decoded(option, &words)
    }

    /// `words` must hold as many bytes as the option's descriptor says,
    /// unless the action takes no value.
    fn control(
        &self,
        doing: &'static str,
        number: u32,
        action: u32,
        words: &mut [abi::Word],
    ) -> Result<(), SaneError> {
        let value = if words.is_empty() {
            ptr::null_mut()
        } else {
            words.as_mut_ptr().cast()
        };
        // SAFETY: the handle is open, `descriptor` found the option, and
        // `options::room` and `options::encoded` size `words` by it. The
        // last argument may be null: every option is read again after a set.
        let status = unsafe {
            (self.sane.functions.control_option)(
                self.handle,
                c_int::try_from(number).expect("`descriptor` found it"),
                action,
                value,
                ptr::null_mut(),
            )
        };
        self.sane.checked(doing, status)
    }
}

impl Drop for Scanner {
    fn drop(&mut self) {
        // SAFETY: the handle is open, and nothing uses it after this.
        unsafe { (self.sane.functions.close)(self.handle) }
    }
}

/// `name` as SANE takes it. A name with a null byte is no scanner's.
pub fn device_name(name: &str) -> Result<CString, std::ffi::NulError> {
    CString::new(name)
}

fn shape(parameters: abi::Parameters) -> Result<Shape, SaneError> {
    let samples = match parameters.format {
        abi::FRAME_GRAY => Ok(Samples::Gray),
        abi::FRAME_RGB => Ok(Samples::Rgb),
        abi::FRAME_RED => Ok(Samples::Red),
        abi::FRAME_GREEN => Ok(Samples::Green),
        abi::FRAME_BLUE => Ok(Samples::Blue),
        _ => Err(SaneError::Frame(parameters)),
    }?;
    let count = |number: c_int| {
        usize::try_from(number)
            .ok()
            .filter(|number| *number > 0)
            .ok_or(SaneError::Frame(parameters))
    };
    Ok(Shape {
        samples,
        width: count(parameters.pixels_per_line)?,
        depth: count(parameters.depth)?,
        bytes_per_row: count(parameters.bytes_per_line)?,
        height: count(parameters.lines).ok(),
        last: parameters.last_frame != 0,
    })
}

/// The pointers before the null one that ends `list`.
///
/// # Safety
///
/// `list` is null or a null-terminated list that outlives the iterator.
unsafe fn until_null<T>(list: *const *const T) -> impl Iterator<Item = *const T> {
    (0..)
        .map_while(move |index| {
            if list.is_null() {
                None
            } else {
                // SAFETY: every index before this one held no null, so this
                // one is in the list.
                Some(unsafe { *list.add(index) })
            }
        })
        .take_while(|entry| !entry.is_null())
}

/// A C string from SANE, which is Latin-1 or UTF-8 by the driver.
///
/// # Safety
///
/// `string` is null or a C string.
unsafe fn text(string: *const c_char) -> String {
    if string.is_null() {
        String::new()
    } else {
        // SAFETY: the caller's promise.
        let bytes = unsafe { CStr::from_ptr(string) }.to_bytes();
        decoded_text(bytes)
    }
}

fn decoded_text(bytes: &[u8]) -> String {
    std::str::from_utf8(bytes).map_or_else(
        |_| bytes.iter().map(|byte| char::from(*byte)).collect(),
        str::to_string,
    )
}
