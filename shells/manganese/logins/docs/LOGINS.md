# Logins

How the password manager's own keys, and `fill-login`, fill the focused window's
login. For users:
[Passwords](/docs/use/PASSWORDS.md).

- **A browser window:** runs the password manager's own fill command on the
  page.
- **An app:** finds its form, has the password manager fill a copy of it, and
  types the answer in the app.
  - GTK and Qt apps answer over the accessibility bus, Electron apps through
    their page. See [Logins](/docs/SHELL-BROWSER-WINDOWS.md#logins).
  - The copy's address is `https://<app id, with hyphens>.domicile-app/`, or the
    site the engine loaded the form from.

## Keys

- **Whose:** the keys bound to the manager's fill command, such as Bitwarden's
  Ctrl+Shift+L, or to the command that opens it when that is all it has, such as
  1Password's Ctrl+Shift+X. They follow what the user sets in Settings.
- **In an app:** `useLoginKeys` grabs them while the app has the keyboard, so the
  app doesn't get them.
- **In a browser window, and in the panel:** nothing is grabbed. The engine runs
  the manager's command on the page.
- **Two managers:** each has its own keys. The first has any they share.

## Two tries

1. **Unseen.** A password manager that badges its icon with how many logins
   match, as Bitwarden does, is asked behind a hidden page. One match fills
   right away.
2. **The panel.** For several matches, none, a locked manager, no answer in time
   or a manager with no count. The user picks from the manager's own menu, or
   types.

## Safety

- Nothing is asked for or filled without the keys or the command.
- The panel names the app. An address is a real site's only when the engine says
  it loaded that site.
- A login goes only to the site it was asked for: the page is looked at again
  before it is filled, and nothing is filled once another site shows.
- An app with no app id gets no login, since any app could share its address.
- A sandboxed app goes by the id its sandbox gives it, and gets no login without
  one. Any other app names itself.
- A form with no address, in an Electron page that a site served, gets no login.
- It is called off when another window takes the keyboard or the desktop locks,
  or by the keys again, also while the form is being looked for.
- The panel is marked `data-domicile-private`, and nothing typed is logged.
