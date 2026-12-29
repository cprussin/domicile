//! Opens the Settings app in an app window of the running desktop: `domicile
//! open --app` with the app's address. `domicile-settings <page>` opens it on
//! that page, such as `privacy`. It also opens the website's
//! `domicile-shell:<name>` links. See `docs/SETTINGS.md`.

use std::process::ExitCode;

use domicile_launch::components::open_own_app;
use domicile_launch::open::settings_page;

fn main() -> ExitCode {
    let page = std::env::args_os()
        .nth(1)
        .map(|page| settings_page(&page.to_string_lossy()).into());
    open_own_app(
        "domicile-settings",
        "settings",
        "Usage  domicile-settings [<page>]\n\n\
         Opens Settings, on <page> when given, such as privacy.",
        page,
    )
}
