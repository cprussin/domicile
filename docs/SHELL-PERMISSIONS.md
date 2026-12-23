# Shell permissions

What a shell may do beyond drawing the desktop. Part of
[WRITING-A-SHELL.md](WRITING-A-SHELL.md).

A shell lists what it uses in its `package.json`:

```json
{ "domicile": { "permissions": ["sound", "network", "apps"] } }
```

- The desktop refuses anything else: the call fails with `permission_denied`,
  and the log names the permission it needs.
- A package with no `permissions` may do everything. `[]` allows nothing.
- The nearest `package.json` above the module or entry counts: above a link,
  not what it leads to. One that can't be read, or lists what isn't a
  permission, is refused, with the reason.
- A shell that runs manganese, built by `domicile`, also gets
  [manganese's own](/shells/manganese/shell/package.json).
- `domicile load-shell` applies the new shell's list. A running `domicile dev`
  needs a restart to read a changed one.
- A shell needs no permission to draw windows and lay them out, pass them the
  user's input, lock and unlock, take commands and keybindings, and know when
  the desk is idle and what agents are doing on it.
- The keys and clicks a shell passes to a window aren't limited to the user's
  yet.
- A shell's page can't open windows of its own (`window.open()`). It shows them
  with `<webview>`.

## Permissions

| Permission | Lets the shell |
|---|---|
| `apps` | list and start installed applications, open files with them, and read small PNG and SVG pictures by path, for icons |
| `battery` | read the battery's charge |
| `bluetooth` | see and connect Bluetooth devices |
| `brightness` | set the screen's brightness, and read the room's light |
| `casting` | find TVs and cast to them |
| `browser` | show browser windows, web pages and picture-in-picture videos. An address can carry data to a site. It also answers what a page asks for, such as the camera; a file needs `files` |
| `commands` | run the programs the config's `commands` names |
| `displays` | set up monitors, warm their colors, and turn them off and on |
| `downloads` | see, cancel and clear the browser's downloads |
| `extensions` | show the browser's extensions, run them, and switch them on and off |
| `hardware` | read `/sys`, and hear devices come and go |
| `icon-theme` | read the icon theme the config names |
| `keep-awake` | keep the desktop from going idle |
| `media` | see and control what plays |
| `menus` | show the tray, and click its icons and their menus |
| `network` | see, join and leave networks |
| `notify` | show notifications of its own |
| `sound` | see and set volumes and sound devices |

These reach what is private, or act for the user:

| Permission | Lets the shell |
|---|---|
| `agents` | stop agents, answer them, and hand them windows |
| `app-requests` | show and answer what apps ask the user, such as which screen to share |
| `clipboard-history` | see what was copied, and copy it again |
| `dictation` | hear the microphone, as the words said into it |
| `fill-logins` | find where an app takes a login, and type one there |
| `links` | open web addresses, which can carry data to a site, and take the links apps open |
| `notification-center` | read, press and answer apps' notifications |
| `plain-keys` | bind a key that types text, such as `H` with no Ctrl, Alt or Super, and so hear it typed in any window |
| `read-pages` | read and click in the pages the browser shows |
| `screen` | take pictures and recordings of the screen |
| `screen-keyboard` | be an on-screen keyboard: read the focused field and type into it |
| `search-files` | find files in the home directory by name |
| `signed-in-pages` | read and change any site as the user, with the browser's cookies |
| `web-pages` | read any web page, on the local network too, without the user's cookies |

These allow nearly everything. Use one only when no other covers the call:

| Permission | Lets the shell |
|---|---|
| `dbus` | call any D-Bus service |
| `files` | read and write any of the user's files, show them from `domicile://home/`, and give them to web pages |
| `programs` | start any program, and change settings, which can name one |

## Ask the user

The user is also asked before a shell they installed may use `agents`,
`app-requests`, `clipboard-history`, `commands`, `dbus`, `files`,
`fill-logins`, `notification-center`, `programs`, `read-pages`, `screen`,
`screen-keyboard`, `signed-in-pages` or `web-pages`.
Domicile draws the question on a screen of its own, which no shell can cover or
answer. A shell that comes with Domicile is not asked about.

```ts
const record = async (domicile: Domicile) => {
  const allowed = await domicile.permissions.ask("screen", {
    reason: "For the Record button",
  });
  if (allowed.unwrapOr(false)) {
    await domicile.capture.screenRecord();
  }
};
```

- Ask when the user reaches for the feature. They are asked once; after that
  `ask()` resolves with the answer they gave.
- List the permission in `package.json` first: `ask()` fails with
  `PermissionDenied` for one that is not there.
- `permissions.allows("screen")` says whether the shell may use it now, and asks
  nobody. Use it to leave out a button that would do nothing.

## Which calls need which

- The SDK's libraries, such as `@domicile-desktop/system-audio`, need only the
  permission their part of the desk has.
- A program, D-Bus call or file of your own needs `programs`, `dbus` or
  `files`. Calls that match a library's exactly need only the library's.
- A call that several permissions cover needs any one of them.

`domicile_host::permissions` decides, for every message a shell can send. The
engine decides for what it does itself: `browser`, `casting`, `downloads`,
`extensions`, `files` for `domicile://home/` and web pages, `fill-logins` in
web pages, `plain-keys`, `read-pages` and `signed-in-pages` (`ShellMay` in
`domicile_shell_package.h`). It goes by what the compositor says the user
allowed. Until it hears that, as a page loads, it refuses what the user is asked
about, so use those once the desktop has connected.
