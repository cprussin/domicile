# @domicile-desktop/host

## 0.0.1

### Patch Changes

- 575c862: `domicile send-shell` gives a busy shell 5 seconds to run a command, not 1, before calling it failed: on a loaded machine the shell ran commands late and the terminal said they failed.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
