# Electron apps

Electron apps, such as Slack, Element and Claude, run on the browser built
into the desktop instead of the copy of Chromium each one bundles:

- They use less memory.
- Their menus sit under the window's tabs. Press Alt to show a hidden one.
- Their questions and warnings open over their window, in the desktop's style.
- Closing one sends it to the tray, as it would on its own.

**Sign in again:** an app starts with nothing saved the first time it runs
here.

## Give an app its own browser

Open **Settings › Apps › Share the desktop's browser** and switch the app off.
It keeps what it had saved on its own browser. An app already running stays as
it is until you quit it.

Or list its desktop file's name in the config:

```json
{
  "electron": {
    "except": ["slack.desktop"]
  }
}
```

If an app can't open on the desktop's browser, a notification says why. Press
**Use its own browser** there to open it on its own from then on.

## Apps that can't share it yet

These run on their own browser unless you switch them on:

- Arduino IDE, Beekeeper Studio, Buttercup, ChatGPT, DbGate, Delta Chat,
  Ferdium, Insomnia, Kando, Logseq, Notesnook, Nuclear, Obsidian, Paperlib,
  Pulsar, Sleek, Standard Notes, Tutanota and UHK Agent

So do apps from Flatpak and Snap. They aren't in the list in Settings.

To try one once, run `domicile open --electron obsidian.desktop`. To keep one
on, switch it on in Settings, or list it in `electron.apps`.

## Good to know

- **An app may not open the first time.** An app that brings a new kind of
  link the first time it runs here opens from your next login.
