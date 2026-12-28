# Shell permissions

What a shell may do beyond drawing the desktop. Part of
[WRITING-A-SHELL.md](WRITING-A-SHELL.md).

A shell lists what it uses in its `package.json`:

```json
{ "domicile": { "permissions": ["sound", "network", "apps"] } }
```

- The desktop refuses anything else: the call fails with `permission_denied`,
  and the log names the permission it needs.
- A package with no `permissions` may do nothing on the list below. Your own
  shell may do everything: see [Whose shell is asked about](#whose-shell-is-asked-about).
- The nearest `package.json` above the module or entry counts: above a link,
  not what it leads to. One that can't be read, or lists what isn't a
  permission, is refused, with the reason.
- A shell that runs manganese, built by `domicile`, also gets
  [manganese's own](/shells/manganese/shell/package.json), if it lists
  `permissions` at all: `[]` will do.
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
| `browser` | show browser windows, web pages and picture-in-picture videos. An address can carry data to a site. It also answers what a page asks for, such as the camera. Without `files`, Domicile asks which file a page gets or saves |
| `commands` | run the programs the config's `commands` names |
| `displays` | set up monitors, warm their colors, and turn them off and on |
| `downloads` | see, cancel and clear the browser's downloads |
| `extensions` | show the browser's extensions, run them, and switch them on and off |
| `hardware` | read `/sys`, and hear devices come and go. The brightness, the network's interfaces, `useHasBattery()`, `useHasBluetooth()` and `useHasSoundCard()` need it beside their own |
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
| `app-requests` | show and answer what apps and websites ask the user, such as which screen to share, whether to use the camera or whether to add an extension. Without it Domicile asks the user itself, and refuses what it has no dialog for, such as printing. A file dialog needs `files` too |
| `clipboard-history` | see what was copied, and copy it again |
| `dictation` | hear the microphone, as the words said into it |
| `fill-logins` | find where an app takes a login, and type one there |
| `links` | open web addresses, which can carry data to a site, and take the links apps open |
| `notification-center` | read, press and answer apps' notifications |
| `plain-keys` | bind a key that types text, such as `H` with no Ctrl, Alt or Super, and so hear it typed in any window |
| `screen` | take pictures and recordings of the screen. `capture.screenshot()` needs `app-requests` too, since your shell draws its dialog |
| `screen-keyboard` | be an on-screen keyboard: read the focused field and type into it |
| `search-files` | find files in the home directory by name |
| `signed-in-pages` | use any site as the user, or [only some](#one-site-at-a-time): read and click in the pages the browser shows, and fetch with its cookies. For every site, also search the pages the user has visited. A `<webview>` can be out of sight, so the user may not see it happen |
| `web-pages` | read any web page, on the local network too, without the user's cookies |

These allow nearly everything. Use one only when no other covers the call:

| Permission | Lets the shell |
|---|---|
| `assistant` | ask the desk's assistant, which can use the whole desktop, and answer what it asks the user |
| `dbus` | call any D-Bus service |
| `files` | read and write any of the user's files, show them from `domicile://home/`, and give them to apps and web pages. Without it Domicile shows their file dialogs itself, and the shell never sees them |
| `programs` | start any program, and change settings, which can name one |

### One site at a time

It covers websites alone. Reading and clicking in a page of a local file needs
`files` too, and in an app's or an extension's needs `programs`.

`signed-in-pages` in `permissions` is for every website. For a few, list each in
`sites` instead:

```json
{
  "domicile": {
    "permissions": ["browser"],
    "sites": {
      "https://mail.google.com": {
        "reason": "For the unread count"
      }
    }
  }
}
```

- Each is an exact `https` origin, with no path and no `*`. A subdomain is
  another site, and so are the ones a page redirects to or shows in frames.
- `browser.fetch` fails with a `NetworkError` for any other site, for a
  redirect to one, and for a `sapisidHashOrigin` that isn't listed.
- In a page, the shell reads nothing in frames from other sites, and stops
  reading when the page leaves the site.
- `find()` marks its matches in any page, but counts them only where the shell
  may read the page and all its frames.
- The user gets a switch for each site, or one for every site if
  `permissions` lists `signed-in-pages` too.
- `ask()` and `allows()` take the site, as any of its addresses:
  `permissions.ask("signed-in-pages", { site: "https://mail.google.com" })`.

## Before your shell first runs

Domicile asks the user before it runs a shell they have not used. The question
is on a screen of Domicile's own, which no shell can cover or answer. It has a
switch, off to begin with, for each of these your package lists: `agents`,
`app-requests`, `assistant`, `clipboard-history`, `commands`, `dbus`,
`dictation`, `files`, `fill-logins`, `notification-center`, `plain-keys`,
`programs`, `screen`, `screen-keyboard`, `signed-in-pages` and
`web-pages`. The rest need only be listed. The question names those too, in a
folded list with no switches.

Say why your shell wants each one:

```json
{
  "domicile": {
    "permissions": ["sound", "screen"],
    "reasons": { "screen": "For the Record button" }
  }
}
```

- Expect every switch to stay off, and work without what it allows.
- A user who says no keeps the desktop they have. At login, they get Domicile's
  own. They are asked again the next time.
- They are asked again when the shell comes from somewhere else, such as another
  path, or when the version of a package they try comes from another publisher
  or one nobody can tell.
- An update keeps their answers. Before it runs, they are asked about each thing
  it lists that they never answered, such as one more website. What they turned
  off stays off. One that adds more than five things is asked about as a new
  shell is.
- They agree to a whole package. A module or entry whose `package.json` has no
  `domicile` is agreed to by its own path, not its folder's.

### Whose shell is asked about

These run unasked, with what their package lists, or everything if it lists
nothing:

- Domicile's own shells;
- the `Shell` your config module exports;
- a module or entry your config's `shell` names by its path;
- a module your session hands `domicile` in `DOMICILE_PAGE`.

Any other is asked about: a package from npm or GitHub, wherever it is named,
and a path given to `domicile`, `domicile load-shell` or `domicile dev`.

## Ask for more later

A user who left a switch off has said no, which only [Settings](#what-the-user-changes-later) changes. Ask about
a permission they never answered for:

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

- `ask()` takes any of the permissions that have a switch, for
  [one site](#one-site-at-a-time) if you name it.
- Ask when the user reaches for the feature. They are asked once; after that
  `ask()` resolves with the answer they gave.
- List the permission in `package.json` first: `ask()` fails with
  `PermissionDenied` for one that is not there.
- `permissions.allows("screen")` says whether the shell may use it now, and asks
  nobody. Use it to leave out a button that would do nothing.

## Ask for one folder

A shell that shows pictures, notes or music needs one folder, not `files`. Ask
the user to pick it, which takes no permission:

```ts
import { None, Some } from "@cprussin/option-result";
import type { Domicile } from "@domicile-desktop/sdk";

const pictures = async ({ files }: Domicile) => {
  const picked = await files.pickedFolders();
  const [folder] = picked.unwrapOr([]);
  if (folder === undefined) {
    const asked = await files.askForFolder({
      reason: "Pictures for your desktop",
    });
    return asked.unwrapOr(None());
  } else {
    return Some(folder);
  }
};
```

- The dialog is on Domicile's own screen, and says who asks and why.
- `read()`, `readText()`, `readDir()`, `stat()` and `watch()` work in the folder
  from then on, by absolute path. Nothing else does, such as writing, or a link
  that leads out of it.
- `domicile://home/` still needs `files`. Show a picture from the bytes `read()`
  gives, as a blob URL.
- The user can't pick a folder with their whole home in it.
- It holds until they take it back in Settings.
- Ask when they press something for it. After they pick none three times in a
  row, `askForFolder()` fails with `PermissionDenied` until the desktop restarts.

## What it stores

Listing gives your shell an origin of its own, so no other shell reads what it
stores. See [WRITING-A-SHELL.md](WRITING-A-SHELL.md#running-it).

## What the user changes later

Settings › Privacy › **What shells can do** has the same switches, for the
running shell and each other one the user agreed to run, and the folders they
picked for each.

- Your shell draws Settings' window, so while it runs, switching something on
  asks the user again on Domicile's own screen. Switching off doesn't.
- A change holds at once, with your shell running. Nothing tells it, so call
  `permissions.allows()` each time rather than keeping the answer.
- A call for something switched off fails with `PermissionDenied`.
- What it had running ends too, such as a program or a watch: its call says so.
  Apps your shell opened stay open.

## Which calls need which

- The SDK's libraries, such as `@domicile-desktop/system-audio`, need only the
  permission their part of the desk has.
- A program, D-Bus call or file of your own needs `programs`, `dbus` or
  `files`. Calls that match a library's exactly need only the library's.
- A call that several permissions cover needs any one of them.

`domicile_host::permissions` decides, for every message a shell can send. The
engine decides for what it does itself: `browser`, `casting`, `downloads`,
`extensions`, `files` for `domicile://home/` and web pages, `fill-logins` in
web pages, `plain-keys` and `signed-in-pages` (`ShellMay` in
`domicile_shell_package.h`). It goes by what the compositor says the user
allowed. Until it hears that, as a page loads, it refuses what the user is asked
about, so use those once the desktop has connected.
