//! The login forms of client windows, found and filled over the accessibility
//! bus.

use std::sync::Arc;

use domicile_atspi::login::{fill, login_form, LoginForm as Fields};
use domicile_atspi::{self as accessibility, AtSpi, Element};
use domicile_host::system::{LoginForm, Logins};
use domicile_protocol::{FilledPassword, FilledUsername, SystemError, SystemErrorKind};

use crate::chrome_hub::ChromeHub;

/// The desk's client windows, for [`Logins`].
pub struct AppLogins {
    pub hub: Arc<ChromeHub>,
}

impl AppLogins {
    /// The process and title of the window `app_id`.
    fn window(&self, app_id: &str) -> Result<(u32, String), SystemError> {
        let host = self.hub.host.lock().unwrap();
        let app = host.windows.app(app_id).ok_or_else(|| SystemError {
            kind: SystemErrorKind::NotFound,
            message: format!("no window {app_id}"),
        })?;
        let pid = u32::try_from(app.owner.pid).map_err(|_| SystemError {
            kind: SystemErrorKind::Other,
            message: format!("window {app_id} has process id {}", app.owner.pid),
        })?;
        // A window with no title is found by its process alone.
        Ok((pid, app.title.clone().unwrap_or_default()))
    }
}

impl Logins for AppLogins {
    fn form(&self, app_id: &str) -> Result<LoginForm, SystemError> {
        let (pid, title) = self.window(app_id)?;
        let mut bus = AtSpi::connected().map_err(unreachable_app)?;
        let window = accessibility::window(&mut bus, pid, &title).map_err(unreachable_app)?;
        let form = login_form(&mut bus, &window).map_err(unreachable_app)?;
        Ok(match form {
            None => LoginForm::default(),
            Some(Fields::Username(username)) => LoginForm {
                username: Some(username.reference()),
                password: None,
            },
            Some(Fields::Password(password)) => LoginForm {
                username: None,
                password: Some(password.reference()),
            },
            Some(Fields::Both { username, password }) => LoginForm {
                username: Some(username.reference()),
                password: Some(password.reference()),
            },
        })
    }

    fn fill(
        &self,
        app_id: &str,
        username: Option<FilledUsername>,
        password: Option<FilledPassword>,
    ) -> Result<(), SystemError> {
        let (pid, _) = self.window(app_id)?;
        let username = username
            .map(|FilledUsername { field, value }| element(&field).map(|field| (field, value)))
            .transpose()?;
        let password = password
            .map(|FilledPassword { field, value }| element(&field).map(|field| (field, value)))
            .transpose()?;
        let mut bus = AtSpi::connected().map_err(unreachable_app)?;
        fill(
            &mut bus,
            pid,
            username
                .as_ref()
                .map(|(field, value)| (field, value.as_str())),
            password
                .as_ref()
                .map(|(field, value)| (field, value.as_str())),
        )
        .map_err(unreachable_app)
    }
}

fn element(field: &str) -> Result<Element, SystemError> {
    Element::named(field).ok_or_else(|| SystemError {
        kind: SystemErrorKind::Other,
        message: format!("{field} is not a field's ref, as login_form answers them"),
    })
}

fn unreachable_app(message: String) -> SystemError {
    SystemError {
        kind: SystemErrorKind::Other,
        message,
    }
}
