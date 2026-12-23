# Trying a shell

`domicile try-shell <shell>` serves another shell with every window still open,
until the user keeps it or goes back. Settings, the shell gallery and the desk's
assistant start a trial the same way.

## Design

```
try-shell ── try_shell ──► launcher ── load_shell ───────► engine
                                    ── show_trial_card ──► card over the shell
                                    ◄─ trial_card: keep | back | hidden ──
```

- **The launcher holds the trial** (`domicile_launch::trial`). It outlives the
  shells it swaps and what asked for them.
- **A shell not used before is asked about first**, on
  [Domicile's own screen](OWN-SCREEN.md#before-a-shell-first-runs). A no ends
  `try-shell` with exit status 3, and the desktop stays.
- **A card says what is going on**: "You're trying Harbor", with "Keep Harbor"
  and "Back to Manganese". The engine draws it above the shell, as it does
  [Domicile's own screen](OWN-SCREEN.md). The shell cannot cover it or press its
  buttons.
- **Keep** writes `$XDG_STATE_HOME/domicile/kept-shell.json`: the shell, and the
  configured one it is instead of. Nothing is written before that.
- **Back** serves the shell from before the trial.

## The card

`domicile_trial_card.h` puts a window at the bottom of the monitor that hosts the
shell's page, above everything but [Domicile's own screen](OWN-SCREEN.md). It
follows the shell to another monitor when that one is unplugged, and hides while
the desk is locked. Its page is `trial.html` in
[`apps/own-screen`](/apps/own-screen/README.md).

| The page | |
|---|---|
| `chrome.send("ready")` | it can be asked |
| `askAboutTrial({trying, backTo, changes})` | what the browser calls, with both shells' names and [what the card says of changes](#changing-the-shell), or `null` while it takes none. Called again, it replaces the last |
| `chrome.send("drew", [width, height])` | the card is drawn at this size. The window hides until then, so it is said without waiting for a frame. Said again, it resizes the card |
| `chrome.send("answer", ["keep"])`, or `["back"]`, `["undo"]`, `["stop"]` | the button the user pressed |
| `chrome.send("answer", ["change", text])` | the change the user typed |
| `chrome.send("typed")` | the user is done typing, so the shell gets the keyboard back |

- The shell cannot cover the card, warp the pointer onto it, or get a button
  pressed by a double click it asked for: a press in its first 700 ms is
  dropped, as on Domicile's own screen.
- The rest of the desk stays the shell's. A click on the card gives the keyboard
  back to what had it, unless it is in the field for a change.
- Each card has a `revision`, and the engine shows none older than one it was
  told to show or hide, since requests can arrive out of order.
- A page that crashes, hangs or does not draw in 10 seconds takes the card down.
  The trial goes on, and `domicile leave-shell` ends it.

## Changing the shell

While a program holds `take_changes` (`domicile take-changes`), the card has a
field for what to change, Undo and Stop. The desk's assistant is one.

```
card ── change | undo | stop ──► launcher ── trial_asked ──► the program
     ◄─ show_trial_card ────────         ◄─ TrialChanges ──
                                         ◄─ try_shell ─────  each new build
```

- `TrialChanges` is `made`, how many changes Undo can take back; `changing`,
  whether one is being made; and `note`, what to say of the last thing asked for
  when it made no change.
- Once the user asks for something, the card says it is being done until the
  program says otherwise.
- Trying a new build of the same shell keeps the program. Trying another shell,
  or the end of the trial, hangs up on it.
- A program that hangs up leaves a card with Keep and Back alone.

## When it ends

| When | The desktop is on |
|---|---|
| the user goes back, or logs out | the shell from before the trial |
| the engine or the compositor dies during a trial | the shell from before the trial |
| the tried shell does not build or run | the shell from before the trial, and `try-shell` says why |
| another trial starts during one | the new shell; Back still goes to the one before the first |
| the config's shell is edited during a trial | the tried shell; Back goes to the edited one |
| `load-shell` during a trial | the loaded shell, with no way back |
| the user goes back from a kept shell | the config's shell |

## Limits

- A shell can hold the pointer inside a window, as games do, so the card can be
  out of its reach. `domicile leave-shell` and logging out still go back.
- The card's buttons take a pointer or a finger, not the keyboard. Its field
  takes the keyboard once pressed.

## Which start runs the kept shell

- The login session, and a desktop started without a shell on its command line.
- `domicile <shell>` inside another desktop runs the shell it names.
- Naming another shell in the config wins over the kept one, so an edit always
  has an effect. A Nix store path is compared without its hash.
- A kept shell that is gone or does not build is logged, and the config's shell
  runs. It stays kept, since the next start may have a network to fetch it with.

## For a program that starts a trial

One JSON line each way on the desktop's control socket (`DOMICILE_SOCK`), as
`domicile_control::Request` describes:

| Request | |
|---|---|
| `try_shell` | the built shell, as `load_shell` takes it, and `named`: what to run if it is kept, such as `harbor-shell@2.4.0` or an absolute path |
| `keep_shell`, `leave_shell` | what the card's buttons do |
| `shell_trial` | changes nothing |
| `take_changes` | holds the connection for [the changes](#changing-the-shell) |

Each answers `{"type":"shell_trial","state":"trying","shell":"Harbor","back_to":"Manganese"}`,
where `state` is `configured`, `trying` or `kept`, or `refused` with why.
`try_shell` answers `declined` when the user said no to a shell they had not
used before.
`domicile try-shell` builds the shell first and prints the same.
