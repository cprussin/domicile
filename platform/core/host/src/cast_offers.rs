//! What Domicile's own screen offers to share when an application records the
//! desktop: each screen and window, by name, with a small picture of it.

use std::collections::BTreeMap;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use domicile_protocol::{
    CastOffer, CastPick, CastSource, FrozenDesk, PreviewedWindow, ScreenCastDialog,
};

use crate::data_url::data_url;
use crate::screenshot::{crop, decode, encode, fit, Shot};
use crate::BrowserWindow;

/// The longer side of an offer's picture, in pixels: twice what it is drawn at.
const PICTURE: u32 = 640;

/// The screens and windows `dialog` lets the user share, in that order, with no
/// pictures yet. `browser_windows` are the engine's.
pub fn offers(
    dialog: &ScreenCastDialog,
    browser_windows: &[BrowserWindow],
    name_app: impl Fn(&str) -> String,
) -> Vec<CastOffer> {
    let named = |app: &str| (!app.is_empty()).then(|| name_app(app));
    let monitors = dialog.sources.iter().filter_map(|source| match source {
        CastSource::Monitor {
            name, description, ..
        } => Some(CastOffer {
            pick: CastPick::Monitor { name: name.clone() },
            title: match description.as_str() {
                "" => name.clone(),
                _ => description.clone(),
            },
            app: None,
            picture: None,
        }),
        CastSource::Window { .. } => None,
    });
    let windows = dialog.sources.iter().filter_map(|source| match source {
        CastSource::Window { id, title, app_id } => Some(CastOffer {
            pick: CastPick::Window {
                id: id.clone(),
                area: None,
            },
            title: title.clone(),
            app: named(app_id),
            picture: None,
        }),
        CastSource::Monitor { .. } => None,
    });
    let pages = browser_windows
        .iter()
        .filter(|_| dialog.browser_windows)
        .map(|window| CastOffer {
            pick: CastPick::BrowserWindow {
                id: window.id.clone(),
                title: window.title.clone(),
                area: None,
            },
            title: window.title.clone(),
            app: named(&window.app_id),
            picture: None,
        });
    monitors.chain(windows).chain(pages).collect()
}

/// The window `offer` shares, to draw a picture of. `None` for a screen, whose
/// picture is part of the desk's.
pub fn window_of(offer: &CastOffer) -> Option<PreviewedWindow> {
    match &offer.pick {
        CastPick::Window { id, .. } => Some(PreviewedWindow::App { id: id.clone() }),
        CastPick::BrowserWindow { id, .. } => Some(PreviewedWindow::Browser { id: id.clone() }),
        CastPick::Monitor { .. } | CastPick::Region { .. } => None,
    }
}

/// `shot` as an offer's picture.
pub fn picture(shot: &Shot) -> String {
    data_url("image/png", &encode(&fit(shot, PICTURE)))
}

/// A picture of each monitor on `desk`, by name, or why its frame has none.
pub fn monitor_pictures(desk: &FrozenDesk) -> Result<BTreeMap<String, String>, String> {
    let (_, png) = desk
        .frame
        .split_once("base64,")
        .ok_or("the frame of the desk is no picture")?;
    let png = STANDARD.decode(png).map_err(|why| why.to_string())?;
    let shot = decode(&png, u64::from(desk.width) * u64::from(desk.height))?;
    Ok(desk
        .monitors
        .iter()
        .map(|monitor| (monitor.name.clone(), picture(&crop(&shot, monitor.area))))
        .collect())
}

#[cfg(test)]
mod tests {
    use domicile_protocol::{DeskRect, ShotArea, ShotRect};

    use super::*;

    fn dialog(browser_windows: bool) -> ScreenCastDialog {
        ScreenCastDialog {
            multiple: false,
            sources: vec![
                CastSource::Window {
                    id: "app-3".into(),
                    title: "Boat trip".into(),
                    app_id: "org.example.Notes".into(),
                },
                CastSource::Window {
                    id: "app-4".into(),
                    title: String::new(),
                    app_id: String::new(),
                },
                CastSource::Monitor {
                    name: "DP-1".into(),
                    description: "Dell U2720Q".into(),
                    size: (1920, 1080),
                },
                CastSource::Monitor {
                    name: "DP-2".into(),
                    description: String::new(),
                    size: (1920, 1080),
                },
            ],
            region: false,
            browser_windows,
            desk: None,
        }
    }

    fn page() -> BrowserWindow {
        BrowserWindow {
            id: "7".into(),
            title: "Lake weekend".into(),
            app_id: String::new(),
            url: String::new(),
            private: false,
            views: vec![],
        }
    }

    fn offer(pick: CastPick, title: &str, app: Option<&str>) -> CastOffer {
        CastOffer {
            pick,
            title: title.into(),
            app: app.map(Into::into),
            picture: None,
        }
    }

    #[test]
    fn screens_come_first_then_windows_then_pages() {
        let window = |id: &str| CastPick::Window {
            id: id.into(),
            area: None,
        };
        let monitor = |name: &str| CastPick::Monitor { name: name.into() };
        assert_eq!(
            offers(&dialog(true), &[page()], |app| format!("the name of {app}")),
            vec![
                offer(monitor("DP-1"), "Dell U2720Q", None),
                offer(monitor("DP-2"), "DP-2", None),
                offer(
                    window("app-3"),
                    "Boat trip",
                    Some("the name of org.example.Notes")
                ),
                offer(window("app-4"), "", None),
                offer(
                    CastPick::BrowserWindow {
                        id: "7".into(),
                        title: "Lake weekend".into(),
                        area: None
                    },
                    "Lake weekend",
                    None
                ),
            ]
        );
    }

    #[test]
    fn pages_are_offered_only_when_they_may_be_shared() {
        assert_eq!(
            offers(&dialog(false), &[page()], str::to_owned).len(),
            dialog(false).sources.len()
        );
    }

    #[test]
    fn a_monitors_picture_is_its_part_of_the_desk() {
        // Two pixels side by side, a monitor each.
        let (red, blue) = ([0, 0, 255, 255], [255, 0, 0, 255]);
        let desk = |frame: String| FrozenDesk {
            frame,
            width: 2,
            height: 1,
            monitors: ["DP-1", "DP-2"]
                .into_iter()
                .zip(0..)
                .map(|(name, x)| ShotArea {
                    name: name.into(),
                    description: String::new(),
                    area: ShotRect {
                        x,
                        y: 0,
                        width: 1,
                        height: 1,
                    },
                })
                .collect(),
            windows: vec![],
            desk: DeskRect {
                position: (0, 0),
                size: (2, 1),
            },
        };
        let pixels = |width, bgra: Vec<u8>| Shot {
            width,
            height: 1,
            bgra,
        };
        let frame = data_url("image/png", &encode(&pixels(2, [red, blue].concat())));
        assert_eq!(
            monitor_pictures(&desk(frame)),
            Ok(BTreeMap::from([
                ("DP-1".into(), picture(&pixels(1, red.into()))),
                ("DP-2".into(), picture(&pixels(1, blue.into()))),
            ]))
        );
        assert!(monitor_pictures(&desk("data:,".into())).is_err());
    }
}
