# History

Every desktop has a History app: Chrome's history page for browser windows.
`domicile-history`, or **History** in the launcher, opens it in an app window.
It is an app module ([APP-MODULES.md](architecture/APP-MODULES.md)), not an
extension.

- Lists visits by day, newest first, with search, a calendar that moves the
  list to a day, a filter for one site, removing entries and **Clear browsing data** (history, cookies, cached files
  and more, over a time range).
- Clicking a row opens its page in a new window, which the shell places beside
  History, in its group.
- A row's **Clear cookies for this site** removes the cookies and site
  storage of the row's origin.
- **Import** copies the history of a Chrome, Chromium, Brave, Edge or Vivaldi
  profile, and takes it out again. See [Importing](#importing).
- Source and design: [`apps/history`](/apps/history/README.md).

## How it works

```
History page ─ spawn, stdio ─▶ domicile-app-host ─ DOMICILE_SOCK ─▶ domicile ─ command socket ─▶ engine
 (app module)                                         history,                       history,
                                                      visits,                        visits,
                                                      delete_history,                delete_history,
                                                      import_visits,                 import_visits,
                                                      remove_imported_visits,        remove_imported_visits,
                                                      clear_browsing_data            clear_browsing_data
```

| Part | Where |
|---|---|
| Visits and their favicons go into the profile's history | `AttachTabHelpers` gives every tab guest a `HistoryTabHelper` and a favicon driver (`chrome/browser/domicile/domicile_tab_helpers.cc`). An app window gets `AttachAppTabHelpers`, which leaves out the `HistoryTabHelper`. Patch 0106 lets the helper record a guest, which is in no `Browser`. |
| The app | `history.js`, an app module in `libexec/domicile/app-modules/history`. `DOMICILE_APP_MODULES` names another directory of app modules. |
| The host | `domicile-app-host`, which Settings also spawns ([SETTINGS.md](SETTINGS.md#how-it-works)). Protocol: `domicile_app_host`. |
| Listing and searching | The engine's `history` command: the pages matching a search, last visited before a time, each with its favicon as a `data:` URL. `visits` gives the times a page was visited. |
| Removing entries | The engine's `delete_history` command deletes visits by their times. |
| Finding and reading other browsers' history | `domicile-browser-history`, which the host calls |
| Importing | The engine's `import_visits` command adds visits, and `remove_imported_visits` deletes every one it added. |
| Clearing browsing data | The engine's `clear_browsing_data` command clears the named data types since a time, for the named origins or every origin. |
| Opening it | `domicile-history` runs `domicile open --app` on `history.js`; `domicile open domicile://history` does the same. |

Times are milliseconds since the epoch, fractional, on every hop.

## Importing

"Import" lists every profile with a history of Google Chrome, Chromium, Brave,
Microsoft Edge and Vivaldi, whether installed as a package, a Flatpak or a
Snap. It imports one when asked, and never on its own.

- **What it copies:** the visits the other browser's own history page lists,
  from the last 90 days, which is as long as the engine keeps any. Not
  bookmarks, passwords, cookies or open tabs.
- **From a running browser:** it reads a private copy of the `History`
  database, since a running browser locks its own. The copy is made in
  `$XDG_CACHE_HOME/domicile` and deleted as soon as it is open.
- **Again:** a later import adds only what is new. How far each profile got is
  in `$XDG_STATE_HOME/domicile/history-imports.json`, so what you delete from
  the history stays deleted. An import that fails starts over next time, and
  adds nothing twice.
- **While it runs:** History keeps answering. Another import, or a removal,
  waits for it to end.
- **Removing it:** "Remove imported history" deletes every imported visit and
  keeps the ones made here. It is offered once an import has begun, also when
  the import failed partway or the browser it came from is gone.
- **Which profile:** visits go to the default browser profile, the one History
  shows ([BROWSER-PROFILES.md](architecture/BROWSER-PROFILES.md)).
- The page names a profile by an id, never a path, so it can't have the host
  read another file.

## Key decisions

- **An app module over a `chrome://history` page.** `HistoryUI` crashes a
  `<webview>` (patch 0083). The engine's commands give the app what the
  history page reads and deletes.
- **Favicons as `data:` URLs.** An app page cannot load `chrome://favicon2`.
- **Private browser windows record nothing**, as in Chrome: they are in the
  off-the-record profile, which has no history.
- **App windows record nothing.** An app ([WEB-APPS.md](architecture/WEB-APPS.md))
  is not browsing, so Settings, History and every `domicile open --app` window
  stay out of the history.
- **The desktop's own pages are not recorded.** The engine keeps `domicile://`
  pages, the shell's among them, out of the history (patch 0481).
- **Extension pages are hidden.** Chrome records `chrome-extension://` URLs. The
  app hides them, and any `domicile://` page an older engine recorded.

## Launcher entries

`share/applications` holds Domicile's own entries, which launchers list:

| Entry | Runs |
|---|---|
| `domicile-history.desktop` | `domicile-history` |
| `domicile-settings.desktop` | `domicile-settings` ([SETTINGS.md](SETTINGS.md)) |
| `domicile-scanner.desktop` | `domicile open --app domicile://scanner` ([SCANNING.md](SCANNING.md)) |
| `domicile-files.desktop` | `domicile open --app domicile://files` ([FILES.md](FILES.md)) |
| `domicile-screenshot.desktop` | `domicile screenshot` |
| `domicile-screen-record.desktop` | `domicile screen-record` ([PORTALS.md](PORTALS.md#screen-recording)) |
| `domicile-shutdown.desktop` | `domicile power-off`: `systemctl poweroff` after a yes in Domicile's Access dialog |
| `domicile-reboot.desktop` | `domicile reboot`: `systemctl reboot` after the same |
| `domicile-logout.desktop` | `domicile log-out`: `loginctl terminate-session` after the same |

Each names an SVG icon and an `X-Domicile-Preview` picture
([LAUNCHER.md](LAUNCHER.md)).
