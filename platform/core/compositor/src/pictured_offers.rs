//! Draws what Domicile's own screen offers to share.

use std::collections::BTreeMap;
use std::sync::mpsc::channel;
use std::sync::Arc;
use std::time::{Duration, Instant};

use domicile_host::cast_offers::{monitor_pictures, offers, window_of};
use domicile_host::BrowserWindow;
use domicile_protocol::{CastOffer, CastPick, PreviewedWindow, ScreenCastDialog};
use tracing::error;

/// How long the user waits for the pictures. A hidden window draws only when
/// asked, and one that hangs never does.
const PATIENCE: Duration = Duration::from_millis(1500);

/// What `dialog` may share, with the pictures drawn in time.
pub fn pictured_offers(
    dialog: &ScreenCastDialog,
    browser_windows: &[BrowserWindow],
    name_app: impl Fn(&str) -> String,
    draw: impl Fn(PreviewedWindow) -> Result<String, String> + Send + Sync + 'static,
) -> Vec<CastOffer> {
    let until = Instant::now() + PATIENCE;
    let mut offers = offers(dialog, browser_windows, name_app);
    let draw = Arc::new(draw);
    let (drew, drawn) = channel();
    for (index, window) in offers.iter().map(window_of).enumerate() {
        if let Some(window) = window {
            let (draw, drew) = (Arc::clone(&draw), drew.clone());
            std::thread::spawn(move || {
                // Nobody hears one drawn too late.
                let _ = drew.send((index, draw(window)));
            });
        }
    }
    drop(drew);
    let monitors = match dialog.desk.as_ref().map(monitor_pictures) {
        Some(Ok(pictures)) => pictures,
        Some(Err(why)) => {
            error!(%why, "the screens an application may record have no pictures");
            BTreeMap::new()
        }
        None => BTreeMap::new(),
    };
    for offer in &mut offers {
        if let CastPick::Monitor { name } = &offer.pick {
            offer.picture = monitors.get(name).cloned();
        }
    }
    while let Ok((index, picture)) =
        drawn.recv_timeout(until.saturating_duration_since(Instant::now()))
    {
        match picture {
            Ok(picture) => offers[index].picture = Some(picture),
            Err(why) => {
                error!(%why, "a window an application may record has no picture");
            }
        }
    }
    offers
}

#[cfg(test)]
mod tests {
    use domicile_protocol::CastSource;

    use super::*;

    #[test]
    fn a_window_that_is_not_drawn_in_time_has_no_picture() {
        let window = |id: &str| CastSource::Window {
            id: id.into(),
            title: id.into(),
            app_id: String::new(),
        };
        let dialog = ScreenCastDialog {
            multiple: false,
            sources: ["drawn", "failed", "hung"].map(window).into(),
            region: false,
            browser_windows: false,
            desk: None,
        };
        let pictures: Vec<_> = pictured_offers(&dialog, &[], str::to_owned, |window| {
            let PreviewedWindow::App { id } = window else {
                panic!("no page is offered");
            };
            match id.as_str() {
                "drawn" => Ok("data:,".into()),
                "failed" => Err("it closed".into()),
                _ => loop {
                    std::thread::park();
                },
            }
        })
        .into_iter()
        .map(|offer| offer.picture)
        .collect();
        assert_eq!(pictures, [Some("data:,".into()), None, None]);
    }
}
