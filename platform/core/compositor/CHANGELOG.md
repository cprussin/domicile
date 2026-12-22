# @domicile-desktop/compositor

## 0.1.0

### Minor Changes

- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.

### Patch Changes

- 86b0209: On a desktop that composites on the CPU, an XRGB8888 window goes to the engine as opaque ARGB8888, so Qt apps and llvmpipe GL clients no longer show red and blue swapped.
- 8fa0909: The engine captures each monitor at most at its refresh, and a monitor or region cast sends at most its monitors' fastest refresh, or the consumer's maximum when that is lower, instead of always the consumer's maximum. A refresh change restarts the capture at the new rate and re-paces the cast.
- 86b0209: The compositor restarts a portal frontend that started before it, whose ScreenCast reported version 0 and no cursor modes, so OBS's screen capture no longer fails with "Unavailable cursor mode 1".
- 19a6863: A release build no longer reads the development switches that cast a window or monitor without the screen-sharing portal (`DOMICILE_CAST_*`) or probe what the engine draws (`DOMICILE_SPIKE_*`). They still work in a debug build.
- 9e97085: A desktop whose browser died before its broker answered stays black no more. Such a browser never said `disconnected`, and the compositor knew an engine's pid only from its first page, so the restarted engine's page read as the dead one's and was never joined. The engine library now names the browser it dialed (`domicile_engine_browser_pid`, from `SO_PEERCRED` on the broker socket), and the compositor compares against it from the start.
- 31c0162: A window or menu moved to another screen is told it entered the new screen before it is told it left the old one, so it is never on no screen.
- 9e97085: Clicking or typing in a browser window an agent used by ref or earlier takes it back, as it does in a native window: the agent's mark goes.
- 0f3235c: Sharing part of a window with a denser subsurface, such as a video, casts the part picked on its preview, instead of another part or the whole window.
- ca8540d: Every environment variable the desktop reads is now read by its name, so the security gate can see each one.
- 8fa0909: A display profile can name a virtual monitor (`virtual-<n>`) to place it, so a headless desk of virtual monitors is laid out like real monitors. `domicile configure-display` finds virtual monitors too.
- 188ac8e: The flake builds `.#domicile` with the scripts the distribution packages use (`distro/binaries.sh`, `distro/build-workspace.sh`, `distro/stage.sh`), and each package's Nix recipe lives beside it. `tools/security-gate/scripts/approve.sh` runs from a checkout without Nix.
- 7c1bae7: Tighter process and network access:
  
  - Opening a file from the shell runs `xdg-open` directly, and finding an app's opener runs `domicile open --which` directly, with no `sh -c` in between. Programs the compositor starts now start in the home, so a relative path is from there.
  - Fetching a web app's page and icons, and `domicile install`, follow only http and https, redirects included: a page can no longer point its icon at a local `file:`.
  - `domicile power-off`, `reboot` and `log-out` start `systemctl` and `loginctl` by name.
  - Screen recording runs only the `domicile-recorder` beside the compositor, never one from the `PATH`.
  - The splash screen ignores a supervisor pid that is not a single process, so a bad `progress.json` can never stop every process the user owns.
- a2b799c: Clicking or typing in any window an agent was using takes it over with "Give back", even one the agent only read or acted on by ref. Until it's given back, the agent waits, and is told to read the window again before acting on it.
- 89f0f95: A window drawn in shared memory, such as foot, is copied to the GPU only where
  it changed, instead of whole on every frame.
- 89f0f95: A window whose client declares it opaque (`wl_surface.set_opaque_region`), as
  terminals do, is drawn opaque though its buffer has alpha, so the page under it
  is not drawn again each time it changes.
- 0f3235c: The user's clicks and keys in a window they already took from an agent no longer stop the agent's input elsewhere, and a window an agent starts takes the agent's keyboard out of the browser page it was typing in.
- 89f0f95: Windows stop drawing while every screen is dark: their frame callbacks wait,
  as a hidden window's do, until a screen lights.
