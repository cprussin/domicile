# @domicile-desktop/portal-inhibit

## 0.0.1

### Patch Changes

- 9dbdd36: The screens blank and lock again after a script that asks `org.freedesktop.ScreenSaver` to keep them on exits at once, and after xdg-desktop-portal restarts while an app keeps them on.
- b204582: An application that asks to keep the screens awake and closes its request at once no longer keeps them awake.
