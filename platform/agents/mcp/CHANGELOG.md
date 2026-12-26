# @domicile-desktop/mcp

## 0.1.0

### Minor Changes

- 0e17f91: An agent asks the user for a window they are using with `ask_for_window`, and the shell hands it over or says not now.

### Patch Changes

- 7b71771: `browser_text` marks a heading with its `#`s on a line of its own even when a
  page lays it out inline, such as Wikipedia's section headings, unless it is in
  a table's cell. `browser_snapshot`
  of a ref that lists nothing says so instead of answering empty.
- b204582: After an agent's `open` or `exec` with `show_to_user` fails, its next window opens on its own workspace. A `batch` says when a view it pressed in waits on a file chooser.
- 3292415: A window an agent types, keys, navigates or acts in by ref shows as the agent's, as one it clicks does.
- 0f3235c: `browser_key`'s `Space` sends the DOM key `" "`, so it presses a page's focused button or checkbox.
- 3768ae7: An agent that calls a tool while the compositor or its shell restarts is told to try again, instead of that you refused it, and its next call asks you. `domicile agent` exits 3 when you refuse the agent, as when you stop it, and 1 when the desktop is away.
- 8fa0909: `domicile devtools` sends `Input.synthesizeTapGesture` and `Input.synthesizeScrollGesture`, so an agent or a test can tap and swipe a page made for fingers.
- 8fa0909: `domicile devtools` opens Chrome DevTools, console included, on the shell's page or a browser window's, in a browser window of its own. The agents' command is renamed `domicile agent-pipe`, and agents can't drive a DevTools window.
- 7370d0d: `browser_text` reads a page that lays out a node the engine computes no style
  for, such as Wikipedia's, instead of saying its layout can't be read.
