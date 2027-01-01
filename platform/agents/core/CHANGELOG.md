# @domicile-desktop/agents

## 0.0.1

### Patch Changes

- 3768ae7: An agent that calls a tool while the compositor or its shell restarts is told to try again, instead of that you refused it, and its next call asks you. `domicile agent` exits 3 when you refuse the agent, as when you stop it, and 1 when the desktop is away.
- ed38eaf: Filling in a login works in Qt apps with no agent connected, and one element an app can't describe no longer hides its form.
- 1d9313e: Filling in a login finds the fields of Flatpak apps, and `domicile accessibility` reads their windows. A Flatpak app is on the accessibility bus by its sandbox's proxy, so its window is matched by the running sandbox both are in.
