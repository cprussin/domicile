# Domicile's own screen

Domicile asks what a shell may do on a screen of its own, above the shell and
every window. The shell cannot cover the question, answer it, or see what the
user does there.

The shell draws everything else on the desk, so a dialog in its page would prove
nothing: any shell could draw one, or cover it. A fake drawn by a shell grants
nothing either, since only this screen's answer reaches the compositor. The
screen never asks for a password.

It also asks what an application or a website wants of the user, such as a
camera, when no shell may answer it (`app-requests`), and which files it gets
when no shell may see them (`files`).

## Design

```
compositor ── ask_about_shell ──► browser ── askAboutShell(question) ──► page
           ◄─ answer_about_shell ─         ◄─ chrome.send("answer") ────

           ── ask_for_app ──────►         ── askForApp(request) ───────►
           ◄─ answer_for_app ─────         ◄─ chrome.send("answer") ────
```

- The compositor asks one question at a time (`ShellQuestion` in
  `platform/core/protocol`), and takes it back with `question: null`. The
  browser process keeps both lines: no shell page hears the question, and the
  shell's channel has no member that answers it.
- `domicile_own_screen.h` puts a window over the desk's root window: charcoal,
  the desk shrunken and gray behind, and the page on top. It goes up once the
  page has drawn, so the user never sees it empty. The other monitors go black.
- `domicile_own_screen_page.h` serves the page as
  `chrome://domicile-own-screen/` from the directory
  `--domicile-own-screen-root` names.
- The page is `apps/own-screen`. Its words and switches are
  `ShellPermissionRow` in the component library.
- `own_screen_input.h` sees the desk's input first and passes on only what is
  meant for the screen. A press in its first 700 ms is dropped, so a shell
  cannot get an answer out of a double click it asked for.

| The page | |
|---|---|
| `chrome.send("ready")` | it can take a question |
| `askAboutShell(question)` | what the browser calls, with `id`, `name`, `shell`, `publisher`, `firstUse`, `starting`, `permissions`, `everyday`, what the shell may do by running at all, and `takenDown`, why [it left the gallery](#when-a-shell-is-taken-down). One for one website has it after the name: `signed-in-pages https://mail.google.com` |
| `askForApp(request)` | the same for an application, with its name (`asker`), its `PortalRequest`, the names of the applications whose windows that offers (`apps`), and what it may share (`offers`). With `for_a_shell`, a shell asks for a folder |
| `askForSite(request)` | the same for a website, with `id`, `origin`, and `permissions`, what its file dialog needs (`files`), the devices it may use (`device`), a link for an app (`link`), a name and password (`signIn`), an account (`identity`), or another question of the browser's (`prompt`) |
| `chrome.send("folders", [n, ask])` | the file dialog asks for something in the user's folders |
| `hearFolders(n, reply)` | what the browser found |
| `chrome.send("drew")` | the question is drawn |
| `chrome.send("answer", [id, "agreed", […]])` | the user allowed these permissions, all of them asked for, named as the question did |
| `chrome.send("answer", [id, "declined"])` | the user said no |

The same root has `trial.html`, the card over
[a shell the user is trying](TRYING-A-SHELL.md).

## Key decisions

- **A window over a layer or a dialog.** A shell's popups, menus and tooltips
  are windows. The screen puts itself above any that opens or moves.
- **A web page over native widgets.** It is drawn with the same components as
  the rest of Domicile. It runs in its own renderer, which the shell cannot
  reach.
- **No answer over a wrong one.** A page that crashes, hangs, does not draw in 10
  seconds or sends something malformed takes the screen down, and the answer is
  `unanswered`, which allows nothing. While every display is off, a question
  waits.
- **The desk's own monitor only.** The question is on the monitor that hosts the
  shell's page. The others are black, so no shell's picture is beside it.
- **The pointer stays with the user.** The shell cannot warp or confine it while
  the screen is up, and a drag or a held button ends as it goes up.

## The compositor's part

`domicile_host::shell_questions` holds what each shell may do and the questions
in line.

- It never asks while the desk is locked, and takes the question back when it
  locks.
- It sends an open question again to a channel that reconnects. The same `id`
  keeps the screen up.
- It drops a question once every page that asked it is gone.
- It asks a running shell's question once. A no is kept as a yes is, and only
  Settings changes either.
- While a shell that isn't Domicile's runs, a permission switched on in Settings
  is asked about here too. The shell draws Settings' window, so it could have the
  user press a switch they don't see.
- It tells the browser of a yes (`shell_permissions`) before the page, so what
  the page does next is not refused. The browser keeps it for that page alone
  (`WhatTheUserAllows` in `domicile_shell_package.h`).
- A shell's question about a folder waits in the same line. It is asked as an
  application's file dialog is, with an id past any of theirs, and answered with
  the folder every link resolved. The folder is kept with the answers, and
  `domicile_host::permissions` lets the shell read what resolves to a path in it.
- Emulated input, from the RemoteDesktop portal or an agent, goes to windows
  through the seat on a desk with real devices, so it never reaches the screen.
  On a headless desk it does, so an agent there can answer.

## What applications ask

`domicile_host::own_screen` holds what the screen shows, one thing at a time.

- A question about a shell comes first, and nothing is asked while the desk is
  locked.
- It asks an application's request only while no connected shell may answer one.
  A page that reloads leaves no shell for a moment, which changes nothing.
- A file dialog takes `files` as well. A shell with `app-requests` alone is not
  told of one (`Shell::told`), and cannot answer it: the screen does.
- `own_screen::draws` lists the kinds it has a dialog for. The rest are refused
  at once, as is one that waits when its shell loses `app-requests`.
- A request to share the screen waits up to 1.5 seconds for a small picture of
  each window (`pictured_offers.rs`): the browser reads a request once. What is
  not drawn by then gets an icon.
- The page has no way to files but the browser process, which answers
  `folders` only while the question up picks files (`own_screen_folders.h`). It
  lists a folder, makes one, and says where the user's own are. It never says
  what is in a file, but for the one that names those folders.
- The page answers `[id, answer]`, a `PortalAnswer`. One that does not fit, or a
  page that fails, refuses the application, which would wait for good.

## What websites ask

The browser process asks these itself: a site's prompt goes to the shell or to
the screen (`domicile_permissions.h`), by whether the shell may use
`app-requests`.

- `own_screen_queue.h` puts the compositor's questions first, then each site's
  in turn, and none of a site's while the desk is locked. A site's question that
  makes way is asked again from the start.
- The page answers `[id, "allow"]` or `[id, "deny"]`, which Chrome keeps for the
  site. A page that fails keeps nothing, so the site can ask again.
- The site's question goes when its page does, or when its window is hidden, and
  is asked again once the window shows.
- Which files a page gets or saves is asked here when the shell may not use
  `files`, whatever it may answer (`WebViewGuest::AskForFiles`). The page
  answers `[id, [path, …]]` or `[id, "cancel"]`. A page's newer request replaces
  its last, and the question goes when its window closes. One an agent's input
  set off still goes to the agent.
- What Chrome would ask with a dialog of its own is asked here when a yes hands
  something over: a file, a certificate, a paired device or an extension
  (`HandsSomethingOver` in `web_view_guest.cc`). The page answers
  `[id, "allow", choice, text]` or `[id, "deny"]`. The shell still asks what only
  its page is about, such as sending a form again.
- Which USB, Bluetooth, HID or serial device a page may use is asked here too.
  The browser sends the question again under the same `id` as devices come and
  go, and the page answers `[id, "allow", device, ""]` or `[id, "deny"]`.
- So is a link that opens an app. The page answers `[id, "allow", remember, ""]`,
  where 1 opens the site's links of that kind unasked from then on, or
  `[id, "deny"]`.
- So is the name and password a server or proxy asks for. The page answers
  `[id, "allow", name, password]` or `[id, "deny"]`. Neither is ever logged.
  A page has one such question up at a time, and after a no it is asked nothing
  until the user presses a key or clicks in it, or loads it again: the screen
  covers the desk.
- So is signing in with an account (FedCM), after the page's own button. Only
  the steps that need an answer come here; the page answers
  `[id, action, index]`. An offer the user did not ask for fails quietly: it
  would cover the desk.
- A shell that may not answer cannot allow a site ahead of time either:
  `setSitePermission` drops an `allow`.

## Before a shell first runs

`domicile` decides whether to ask, before the engine loads the shell
(`first_use.rs`). [SHELL-PERMISSIONS.md](/docs/SHELL-PERMISSIONS.md#whose-shell-is-asked-about)
says which shells it asks about. An answer is kept under what the desktop was
told to run: a package's name and version, or a path.

- **On a desktop in use**, `domicile load-shell` waits for the answer. A no
  fails the command, and the desktop stays.
- **At login**, the desktop starts on the splash and asks over it. A no, or no
  answer, starts Domicile's own shell.
- Every switch starts off. A switch left off is kept as a no; saying no to the
  shell keeps nothing, so the next try asks again.
- The page shows where the shell comes from under its name, since the name is
  the shell's to choose. For one from npm it also says which project
  [published it](/tools/builder/README.md#who-published-a-shell), or that nobody
  can tell. It drops invisible characters from the shell's words.

## When a shell is taken down

While the desktop runs a shell from npm, `domicile` checks every hour whether it
was [taken out of the gallery](/shells/gallery/README.md#take-a-shell-down)
(`takedown.rs`). If so, it asks here (`ask_to_leave_shell`): the shell could
cover a window of Settings.

- The screen says why, and nothing switches unasked.
- **Switch to Manganese** makes Domicile's own shell the desktop, with every
  window still open.
- **Keep using it** is kept until the desktop restarts, then it asks again. With
  no answer it asks again in an hour.
- Neither answer changes what the shell may do.
- The question goes once the desktop is on another shell.

## Limits

- On a nested desk the host session's own windows can cover it, and a shell's
  menu can be such a window. The question's input is still its own.

## Plan

- [x] draw the screen above a running shell, and keep its input
- [x] remember the user's answers (`shell_answers.rs`)
- [x] the page
- [x] ask before a shell runs for the first time
- [x] ask whether to leave a shell that was taken down
- [x] let a running shell ask for more
- [x] take applications' requests that no shell may answer
- [x] the page's yes-or-no dialogs for them
- [x] its dialog for an agent
- [x] its dialog for sharing the screen
- [x] its dialog for files
- [x] let a shell ask for a folder
- [x] what websites ask permission for
- [x] which files a website gets, or where it saves one
- [x] certificates, risky files, Bluetooth pairing and extensions
- [x] which device a website may use
- [x] a website's link that opens an app
- [x] signing in to a website with an account
- [x] a website's name and password
