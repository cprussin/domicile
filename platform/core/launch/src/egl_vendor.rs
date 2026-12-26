//! Picks Mesa's EGL vendor on hybrid laptops running directly on a tty.
//!
//! When an NVIDIA card sits beside an Intel or AMD display GPU, `libglvnd`
//! sorts `10_nvidia.json` ahead of `50_mesa.json`. Chromium's surfaceless EGL
//! display then opens NVIDIA while scanout buffers come from the display GPU,
//! failing `eglCreateImage` and dropping the engine onto software rendering.

use std::fs;
use std::path::{Path, PathBuf};

/// The `libglvnd` environment variable naming explicit EGL vendor manifests.
pub const VARIABLE: &str = "__EGL_VENDOR_LIBRARY_FILENAMES";

/// The `libglvnd` environment variable overriding vendor manifest directories.
pub const DIRS_VARIABLE: &str = "__EGL_VENDOR_LIBRARY_DIRS";

/// Default directories `libglvnd` searches for EGL vendor manifests.
const DEFAULT_VENDOR_DIRS: [&str; 3] = [
    "/run/opengl-driver/share/glvnd/egl_vendor.d",
    "/etc/glvnd/egl_vendor.d",
    "/usr/share/glvnd/egl_vendor.d",
];

/// Returns the directories `libglvnd` searches for EGL vendor manifests.
pub fn vendor_dirs(overridden: Option<&str>) -> Vec<PathBuf> {
    match overridden.filter(|value| !value.is_empty()) {
        Some(value) => value
            .split(':')
            .filter(|dir| !dir.is_empty())
            .map(PathBuf::from)
            .collect(),
        None => DEFAULT_VENDOR_DIRS.into_iter().map(PathBuf::from).collect(),
    }
}

/// Returns Mesa's EGL vendor manifest for a hybrid DRM session, or `None`.
///
/// Only selects Mesa on direct DRM GPU sessions when an NVIDIA card is present,
/// every display card is non-NVIDIA, and `__EGL_VENDOR_LIBRARY_FILENAMES` is
/// unset.
pub fn mesa_vendor_for_hybrid_drm(
    platform: &str,
    on_the_cpu: bool,
    overridden: Option<&str>,
    sys_class_drm: &Path,
    vendor_dirs: &[PathBuf],
) -> Option<PathBuf> {
    if platform != "drm" || on_the_cpu || overridden.is_some_and(|value| !value.is_empty()) {
        return None;
    }

    let cards = drm_cards(sys_class_drm);
    if !cards.iter().any(|card| card.driver == "nvidia") {
        return None;
    }

    let mut display_cards: Vec<&Card> = cards
        .iter()
        .filter(|card| has_connected_connector(sys_class_drm, &card.name))
        .collect();
    if display_cards.is_empty() {
        display_cards = cards.iter().filter(|card| card.boot_vga).collect();
    }
    if display_cards.is_empty() || display_cards.iter().any(|card| card.driver == "nvidia") {
        return None;
    }

    mesa_manifest_shadowed_by_nvidia(vendor_dirs)
}

struct Card {
    name: String,
    driver: String,
    boot_vga: bool,
}

fn drm_cards(sys_class_drm: &Path) -> Vec<Card> {
    let Ok(entries) = fs::read_dir(sys_class_drm) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            if !is_card_name(&name) {
                return None;
            }
            let device = entry.path().join("device");
            let driver = fs::read_link(device.join("driver"))
                .ok()?
                .file_name()?
                .to_string_lossy()
                .into_owned();
            let boot_vga = fs::read_to_string(device.join("boot_vga"))
                .ok()
                .is_some_and(|value| value.trim() == "1");
            Some(Card {
                name,
                driver,
                boot_vga,
            })
        })
        .collect()
}

fn is_card_name(name: &str) -> bool {
    name.strip_prefix("card")
        .is_some_and(|digits| !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()))
}

fn has_connected_connector(sys_class_drm: &Path, card_name: &str) -> bool {
    let prefix = format!("{card_name}-");
    let Ok(entries) = fs::read_dir(sys_class_drm) else {
        return false;
    };
    entries.flatten().any(|entry| {
        let name = entry.file_name().to_string_lossy().into_owned();
        name.starts_with(&prefix)
            && fs::read_to_string(entry.path().join("status"))
                .ok()
                .is_some_and(|status| status.trim() == "connected")
    })
}

fn mesa_manifest_shadowed_by_nvidia(vendor_dirs: &[PathBuf]) -> Option<PathBuf> {
    let mut manifests: Vec<(String, PathBuf)> = Vec::new();
    for dir in vendor_dirs {
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let file_name = entry.file_name().to_string_lossy().into_owned();
            if file_name.ends_with(".json") {
                manifests.push((file_name.to_ascii_lowercase(), entry.path()));
            }
        }
    }
    manifests.sort_by(|(a, _), (b, _)| a.cmp(b));

    let nvidia_pos = manifests
        .iter()
        .position(|(name, _)| name.contains("nvidia"));
    let (mesa_pos, (_, mesa_path)) = manifests
        .iter()
        .enumerate()
        .find(|(_, (name, _))| name.contains("mesa"))?;

    match nvidia_pos {
        Some(pos) if pos < mesa_pos => Some(mesa_path.clone()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::os::unix::fs::symlink;
    use std::path::Path;

    use super::{mesa_vendor_for_hybrid_drm, vendor_dirs};

    fn add_card(drm: &Path, name: &str, driver: &str, boot_vga: &str, connectors: &[(&str, &str)]) {
        let card = drm.join(name);
        let device = card.join("device");
        let driver_target = drm.join(format!("_drivers/{driver}"));
        fs::create_dir_all(&driver_target).unwrap();
        fs::create_dir_all(&device).unwrap();
        symlink(&driver_target, device.join("driver")).unwrap();
        fs::write(device.join("boot_vga"), format!("{boot_vga}\n")).unwrap();
        for (connector, status) in connectors {
            let conn = drm.join(format!("{name}-{connector}"));
            fs::create_dir_all(&conn).unwrap();
            fs::write(conn.join("status"), format!("{status}\n")).unwrap();
        }
    }

    fn write_vendors(dir: &Path, names: &[&str]) {
        fs::create_dir_all(dir).unwrap();
        for name in names {
            fs::write(dir.join(name), "{}\n").unwrap();
        }
    }

    #[test]
    fn picks_mesa_when_nvidia_sorts_first_and_display_is_on_intel() {
        let root = tempfile::tempdir().unwrap();
        let drm = root.path().join("drm");
        let vendors = root.path().join("egl_vendor.d");
        add_card(
            &drm,
            "card0",
            "nvidia",
            "0",
            &[("DP-1", "disconnected"), ("HDMI-A-1", "disconnected")],
        );
        add_card(&drm, "card1", "i915", "1", &[("eDP-1", "connected")]);
        write_vendors(&vendors, &["10_nvidia.json", "50_mesa.json"]);

        let picked =
            mesa_vendor_for_hybrid_drm("drm", false, None, &drm, std::slice::from_ref(&vendors));
        assert_eq!(picked, Some(vendors.join("50_mesa.json")));
    }

    #[test]
    fn leaves_vendor_unset_when_nvidia_drives_a_connected_display() {
        let root = tempfile::tempdir().unwrap();
        let drm = root.path().join("drm");
        let vendors = root.path().join("egl_vendor.d");
        add_card(&drm, "card0", "nvidia", "1", &[("eDP-2", "connected")]);
        add_card(&drm, "card1", "i915", "0", &[("eDP-1", "disconnected")]);
        write_vendors(&vendors, &["10_nvidia.json", "50_mesa.json"]);

        assert_eq!(
            mesa_vendor_for_hybrid_drm("drm", false, None, &drm, &[vendors]),
            None
        );
    }

    #[test]
    fn leaves_vendor_unset_for_single_gpu_systems() {
        let root = tempfile::tempdir().unwrap();
        let intel_drm = root.path().join("intel");
        let nvidia_drm = root.path().join("nvidia");
        let vendors = root.path().join("egl_vendor.d");
        add_card(&intel_drm, "card0", "i915", "1", &[("eDP-1", "connected")]);
        add_card(
            &nvidia_drm,
            "card0",
            "nvidia",
            "1",
            &[("DP-1", "connected")],
        );
        write_vendors(&vendors, &["10_nvidia.json", "50_mesa.json"]);

        assert_eq!(
            mesa_vendor_for_hybrid_drm(
                "drm",
                false,
                None,
                &intel_drm,
                std::slice::from_ref(&vendors)
            ),
            None
        );
        assert_eq!(
            mesa_vendor_for_hybrid_drm("drm", false, None, &nvidia_drm, &[vendors]),
            None
        );
    }

    #[test]
    fn leaves_vendor_unset_when_not_hybrid_drm_or_already_overridden() {
        let root = tempfile::tempdir().unwrap();
        let drm = root.path().join("drm");
        let vendors = root.path().join("egl_vendor.d");
        add_card(&drm, "card0", "nvidia", "0", &[("DP-1", "disconnected")]);
        add_card(&drm, "card1", "i915", "1", &[("eDP-1", "connected")]);
        write_vendors(&vendors, &["10_nvidia.json", "50_mesa.json"]);

        assert_eq!(
            mesa_vendor_for_hybrid_drm(
                "wayland",
                false,
                None,
                &drm,
                std::slice::from_ref(&vendors)
            ),
            None
        );
        assert_eq!(
            mesa_vendor_for_hybrid_drm("drm", true, None, &drm, std::slice::from_ref(&vendors)),
            None
        );
        assert_eq!(
            mesa_vendor_for_hybrid_drm("drm", false, Some("/custom/vendor.json"), &drm, &[vendors]),
            None
        );
    }

    #[test]
    fn falls_back_to_boot_vga_when_no_connector_reports_connected() {
        let root = tempfile::tempdir().unwrap();
        let drm = root.path().join("drm");
        let vendors = root.path().join("egl_vendor.d");
        add_card(&drm, "card0", "nvidia", "0", &[("DP-1", "disconnected")]);
        add_card(&drm, "card1", "i915", "1", &[("eDP-1", "disconnected")]);
        write_vendors(&vendors, &["10_nvidia.json", "50_mesa.json"]);

        let picked =
            mesa_vendor_for_hybrid_drm("drm", false, None, &drm, std::slice::from_ref(&vendors));
        assert_eq!(picked, Some(vendors.join("50_mesa.json")));
    }

    #[test]
    fn vendor_dirs_honors_colon_separated_override() {
        let dirs = vendor_dirs(Some("/first/dir::/second/dir"));
        assert_eq!(
            dirs,
            vec![Path::new("/first/dir"), Path::new("/second/dir")]
        );
        assert!(!vendor_dirs(None).is_empty());
        assert!(!vendor_dirs(Some("")).is_empty());
    }
}
