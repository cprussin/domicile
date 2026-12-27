//! Which EGL vendor the desktop draws with on a laptop with two graphics cards.
//!
//! With an NVIDIA card beside an Intel or AMD one, `libglvnd` asks NVIDIA's
//! EGL first: `10_nvidia.json` sorts ahead of `50_mesa.json`. When the monitors
//! are on the other card, NVIDIA's EGL can't import its buffers, so the engine
//! drew on the CPU and the compositor had no renderer. The launcher then names
//! Mesa's vendor to both:
//! [`crate::spawn::draw_with_the_vendor`] and
//! [`crate::spawn::draw_alone_with_the_vendor`].
//!
//! It is decided once, as the desktop starts. A monitor plugged into the NVIDIA
//! card's port later doesn't change it.

use std::io;
use std::path::{Path, PathBuf};

/// `libglvnd`'s variable that names the vendors' manifests. The user's own
/// value decides.
pub const VARIABLE: &str = "__EGL_VENDOR_LIBRARY_FILENAMES";

/// `libglvnd`'s variable that names the directories it finds manifests in.
pub const DIRS_VARIABLE: &str = "__EGL_VENDOR_LIBRARY_DIRS";

/// The Vulkan loader's variable that names the ICD manifests it loads. The
/// user's own value decides.
pub const VK_DRIVER_FILES: &str = "VK_DRIVER_FILES";

/// The Vulkan loader's legacy alias for [`VK_DRIVER_FILES`]. The user's own
/// value decides.
pub const VK_ICD_FILENAMES: &str = "VK_ICD_FILENAMES";

/// Where `libglvnd` finds manifests otherwise: NixOS's directory, which its
/// build of `libglvnd` reads first, then every distribution's.
const VENDOR_DIRS: &str =
    "/run/opengl-driver/share/glvnd/egl_vendor.d:/etc/glvnd/egl_vendor.d:/usr/share/glvnd/egl_vendor.d";

/// Where the Vulkan loader finds ICD manifests otherwise: NixOS's directory
/// first, then standard system directories.
const VULKAN_ICD_DIRS: &str =
    "/run/opengl-driver/share/vulkan/icd.d:/etc/vulkan/icd.d:/usr/share/vulkan/icd.d";

/// NVIDIA's own driver, as `device/driver` names it. Mesa has none for it.
const NVIDIA: &str = "nvidia";

/// The drivers of the cards a laptop pairs with an NVIDIA one, which Mesa
/// draws on. A card that only shows a picture, such as DisplayLink's `evdi` or
/// `vkms`, is none of them: there the NVIDIA card may be the one to draw.
const MESA: [&str; 4] = ["amdgpu", "i915", "radeon", "xe"];

/// The manifest of Mesa's EGL vendor, when the desktop has to name it: there is
/// an NVIDIA card, the monitors are on cards Mesa draws on and none is on the
/// NVIDIA one, and `libglvnd` would ask NVIDIA's vendor first.
///
/// `named` and `dirs` are [`VARIABLE`]'s and [`DIRS_VARIABLE`]'s values, where
/// empty counts as unset. `sys_class_drm` is `/sys/class/drm`.
pub fn picked(
    named: Option<&str>,
    dirs: Option<&str>,
    sys_class_drm: &Path,
) -> io::Result<Option<PathBuf>> {
    if named.is_some_and(|value| !value.is_empty()) {
        return Ok(None);
    }
    let cards = cards(sys_class_drm)?;
    Ok(match uses_mesa_beside_nvidia(&cards) {
        true => mesa_behind_nvidia(dirs.filter(|dirs| !dirs.is_empty()).unwrap_or(VENDOR_DIRS)),
        false => None,
    })
}

/// The non-NVIDIA Vulkan ICD manifests, colon-separated, for the engine on a
/// hybrid laptop whose monitors are on a Mesa card.
///
/// Even when `__EGL_VENDOR_LIBRARY_FILENAMES` points the engine at Mesa,
/// Chromium's `CollectDawnInfo()` enumerates every Vulkan ICD. Probing
/// `nvidia_icd.json` fails with `VK_ERROR_INCOMPATIBLE_DRIVER` and wipes the
/// calling thread's native `libEGL.so.1` current display and context behind
/// ANGLE's back, causing the next `eglCreateSyncKHR` to fail with
/// `EGL_BAD_MATCH` and crash the GPU process.
///
/// `named` and `legacy_named` are [`VK_DRIVER_FILES`]'s and
/// [`VK_ICD_FILENAMES`]'s values, where empty counts as unset.
pub fn picked_vulkan_drivers(
    named: Option<&str>,
    legacy_named: Option<&str>,
    dirs: Option<&str>,
    sys_class_drm: &Path,
) -> io::Result<Option<String>> {
    if named.is_some_and(|value| !value.is_empty())
        || legacy_named.is_some_and(|value| !value.is_empty())
    {
        return Ok(None);
    }
    let cards = cards(sys_class_drm)?;
    Ok(match uses_mesa_beside_nvidia(&cards) {
        true => vulkan_drivers_without_nvidia(
            dirs.filter(|dirs| !dirs.is_empty())
                .unwrap_or(VULKAN_ICD_DIRS),
        ),
        false => None,
    })
}

fn uses_mesa_beside_nvidia(cards: &[Card]) -> bool {
    let shown_on = shown_on(cards);
    let on_mesas = shown_on.iter().any(|card| MESA.contains(&&*card.driver));
    let on_nvidias = shown_on.iter().any(|card| card.driver == NVIDIA);
    cards.iter().any(|card| card.driver == NVIDIA) && on_mesas && !on_nvidias
}

fn vulkan_drivers_without_nvidia(dirs: &str) -> Option<String> {
    let manifests: Vec<_> = dirs.split(':').map(Path::new).flat_map(manifests).collect();
    let is_nvidia = |manifest: &Path| {
        manifest
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_lowercase()
            .contains("nvidia")
    };
    if !manifests.iter().any(|m| is_nvidia(m)) {
        return None;
    }
    let kept: Vec<String> = manifests
        .into_iter()
        .filter(|m| !is_nvidia(m))
        .map(|m| m.to_string_lossy().into_owned())
        .collect();
    (!kept.is_empty()).then(|| kept.join(":"))
}

struct Card {
    driver: String,
    /// Whether a monitor is connected to it.
    connected: bool,
    /// Whether the firmware drew on it.
    boot: bool,
}

/// The cards the desktop shows on: those with a monitor, or the one the machine
/// booted on when none is connected yet.
fn shown_on(cards: &[Card]) -> Vec<&Card> {
    let connected: Vec<_> = cards.iter().filter(|card| card.connected).collect();
    match connected.is_empty() {
        true => cards.iter().filter(|card| card.boot).collect(),
        false => connected,
    }
}

/// Every card with a driver. A card or connector that goes while they are read
/// counts as not there.
fn cards(sys_class_drm: &Path) -> io::Result<Vec<Card>> {
    let entries = match std::fs::read_dir(sys_class_drm) {
        // A kernel with no DRM drivers has no cards.
        Err(why) if why.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        entries => entries?,
    };
    let names = entries
        .map(|entry| Ok(entry?.file_name().to_string_lossy().into_owned()))
        .collect::<io::Result<Vec<_>>>()?;
    let says = |file: PathBuf, value: &str| {
        std::fs::read_to_string(file).is_ok_and(|said| said.trim() == value)
    };
    Ok(names
        .iter()
        .filter(|name| is_a_card(name))
        .filter_map(|name| {
            let device = sys_class_drm.join(name).join("device");
            let driver = std::fs::read_link(device.join("driver")).ok()?;
            Some(Card {
                driver: driver.file_name()?.to_string_lossy().into_owned(),
                connected: names
                    .iter()
                    .filter(|connector| connector.starts_with(&format!("{name}-")))
                    .any(|connector| {
                        says(sys_class_drm.join(connector).join("status"), "connected")
                    }),
                boot: says(device.join("boot_vga"), "1"),
            })
        })
        .collect())
}

/// Whether `name` is a card's (`card0`), not a connector's (`card0-eDP-1`) or a
/// render node's.
fn is_a_card(name: &str) -> bool {
    name.strip_prefix("card")
        .is_some_and(|number| !number.is_empty() && number.bytes().all(|b| b.is_ascii_digit()))
}

/// Mesa's manifest in `dirs`, colon-separated, if NVIDIA's comes before it.
fn mesa_behind_nvidia(dirs: &str) -> Option<PathBuf> {
    let manifests: Vec<_> = dirs.split(':').map(Path::new).flat_map(manifests).collect();
    let of = |vendor: &str| {
        manifests.iter().position(|manifest| {
            let name = manifest.file_name().unwrap_or_default();
            name.to_string_lossy().to_lowercase().contains(vendor)
        })
    };
    let (nvidia, mesa) = (of("nvidia")?, of("mesa")?);
    (nvidia < mesa).then(|| manifests[mesa].clone())
}

/// The manifests in `dir` in the order `libglvnd` asks them, by name. As it
/// does, takes a directory it can't list as having none: most systems lack one
/// of [`VENDOR_DIRS`].
fn manifests(dir: &Path) -> Vec<PathBuf> {
    let mut manifests: Vec<_> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension()
                .is_some_and(|extension| extension == "json")
        })
        .collect();
    manifests.sort();
    manifests
}
