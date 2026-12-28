# vanilla-shell

The shell from [SHELL-QUICKSTART.md](/docs/SHELL-QUICKSTART.md), in plain
JavaScript:

- Every window side by side, the focused one outlined.
- A box at the bottom that runs the command typed in it, such as `firefox`.
- Meta+Enter opens `kitty`.

`shell.js` is the whole shell. `package.json` lists
`programs`, for starting apps: turn it on when Domicile asks. [`react-shell`](/examples/shells/react) is the
same shell in React, and [`dioxus-shell`](/examples/shells/dioxus) in Rust.

```sh
domicile ./shell.js
```

It imports nothing, so Domicile runs it as it is.

It draws no lock screen, so it cannot be unlocked once the desktop locks, as it
does before the machine sleeps. Add one before you use it as your desktop:
[Locking](/docs/SHELL-IDLE-AND-LOCK.md#locking).
