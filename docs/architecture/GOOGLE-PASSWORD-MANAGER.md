# Google Password Manager

A browser profile gets its saved passwords and passkeys from a password
manager extension. A Google account's vault and Chrome Sync need a Chrome
signed in to the account, and Google restricts that sign-in to Google Chrome.
Tracks [#2322](https://github.com/cprussin/domicile/issues/2322).

## Problem

A user signed in to Google in a profile expects the passwords saved in that
account. "Signed in to Google" names three things, and one does not give the
others:

| | What it is | In a profile |
|---|---|---|
| Google website sign-in | The profile's cookies for Google's sites | Works |
| Account password vault | Google Password Manager: the account's passwords and passkeys, filled and saved by a Chrome signed in to the account | Not available |
| Chrome Sync | Bookmarks, history, tabs, settings and passwords copied between Chromes signed in to the account | Not available |

## Design

### What a profile has

- **A Google website sign-in is the profile's cookies.** Each profile is a
  Chrome profile of its own ([EXTENSIONS.md](EXTENSIONS.md#installing)), so
  each signs in to its own Google account. The sign-in ends when the user signs
  out on Google's site or removes the site's data. A private profile's ends
  with its last page.
- **The engine saves and fills no password.** `TurnOffBrowserOffers`
  (`platform/core/engine/src/components/domicile/browser/desktop_prefs.cc`)
  turns the password manager's prefs off in every profile on each start
  ([ENGINE-BROWSER-BEHAVIOR.md](ENGINE-BROWSER-BEHAVIOR.md#passwords-and-passkeys)),
  and patch `0146` leaves its page out of the build
  ([ENGINE-BROWSER-BEHAVIOR.md](ENGINE-BROWSER-BEHAVIOR.md#chromes-own-pages-and-strings)).
- **No profile is signed in to Chrome.** The engine's builds set no Google API
  key or OAuth client (`platform/core/engine/scripts/build.sh`,
  `.github/scripts/engine-release-build.sh`), so a Google sign-in in a page
  reaches Google's sites only.
- **`passwords.google.com` is a website.** A profile signed in to Google opens
  the account's passwords there, to look one up or export them.

### The route: a password manager extension

Bitwarden, against Bitwarden's servers or a self-hosted Vaultwarden set as the
server on the extension's sign-in page.

- **One vault per profile.** The extension is installed in every profile with
  its own data in each. It is on wherever the profile's switch is on: every
  profile by default, off in a private one, or as
  `browser.profiles.<id>.extensions` sets and locks it
  ([EXTENSIONS.md](EXTENSIONS.md#installing)). A work vault is not open in the
  personal profile.
- **Which vault a profile uses** is in the extension's popup. The tray lists
  the extensions of the last focused page's profile
  ([EXTENSIONS.md](EXTENSIONS.md#the-tray)).
- **Fill, save and update** are the extension's: its inline menu, its popup
  and its keys.
- **Lock and sign-out** are the extension's, in each profile on its own.
  Signing out of Google in a profile leaves the vault as it is.
- **The desk's lock and idle do not reach the extension on a tty.** There the
  engine's screen is `DrmScreen`, which reports no screen saver and no idle
  time (`IsScreenSaverActive` and `CalculateIdleTime` in
  `platform/core/engine/src/ui/ozone/platform/drm/domicile/drm_screen.cc`,
  recorded as intended by its tests). `chrome.idle` reads those answers, so a
  vault timeout "on system lock" or "on system idle" never fires; a timeout of
  some minutes does. Nested, the engine runs on Chrome's Wayland platform
  (`platform/core/launch/src/spawn.rs`), and the answers are the host's.
- **Moving the passwords** is a one-time step: export them at
  `passwords.google.com`, then import the file in Bitwarden. The two vaults do
  not follow each other after that. The file holds every password
  unencrypted, so the user deletes it afterwards.

### Restart and account change

These follow from one Chrome profile on disk per browser profile, and are not
yet checked on a built engine:

- **A restart keeps both sign-ins.** The Google website sign-in and the
  extension's data are in the profile's directory, so they last across a
  restart of the engine. A private profile's do not.
- **"On browser restart" means each start of the engine.** On a tty the engine
  is the compositor, so a Bitwarden vault timeout "on browser restart" locks
  the vault at each start of the desktop.
- **Another Google account in a profile changes only Google's sites.** Signing
  the profile in to a second account changes only the cookies it holds for
  Google's sites. The extension's vault and its sign-in stay as they were.

### Passkeys

A page gets a passkey through WebAuthn, which the engine gates apart from
the password manager's prefs:

- The engine draws no WebAuthn UI and reports no platform authenticator. A
  modal request no extension answers gets an error, and a conditional one waits
  until the site aborts it (patches `0048` and `0084`). Google Password
  Manager's passkeys do not reach a page.
- A passkey comes from the extension
  ([EXTENSIONS.md](EXTENSIONS.md#key-decisions)).
- Google's password export holds no passkeys. Each site needs a new passkey in
  the extension's vault.

## Key decisions

- **An extension over the engine's password manager.** The engine reaches the
  account's vault only when signed in to Chrome, and Google gives the OAuth
  token for that to Google Chrome and to an allowlist of test accounts:
  "signing in to Chromium is restricted"
  ([API keys](https://www.chromium.org/developers/how-tos/api-keys/),
  [Limiting Private API availability in Chromium](https://blog.chromium.org/2021/01/limiting-private-api-availability-in.html)).
- **No Chrome credentials in the build.** Chrome's OAuth client is issued to
  Google Chrome. A build that carries it signs in to Google as Chrome.
- **No vault of the engine's own.** Chrome's password manager without the
  account is a store only this desk reads. It needs fill and save prompts drawn
  by the shell, and with `--password-store=basic`
  (`platform/core/launch/src/spawn.rs`) a keyring's key does not encrypt its
  passwords.

## Plan

- [x] user guide: [Passwords and passkeys](/docs/use/BROWSER.md#passwords-and-passkeys)
- [ ] check Bitwarden against a Vaultwarden server in two profiles: sign-in,
  fill, save, update, a passkey
- [ ] check `passwords.google.com` in a profile: list, copy, export
- [ ] check a profile's Google sign-in and the extension's vault after an
  engine restart, a sign-out, a second account in the same profile, and a
  second account in another profile
- [ ] engine: `DrmScreen` reports the compositor's idle time and lock, so
  `chrome.idle` follows them

## Open questions

- **Does Google grant the engine Chrome sign-in?** Without a grant the vault
  is out of reach. Recommendation: assume no and keep this plan. With a grant,
  the engine route takes:
  - the OAuth client in the build
  - Chrome sign-in per profile, its prompts drawn by the shell
  - account password storage in pages, with `TurnOffBrowserOffers` kept for
    the shell's own page
  - fill and save prompts drawn by the shell
  - a keyring in place of `--password-store=basic`
- **Should the desk's lock and idle reach extensions?** `DrmScreen`'s tests
  record no screen saver and no idle time as intended, since blanking is the
  shell's decision. Recommendation: yes, report the lock as the screen saver
  and the compositor's idle time, so a vault locks with the desk.
- **Should the profile menu name the Google account a profile is signed in
  to?** The engine holds no Chrome account, so the name would come from
  Google's site. Recommendation: no; the profile's `name` in the config says
  whose it is.
