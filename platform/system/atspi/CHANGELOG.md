# @domicile-desktop/atspi

## 0.0.1

### Patch Changes

- ed38eaf: Filling in a login works in Qt apps with no agent connected, and one element an app can't describe no longer hides its form.
- 1d9313e: Filling in a login finds the fields of Flatpak apps, and `domicile accessibility` reads their windows. A Flatpak app is on the accessibility bus by its sandbox's proxy, so its window is matched by the running sandbox both are in.
