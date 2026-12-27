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
- The nearest `package.json` above the module or entry counts. A name that
  isn't a permission is refused, with the reason.
- A shell that runs manganese, built by `domicile`, also gets
  [manganese's own](/shells/manganese/shell/package.json).
- `domicile load-shell` applies the new shell's list. A running `domicile dev`
  needs a restart to read a changed one.
- A shell needs no permission to draw windows and lay them out, pass them the
  user's input, lock and unlock, take commands and keybindings, and know when
  the desk is idle.

## Permissions

| Permission | Lets the shell |
|---|---|
| `apps` | list and start installed applications, and open files with them |
| `battery` | read the battery's charge |
| `bluetooth` | see and connect Bluetooth devices |
| `brightness` | set the screen's brightness, and read the room's light |
| `casting` | find Miracast TVs and cast to them |
| `commands` | run the programs the config's `commands` names |
| `displays` | set up monitors, warm their colors, and turn them off and on |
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
| `agents` | see and stop agents, and hand them windows |
| `app-requests` | show and answer what apps ask the user, such as which screen to share |
| `clipboard-history` | see what was copied, and copy it again |
| `dictation` | hear the microphone, as the words said into it |
| `fill-logins` | find where an app takes a login, and type one there |
| `links` | open web addresses, which can carry data to a site, and take the links apps open |
| `notification-center` | read, press and answer apps' notifications |
| `screen` | take pictures and recordings of the screen |
| `screen-keyboard` | be an on-screen keyboard: read the focused field and type into it |
| `search-files` | find files in the home directory by name |
| `web-pages` | read any web page, on the local network too, without the user's cookies |

These allow nearly everything. Use one only when no other covers the call:

| Permission | Lets the shell |
|---|---|
| `dbus` | call any D-Bus service |
| `files` | read and write any of the user's files |
| `programs` | start any program, and change settings, which can name one |

## Which calls need which

- The SDK's libraries, such as `@domicile-desktop/system-audio`, need only the
  permission their part of the desk has.
- A program, D-Bus call or file of your own needs `programs`, `dbus` or
  `files`. Calls that match a library's exactly need only the library's.
- A call that several permissions cover needs any one of them.

`domicile_host::permissions` decides, for every message a shell can send.
