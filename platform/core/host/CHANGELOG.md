# @domicile-desktop/host

## 0.0.1

### Patch Changes

- afb40ed: An app that sets the wallpaper on both the desktop and the lock screen can set another. The second one failed, and left the shell a picture that was gone.
- 4d137be: A system call the compositor can't read fails `InvalidInput` with why, where it
  never settled. Claiming links of a scheme that `domicile open` opens itself
  fails, where it heard nothing.
- 575c862: `domicile send-shell` gives a busy shell 5 seconds to run a command, not 1, before calling it failed: on a loaded machine the shell ran commands late and the terminal said they failed.
- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.
- e93fb15: A desktop that ends while locked asks for the password on the console it was started from.
- 605735f: After the engine restarts, a window whose popup had moved shows at once, instead of waiting for a frame the new engine never makes.
- 3768ae7: The desktop no longer freezes behind a page that is slow to read, or that itself waits on the desktop, when an app holds off idle, the keyboard layout changes or the on-screen keyboard's text field does. The thread that writes to pages now tells them.
- f4fc058: A notification's icon and a wallpaper set by an app are read only from a file, never waited for on a pipe.
- 00a65e7: A copied PNG that claims a huge size no longer crashes the desktop. Its clipboard row has no thumbnail, and it still pastes.
- 014cd90: After the compositor restarts, a click on a notification no longer reaches a site or app whose own notification is gone.
- 9dbdd36: The compositor raises its limit on open files, so many windows, or one app that leaks buffers, no longer end the desktop at the next client to connect. Programs it starts keep the limit it was started with.
- 00a65e7: A notification no longer freezes or crashes the desktop. One whose picture is on a network mount that is gone is shown without it after a second, and one that names the id of a portal's notification gets its own instead of replacing it. A picture named by a `file://` address with escaped characters is drawn.
- 00a65e7: A page whose `screenKeyboard()` call timed out no longer leaves other input methods refused.
- 35adf61: An app starts in the folder its desktop entry's `Path=` names, so Wine programs and games that keep their files there find them.
- b5e9ec4: `domicile.files.write` keeps a symlink and the file's permissions, instead of replacing the link with a file others can read.
