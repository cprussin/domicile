# Logins

How Meta+P (`fill-login`) fills the focused window's login. For users:
[Passwords](/docs/use/PASSWORDS.md).

- **A browser window:** runs the password manager's own fill command on the
  page.
- **An app:** finds its form, has the password manager fill a copy of it, and
  types the answer in the app.
  - GTK and Qt apps answer over the accessibility bus, Electron apps through
    their page. See [Logins](/docs/SHELL-BROWSER-WINDOWS.md#logins).
  - The copy's address is `https://<app id, with hyphens>.domicile-app/`, or the
    site the engine loaded the form from.

## Two tries

1. **Unseen.** A password manager that badges its icon with how many logins
   match, as Bitwarden does, is asked behind a hidden page. One match fills
   right away.
2. **The panel.** For several matches, none, a locked manager, no answer in time
   or a manager with no count. The user picks from the manager's own menu, or
   types.

## Safety

- Nothing is asked for or filled without the shortcut.
- The panel names the app. An address is a real site's only when the engine says
  it loaded that site.
- An app with no app id gets no login, since any app could share its address.
- It is called off when another window takes the keyboard or the desktop locks.
- The panel is marked `data-domicile-private`, and nothing typed is logged.
